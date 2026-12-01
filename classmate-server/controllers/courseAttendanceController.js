const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");
const { createNotifications } = require("../utils/notifications");
const {
  canViewCourseRecord,
  courseIdsForUser,
} = require("../utils/courseAccess");

const COLLECTION = "courseAttendanceSessions";
const COURSES = "courses";
const USERS = "users";

const validId = (value) =>
  typeof value === "string" && /^[0-9a-f]{24}$/i.test(value);

const validDate = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const canManageAttendanceCourse = (course, user) =>
  user?.role === "admin" ||
  (user?.role === "faculty" &&
    course?.status === "active" &&
    String(course.facultyId) === String(user._id));

const calculateAttendanceSummary = (sessions, studentId = null) => {
  const summary = { totalClasses: 0, present: 0, absent: 0, percentage: 0 };

  for (const session of sessions) {
    if (session.status !== "finalized") continue;
    const records = studentId
      ? (session.records || []).filter((record) => String(record.studentId) === String(studentId))
      : session.records || [];
    for (const record of records) {
      if (!["present", "absent"].includes(record.status)) continue;
      summary.totalClasses += 1;
      summary[record.status] += 1;
    }
  }

  summary.percentage = summary.totalClasses
    ? Number(((summary.present / summary.totalClasses) * 100).toFixed(2))
    : 0;
  return summary;
};

const serializeCourse = (course, faculty = null) => ({
  _id: String(course._id),
  courseCode: course.courseCode || "",
  title: course.title || "",
  semester: course.semester || "",
  academicYear: course.academicYear || "",
  status: course.status || "active",
  facultyId: course.facultyId ? String(course.facultyId) : "",
  facultyName: faculty?.name || faculty?.fullName || "",
});

const getAttendanceCourses = async (req, res) => {
  try {
    const db = getDB();
    const filter = {};
    if (req.user.role === "faculty") filter.facultyId = new ObjectId(req.user._id);
    else if (req.user.role === "cr") filter.crId = new ObjectId(req.user._id);
    else if (req.user.role === "student") {
      filter.studentIds = new ObjectId(req.user._id);
      filter.status = "active";
    } else if (req.user.role !== "admin") {
      return res.status(403).json({ message: "You cannot view attendance courses." });
    }

    const courses = await db.collection(COURSES).find(filter)
      .sort({ courseCode: 1, semester: 1 }).toArray();
    const facultyIds = [...new Set(courses.map((course) => course.facultyId).filter(Boolean).map(String))]
      .map((id) => new ObjectId(id));
    const faculty = facultyIds.length
      ? await db.collection(USERS).find(
        { _id: { $in: facultyIds }, role: "faculty" },
        { projection: { name: 1, fullName: 1 } },
      ).toArray()
      : [];
    const facultyById = new Map(faculty.map((person) => [String(person._id), person]));

    res.status(200).json(courses.map((course) =>
      serializeCourse(course, facultyById.get(String(course.facultyId))),
    ));
  } catch (error) {
    console.error("Get attendance courses error:", error);
    res.status(500).json({ message: "Failed to fetch attendance courses." });
  }
};

const getCourseForRead = async (db, courseId, user) => {
  if (!validId(courseId)) return { error: { status: 400, message: "Invalid course ID." } };
  const course = await db.collection(COURSES).findOne({ _id: new ObjectId(courseId) });
  if (!course) return { error: { status: 404, message: "Course not found." } };
  if (!canViewCourseRecord(course, user)) {
    return { error: { status: 403, message: "You are not a member of this course." } };
  }
  return { course };
};

const getCourseAttendanceRoster = async (req, res) => {
  try {
    const { courseId } = req.params;
    const date = req.query.date;
    if (!validId(courseId)) return res.status(400).json({ message: "Invalid course ID." });
    if (!validDate(date)) {
      return res.status(400).json({ message: "A valid attendance date is required." });
    }

    const db = getDB();
    const course = await db.collection(COURSES).findOne({ _id: new ObjectId(courseId) });
    if (!course) return res.status(404).json({ message: "Course not found." });
    if (!canManageAttendanceCourse(course, req.user)) {
      return res.status(403).json({ message: "You are not authorized to manage this course." });
    }

    const studentIds = course.studentIds || [];
    const students = studentIds.length
      ? await db.collection(USERS).find(
        { _id: { $in: studentIds }, role: "student" },
        { projection: { name: 1, fullName: 1, studentId: 1 } },
      ).sort({ name: 1, fullName: 1 }).toArray()
      : [];
    const session = await db.collection(COLLECTION).findOne({
      courseId: course._id,
      date,
      status: "finalized",
    });
    const attendanceByStudent = new Map(
      (session?.records || []).map((record) => [String(record.studentId), record.status]),
    );

    res.status(200).json({
      course: serializeCourse(course),
      date,
      sessionId: session ? String(session._id) : null,
      students: students.map((student) => ({
        _id: String(student._id),
        name: student.name || student.fullName || "",
        studentId: student.studentId || "",
        status: attendanceByStudent.get(String(student._id)) || "unmarked",
      })),
    });
  } catch (error) {
    console.error("Get attendance roster error:", error);
    res.status(500).json({ message: "Failed to fetch the course roster." });
  }
};

const saveCourseAttendance = async (req, res) => {
  try {
    const { courseId, date } = req.params;
    const { records } = req.body || {};
    if (!validId(courseId)) return res.status(400).json({ message: "Invalid course ID." });
    if (!validDate(date)) return res.status(400).json({ message: "Invalid attendance date." });
    if (!Array.isArray(records) || records.length > 1000) {
      return res.status(400).json({ message: "Attendance records must be a valid array." });
    }
    if (records.some((record) =>
      !record || !validId(record.studentId) || !["present", "absent"].includes(record.status),
    )) {
      return res.status(400).json({ message: "Each student must have a valid Present or Absent status." });
    }
    const submittedIds = records.map((record) => record.studentId.toLowerCase());
    if (new Set(submittedIds).size !== submittedIds.length) {
      return res.status(400).json({ message: "Duplicate student records are not allowed." });
    }

    const db = getDB();
    const course = await db.collection(COURSES).findOne({ _id: new ObjectId(courseId) });
    if (!course) return res.status(404).json({ message: "Course not found." });
    if (!canManageAttendanceCourse(course, req.user)) {
      return res.status(403).json({ message: "You are not authorized to manage this course." });
    }

    const enrolledIds = course.studentIds || [];
    const enrolledStudents = enrolledIds.length
      ? await db.collection(USERS).find(
        { _id: { $in: enrolledIds }, role: "student" },
        { projection: { _id: 1 } },
      ).toArray()
      : [];
    const enrolledSet = new Set(enrolledStudents.map((student) => String(student._id).toLowerCase()));
    if (
      records.length !== enrolledSet.size ||
      submittedIds.some((studentId) => !enrolledSet.has(studentId))
    ) {
      return res.status(400).json({
        message: "Attendance must include each currently enrolled student exactly once.",
      });
    }

    const now = new Date();
    const recordData = records.map((record) => ({
      studentId: new ObjectId(record.studentId),
      status: record.status,
      markedAt: now,
    }));
    const key = { courseId: course._id, date };
    const existing = await db.collection(COLLECTION).findOne(key);
    let session;

    if (existing) {
      await db.collection(COLLECTION).updateOne(
        { _id: existing._id },
        {
          $set: {
            records: recordData,
            facultyId: course.facultyId || null,
            updatedBy: new ObjectId(req.user._id),
            updatedAt: now,
            finalizedAt: now,
            status: "finalized",
          },
        },
      );
      session = await db.collection(COLLECTION).findOne(key);
    } else {
      const newSession = {
        ...key,
        facultyId: course.facultyId || null,
        records: recordData,
        status: "finalized",
        createdBy: new ObjectId(req.user._id),
        updatedBy: new ObjectId(req.user._id),
        createdAt: now,
        updatedAt: now,
        finalizedAt: now,
      };
      const { insertedId } = await db.collection(COLLECTION).insertOne(newSession);
      session = { ...newSession, _id: insertedId };
    }

    let notificationFailed = false;
    if (!existing || existing.status !== "finalized") {
      try {
        await createNotifications(db, {
          recipientIds: enrolledStudents.map((student) => student._id),
          type: "attendance_finalized",
          eventId: session._id,
          title: "Attendance finalized",
          message: `Attendance for ${course.courseCode} on ${date} is available.`,
          tab: "attendance",
          createdAt: session.finalizedAt || now,
        });
      } catch (error) {
        console.error("Create attendance notifications error:", error);
        notificationFailed = true;
      }
    }

    res.status(200).json({
      message: notificationFailed
        ? "Attendance saved, but student notifications could not be delivered."
        : existing ? "Attendance updated successfully." : "Attendance finalized successfully.",
      notificationFailed,
      session: serializeSession(session, course, enrolledStudents),
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({
        message: "An attendance session for this course and date was created concurrently. Reload it to edit.",
      });
    }
    console.error("Save course attendance error:", error);
    res.status(500).json({ message: "Failed to save attendance." });
  }
};

const serializeSession = (session, course, knownStudents = []) => {
  const studentsById = new Map(knownStudents.map((student) => [String(student._id), student]));
  return {
    _id: String(session._id),
    courseId: String(session.courseId),
    courseCode: course?.courseCode || "",
    courseTitle: course?.title || "",
    date: session.date,
    facultyId: session.facultyId ? String(session.facultyId) : "",
    status: session.status,
    records: (session.records || []).map((record) => {
      const student = studentsById.get(String(record.studentId));
      return {
        studentId: String(record.studentId),
        name: student?.name || student?.fullName || "",
        studentNumber: student?.studentId || "",
        status: record.status,
      };
    }),
    summary: calculateAttendanceSummary([session]),
    createdBy: session.createdBy ? String(session.createdBy) : "",
    updatedBy: session.updatedBy ? String(session.updatedBy) : "",
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    finalizedAt: session.finalizedAt,
  };
};

const getAttendanceSessions = async (req, res) => {
  try {
    const db = getDB();
    const filter = { status: "finalized" };
    const user = req.user;

    if (user.role === "admin") {
      for (const field of ["courseId", "facultyId"]) {
        const value = req.query[field];
        if (value) {
          if (!validId(value)) return res.status(400).json({ message: `Invalid ${field}.` });
          filter[field] = new ObjectId(value);
        }
      }
      if (req.query.studentId) {
        if (!validId(req.query.studentId)) {
          return res.status(400).json({ message: "Invalid studentId." });
        }
        filter["records.studentId"] = new ObjectId(req.query.studentId);
      }
    } else {
      if (req.query.studentId || req.query.facultyId) {
        return res.status(403).json({ message: "Only Admin can filter attendance by user." });
      }
      if (req.query.courseId && !validId(req.query.courseId)) {
        return res.status(400).json({ message: "Invalid course ID." });
      }
      const courseIds = await courseIdsForUser(db, user, { includeInactive: true });
      if (!courseIds?.length) return res.status(200).json({ sessions: [], summary: calculateAttendanceSummary([]) });
      filter.courseId = req.query.courseId
        ? { $in: courseIds.filter((id) => String(id) === req.query.courseId) }
        : { $in: courseIds };
      if (req.query.courseId && !filter.courseId.$in.length) {
        return res.status(403).json({ message: "You are not a member of this course." });
      }
    }

    if (req.query.date) {
      if (!validDate(req.query.date)) return res.status(400).json({ message: "Invalid date." });
      filter.date = req.query.date;
    }
    if (user.role === "student") {
      filter["records.studentId"] = new ObjectId(user._id);
    }

    const storedSessions = await db.collection(COLLECTION).find(filter)
      .sort({ date: -1, createdAt: -1 }).toArray();
    const courseIds = [...new Set(storedSessions.map((session) => String(session.courseId)))]
      .map((id) => new ObjectId(id));
    const courses = courseIds.length
      ? await db.collection(COURSES).find({ _id: { $in: courseIds } }).toArray()
      : [];
    const coursesById = new Map(courses.map((course) => [String(course._id), course]));
    const studentIds = [...new Set(storedSessions.flatMap((session) =>
      (session.records || [])
        .filter((record) => user.role !== "student" || String(record.studentId) === user._id)
        .map((record) => String(record.studentId)),
    ))].map((id) => new ObjectId(id));
    const facultyIds = [...new Set(storedSessions.map((session) => session.facultyId).filter(Boolean).map(String))]
      .map((id) => new ObjectId(id));
    const [students, faculty] = await Promise.all([
      studentIds.length
        ? db.collection(USERS).find(
          { _id: { $in: studentIds } },
          { projection: { name: 1, fullName: 1, studentId: 1 } },
        ).toArray()
        : [],
      facultyIds.length
        ? db.collection(USERS).find(
          { _id: { $in: facultyIds } },
          { projection: { name: 1, fullName: 1 } },
        ).toArray()
        : [],
    ]);
    const studentsById = new Map(students.map((student) => [String(student._id), student]));
    const facultyById = new Map(faculty.map((person) => [String(person._id), person]));
    const sessions = storedSessions.map((session) => {
      const course = coursesById.get(String(session.courseId));
      const visibleSession = user.role === "student"
        ? {
          ...session,
          records: (session.records || []).filter(
            (record) => String(record.studentId) === user._id,
          ),
        }
        : session;
      const serialized = serializeSession(visibleSession, course, students);
      const facultyMember = facultyById.get(String(session.facultyId));
      return {
        ...serialized,
        facultyName: facultyMember?.name || facultyMember?.fullName || "",
      };
    });

    res.status(200).json({
      sessions,
      summary: calculateAttendanceSummary(
        sessions,
        user.role === "student" ? user._id : null,
      ),
    });
  } catch (error) {
    console.error("Get attendance sessions error:", error);
    res.status(500).json({ message: "Failed to fetch attendance sessions." });
  }
};

const ensureCourseAttendanceIndexes = async () => {
  const collection = getDB().collection(COLLECTION);
  await Promise.all([
    collection.createIndex(
      { courseId: 1, date: 1 },
      { unique: true, name: "unique_course_attendance_date" },
    ),
    collection.createIndex({ facultyId: 1, date: -1 }),
    collection.createIndex({ "records.studentId": 1, date: -1 }),
    collection.createIndex({ status: 1, courseId: 1, date: -1 }),
  ]);
};

module.exports = {
  calculateAttendanceSummary,
  canManageAttendanceCourse,
  ensureCourseAttendanceIndexes,
  getAttendanceCourses,
  getAttendanceSessions,
  getCourseAttendanceRoster,
  saveCourseAttendance,
  validDate,
};
