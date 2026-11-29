
const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");
const { resolveCourseForResourceWrite } = require("../utils/courseAccess");

const COLLECTION = "classSchedules";

const normalizeText = (value) => String(value || "").trim();

const isValidDate = (value) =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(new Date(`${value}T00:00:00`).getTime()) &&
  new Date(`${value}T00:00:00`).toISOString().slice(0, 10) === value;

const isValidTime = (value) =>
  typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

const validateSchedule = (body = {}) => {
  const courseId = normalizeText(body.courseId);
  const date = body.date;
  const startTime = body.startTime;
  const endTime = body.endTime;
  const room = normalizeText(body.room);
  const classType = normalizeText(body.classType || "Lecture");
  const topic = normalizeText(body.topic);
  const notes = normalizeText(body.notes);

  if (!courseId || !date || !startTime || !endTime || !room) {
    return { error: "Course, date, start time, end time, and room are required." };
  }

  if (!ObjectId.isValid(courseId)) {
    return { error: "Invalid course ID." };
  }

  if (!isValidDate(date)) {
    return { error: "Please provide a valid class date." };
  }

  if (!isValidTime(startTime) || !isValidTime(endTime)) {
    return { error: "Please provide valid class times." };
  }

  if (startTime >= endTime) {
    return { error: "End time must be later than start time." };
  }

  if (room.length > 100 || topic.length > 160 || notes.length > 1000) {
    return { error: "One or more fields exceed the allowed length." };
  }

  if (!["Lecture", "Lab", "Tutorial", "Other"].includes(classType)) {
    return { error: "Invalid class type." };
  }

  return { courseId, date, startTime, endTime, room, classType, topic, notes };
};

const hasScheduleConflict = async ({
  db,
  date,
  startTime,
  endTime,
  facultyId,
  room,
  excludeId,
}) => {
  const query = { date };

  if (excludeId) {
    query._id = { $ne: excludeId };
  }

  const schedules = await db.collection(COLLECTION).find(query).toArray();

  return schedules.find((item) => {
    const overlaps = startTime < item.endTime && endTime > item.startTime;

    if (!overlaps) return false;

    const sameFaculty =
      facultyId && item.facultyId &&
      String(facultyId) === String(item.facultyId);

    const sameRoom =
      room.toLowerCase() === String(item.room || "").toLowerCase();

    if (sameFaculty) {
      return {
        message: `You already have another class from ${item.startTime} to ${item.endTime}.`,
      };
    }

    if (sameRoom) {
      return {
        message: `Room ${room} is already booked from ${item.startTime} to ${item.endTime}.`,
      };
    }

    return false;
  }) || null;
};

const getClassSchedules = async (req, res) => {
  try {
    const db = getDB();
    const filter = {};

    if (req.user.role === "faculty") {
      filter.facultyId = new ObjectId(req.user._id);
    } else if (req.user.role !== "admin") {
      return res.status(403).json({ message: "You cannot view class schedules." });
    }

    if (req.query.date && isValidDate(req.query.date)) {
      filter.date = req.query.date;
    }

    const schedules = await db.collection(COLLECTION)
      .find(filter)
      .sort({ date: 1, startTime: 1 })
      .toArray();

    res.status(200).json(schedules.map((item) => ({
      ...item,
      _id: String(item._id),
      courseId: String(item.courseId),
      facultyId: String(item.facultyId),
    })));
  } catch (error) {
    console.error("Get class schedules error:", error);
    res.status(500).json({ message: "Failed to fetch class schedules." });
  }
};

const createClassSchedule = async (req, res) => {
  try {
    const details = validateSchedule(req.body);
    if (details.error) {
      return res.status(400).json({ message: details.error });
    }

    const db = getDB();
    const resolved = await resolveCourseForResourceWrite(
      db,
      req.user,
      details.courseId,
    );

    if (resolved.error) {
      return res.status(resolved.error.status).json({
        message: resolved.error.message,
      });
    }

    const course = resolved.course;
    const facultyId = course.facultyId;

    const conflict = await hasScheduleConflict({
      db,
      date: details.date,
      startTime: details.startTime,
      endTime: details.endTime,
      facultyId,
      room: details.room,
    });

    if (conflict) {
      return res.status(409).json({ message: conflict.message });
    }

    const now = new Date();
    const schedule = {
      ...details,
      courseId: course._id,
      facultyId,
      courseCode: course.courseCode,
      courseTitle: course.title,
      createdBy: new ObjectId(req.user._id),
      createdAt: now,
      updatedAt: now,
    };

    const result = await db.collection(COLLECTION).insertOne(schedule);

    res.status(201).json({
      message: "Class schedule created successfully.",
      schedule: {
        ...schedule,
        _id: String(result.insertedId),
        courseId: String(course._id),
        facultyId: String(facultyId),
      },
    });
  } catch (error) {
    console.error("Create class schedule error:", error);
    res.status(500).json({ message: "Failed to create class schedule." });
  }
};

const updateClassSchedule = async (req, res) => {
  try {
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid schedule ID." });
    }

    const details = validateSchedule(req.body);
    if (details.error) {
      return res.status(400).json({ message: details.error });
    }

    const db = getDB();
    const _id = new ObjectId(id);
    const existing = await db.collection(COLLECTION).findOne({ _id });

    if (!existing) {
      return res.status(404).json({ message: "Class schedule not found." });
    }

    if (
      req.user.role !== "admin" &&
      String(existing.facultyId) !== String(req.user._id)
    ) {
      return res.status(403).json({
        message: "You are not authorized to update this schedule.",
      });
    }

    const resolved = await resolveCourseForResourceWrite(
      db,
      req.user,
      details.courseId,
    );

    if (resolved.error) {
      return res.status(resolved.error.status).json({
        message: resolved.error.message,
      });
    }

    const course = resolved.course;

    const conflict = await hasScheduleConflict({
      db,
      date: details.date,
      startTime: details.startTime,
      endTime: details.endTime,
      facultyId: course.facultyId,
      room: details.room,
      excludeId: _id,
    });

    if (conflict) {
      return res.status(409).json({ message: conflict.message });
    }

    const updatedData = {
      ...details,
      courseId: course._id,
      facultyId: course.facultyId,
      courseCode: course.courseCode,
      courseTitle: course.title,
      updatedAt: new Date(),
    };

    await db.collection(COLLECTION).updateOne(
      { _id },
      { $set: updatedData },
    );

    const updated = await db.collection(COLLECTION).findOne({ _id });

    res.status(200).json({
      message: "Class schedule updated successfully.",
      schedule: {
        ...updated,
        _id: String(updated._id),
        courseId: String(updated.courseId),
        facultyId: String(updated.facultyId),
      },
    });
  } catch (error) {
    console.error("Update class schedule error:", error);
    res.status(500).json({ message: "Failed to update class schedule." });
  }
};

const deleteClassSchedule = async (req, res) => {
  try {
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid schedule ID." });
    }

    const db = getDB();
    const _id = new ObjectId(id);
    const existing = await db.collection(COLLECTION).findOne({ _id });

    if (!existing) {
      return res.status(404).json({ message: "Class schedule not found." });
    }

    if (
      req.user.role !== "admin" &&
      String(existing.facultyId) !== String(req.user._id)
    ) {
      return res.status(403).json({
        message: "You are not authorized to delete this schedule.",
      });
    }

    await db.collection(COLLECTION).deleteOne({ _id });

    res.status(200).json({
      message: "Class schedule deleted successfully.",
    });
  } catch (error) {
    console.error("Delete class schedule error:", error);
    res.status(500).json({ message: "Failed to delete class schedule." });
  }
};

const ensureClassScheduleIndexes = async () => {
  const db = getDB();

  await Promise.all([
    db.collection(COLLECTION).createIndex({ facultyId: 1, date: 1, startTime: 1 }),
    db.collection(COLLECTION).createIndex({ room: 1, date: 1, startTime: 1 }),
    db.collection(COLLECTION).createIndex({ courseId: 1, date: 1 }),
  ]);
};

module.exports = {
  createClassSchedule,
  deleteClassSchedule,
  ensureClassScheduleIndexes,
  getClassSchedules,
  updateClassSchedule,
};
