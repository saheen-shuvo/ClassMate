const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");

const COLLECTION = "attendanceSessions";
const SCHEDULES = "classSchedules";
const COURSES = "courses";
const USERS = "users";

const isValidObjectId = (value) =>
  typeof value === "string" && ObjectId.isValid(value);

const serializeSession = (session) => ({
  ...session,
  _id: String(session._id),
  scheduleId: String(session.scheduleId),
  courseId: String(session.courseId),
  facultyId: String(session.facultyId),
  records: (session.records || []).map((record) => ({
    ...record,
    studentId: String(record.studentId),
  })),
});

const getFacultySchedule = async (db, scheduleId, facultyId) => {
  if (!isValidObjectId(scheduleId)) {
    return { error: { status: 400, message: "Invalid schedule ID." } };
  }

  const schedule = await db.collection(SCHEDULES).findOne({
    _id: new ObjectId(scheduleId),
  });

  if (!schedule) {
    return { error: { status: 404, message: "Class schedule not found." } };
  }

  if (String(schedule.facultyId) !== String(facultyId)) {
    return {
      error: {
        status: 403,
        message: "You are not authorized to manage this class attendance.",
      },
    };
  }

  const course = await db.collection(COURSES).findOne({
    _id: schedule.courseId,
  });

  if (!course) {
    return { error: { status: 404, message: "Course not found." } };
  }

  return { schedule, course };
};

// GET /api/attendance/schedule/:scheduleId
const getScheduleAttendance = async (req, res) => {
  try {
    const db = getDB();
    const result = await getFacultySchedule(
      db,
      req.params.scheduleId,
      req.user._id,
    );

    if (result.error) {
      return res.status(result.error.status).json({
        message: result.error.message,
      });
    }

    const { schedule, course } = result;

    const students = course.studentIds?.length
      ? await db.collection(USERS).find(
          {
            _id: { $in: course.studentIds },
            role: "student",
          },
          {
            projection: {
              passwordHash: 0,
            },
          },
        ).sort({ name: 1 }).toArray()
      : [];

    const session = await db.collection(COLLECTION).findOne({
      scheduleId: schedule._id,
    });

    const attendanceMap = new Map(
      (session?.records || []).map((record) => [
        String(record.studentId),
        record.status,
      ]),
    );

    const roster = students.map((student) => ({
      _id: String(student._id),
      name: student.name || student.fullName || "",
      studentId: student.studentId || "",
      email: student.email || "",
      status: attendanceMap.get(String(student._id)) || "unmarked",
    }));

    res.status(200).json({
      schedule: {
        _id: String(schedule._id),
        courseId: String(schedule.courseId),
        courseCode: schedule.courseCode,
        courseTitle: schedule.courseTitle,
        date: schedule.date,
        startTime: schedule.startTime,
        endTime: schedule.endTime,
        room: schedule.room,
        topic: schedule.topic || "",
      },
      course: {
        _id: String(course._id),
        courseCode: course.courseCode,
        title: course.title,
      },
      students: roster,
      attendance: session ? serializeSession(session) : null,
      summary: {
        total: roster.length,
        present: roster.filter((student) => student.status === "present").length,
        absent: roster.filter((student) => student.status === "absent").length,
        late: roster.filter((student) => student.status === "late").length,
      },
    });
  } catch (error) {
    console.error("Get attendance error:", error);
    res.status(500).json({ message: "Failed to fetch attendance." });
  }
};

// PUT /api/attendance/schedule/:scheduleId
const saveScheduleAttendance = async (req, res) => {
  try {
    const { records } = req.body || {};

    if (!Array.isArray(records)) {
      return res.status(400).json({
        message: "Attendance records must be provided as an array.",
      });
    }

    const db = getDB();
    const result = await getFacultySchedule(
      db,
      req.params.scheduleId,
      req.user._id,
    );

    if (result.error) {
      return res.status(result.error.status).json({
        message: result.error.message,
      });
    }

    const { schedule, course } = result;

    const enrolledIds = (course.studentIds || []).map(String);
    const submittedIds = records.map((record) => String(record?.studentId || ""));

    if (records.length !== enrolledIds.length) {
      return res.status(400).json({
        message: "Attendance must be submitted for every enrolled student.",
      });
    }

    if (new Set(submittedIds).size !== submittedIds.length) {
      return res.status(400).json({
        message: "Duplicate student attendance records are not allowed.",
      });
    }

    const enrolledSet = new Set(enrolledIds);

    for (const record of records) {
      if (!isValidObjectId(record?.studentId)) {
        return res.status(400).json({
          message: "One or more student IDs are invalid.",
        });
      }

      if (!enrolledSet.has(record.studentId)) {
        return res.status(403).json({
          message: "Attendance can only be submitted for enrolled students.",
        });
      }

      if (!["present", "absent", "late"].includes(record.status)) {
        return res.status(400).json({
          message: "Attendance status must be present, absent, or late.",
        });
      }
    }

    const normalizedRecords = records.map((record) => ({
      studentId: new ObjectId(record.studentId),
      status: record.status,
      markedAt: new Date(),
    }));

    const now = new Date();
    const facultyId = new ObjectId(req.user._id);

    const update = await db.collection(COLLECTION).findOneAndUpdate(
      { scheduleId: schedule._id },
      {
        $set: {
          scheduleId: schedule._id,
          courseId: course._id,
          facultyId,
          date: schedule.date,
          records: normalizedRecords,
          updatedAt: now,
        },
        $setOnInsert: {
          createdAt: now,
        },
      },
      {
        upsert: true,
        returnDocument: "after",
      },
    );

    const savedSession = update.value || await db.collection(COLLECTION).findOne({
      scheduleId: schedule._id,
    });

    res.status(200).json({
      message: "Attendance saved successfully.",
      attendance: serializeSession(savedSession),
      summary: {
        total: normalizedRecords.length,
        present: normalizedRecords.filter((item) => item.status === "present").length,
        absent: normalizedRecords.filter((item) => item.status === "absent").length,
        late: normalizedRecords.filter((item) => item.status === "late").length,
      },
    });
  } catch (error) {
    console.error("Save attendance error:", error);
    res.status(500).json({ message: "Failed to save attendance." });
  }
};

const ensureAttendanceIndexes = async () => {
  const db = getDB();

  await Promise.all([
    db.collection(COLLECTION).createIndex(
      { scheduleId: 1 },
      { unique: true, name: "unique_attendance_per_schedule" },
    ),
    db.collection(COLLECTION).createIndex({
      courseId: 1,
      date: -1,
    }),
    db.collection(COLLECTION).createIndex({
      facultyId: 1,
      date: -1,
    }),
  ]);
};

module.exports = {
  ensureAttendanceIndexes,
  getScheduleAttendance,
  saveScheduleAttendance,
};