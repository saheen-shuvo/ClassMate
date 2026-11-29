const { ObjectId } = require("mongodb");
const { getClient, getDB } = require("../config/db");
const { addStudentToCourse } = require("./courseController");

const REQUESTS = "enrollmentRequests";
const NOTIFICATIONS = "notifications";
const LEGACY_REQUEST_INDEX = "unique_student_course_request";
const PENDING_REQUEST_INDEX = "unique_pending_student_course_request";

const ensureEnrollmentIndexes = async () => {
  const db = getDB();
  const requests = db.collection(REQUESTS);
  await requests.createIndex(
    { studentId: 1, courseId: 1, status: 1 },
    {
      unique: true,
      partialFilterExpression: { status: "pending" },
      name: PENDING_REQUEST_INDEX,
    },
  );
  const indexes = await requests.listIndexes().toArray();
  const legacyIndexes = indexes.filter((index) =>
    index.unique &&
      !index.partialFilterExpression &&
      (index.name === LEGACY_REQUEST_INDEX ||
        (Object.keys(index.key).length === 2 &&
          index.key.studentId === 1 &&
          index.key.courseId === 1)),
  );
  for (const index of legacyIndexes) {
    await requests.dropIndex(index.name);
  }

  await Promise.all([
    requests.createIndex({ status: 1, createdAt: -1 }),
    db.collection(NOTIFICATIONS).createIndex(
      { recipientId: 1, requestId: 1, type: 1 },
      { unique: true, name: "unique_request_notification" },
    ),
    db.collection(NOTIFICATIONS).createIndex({ recipientId: 1, createdAt: -1 }),
  ]);
};

const createHttpError = (status, message) => Object.assign(new Error(message), { status });
const userId = (value) => new ObjectId(value);

const serializeRequests = async (db, requests, session) => {
  const studentIds = [...new Set(requests.map((request) => String(request.studentId)))].map(userId);
  const courseIds = [...new Set(requests.map((request) => String(request.courseId)))].map(userId);
  const reviewerIds = [...new Set(requests.map((request) => request.reviewedBy).filter(Boolean).map(String))].map(userId);
  const options = session ? { session } : {};
  const [students, courses, reviewers] = await Promise.all([
    studentIds.length ? db.collection("users").find({ _id: { $in: studentIds } }, options).toArray() : [],
    courseIds.length ? db.collection("courses").find({ _id: { $in: courseIds } }, options).toArray() : [],
    reviewerIds.length ? db.collection("users").find({ _id: { $in: reviewerIds } }, options).toArray() : [],
  ]);
  const studentMap = new Map(students.map((student) => [String(student._id), student]));
  const courseMap = new Map(courses.map((course) => [String(course._id), course]));
  const reviewerMap = new Map(reviewers.map((reviewer) => [String(reviewer._id), reviewer]));
  const staffIds = [...new Set(courses.map((course) => course.facultyId).filter(Boolean).map(String))].map(userId);
  const faculty = staffIds.length
    ? await db.collection("users").find({ _id: { $in: staffIds } }, options).toArray()
    : [];
  const facultyMap = new Map(faculty.map((member) => [String(member._id), member]));

  return requests.map((request) => {
    const course = courseMap.get(String(request.courseId));
    const member = studentMap.get(String(request.studentId));
    const reviewer = request.reviewedBy ? reviewerMap.get(String(request.reviewedBy)) : null;
    return {
      ...request,
      _id: String(request._id),
      studentId: String(request.studentId),
      courseId: String(request.courseId),
      reviewedBy: request.reviewedBy ? String(request.reviewedBy) : null,
      student: member ? {
        _id: String(member._id),
        name: member.name || member.fullName || "",
        studentId: member.studentId || "",
        email: member.email || "",
      } : null,
      course: course ? {
        _id: String(course._id),
        courseCode: course.courseCode,
        title: course.title,
        description: course.description || "",
        department: course.department,
        semester: course.semester,
        academicYear: course.academicYear,
        status: course.status,
        faculty: course.facultyId ? {
          name: facultyMap.get(String(course.facultyId))?.name || "",
        } : null,
      } : null,
      reviewer: reviewer ? { _id: String(reviewer._id), name: reviewer.name || "" } : null,
    };
  });
};

const getAvailableCourses = async (req, res) => {
  try {
    const db = getDB();
    const studentObjectId = userId(req.user._id);
    const [courses, requests] = await Promise.all([
      db.collection("courses").find({ status: "active" }).sort({
        academicYear: -1,
        semester: 1,
        courseCode: 1,
      }).toArray(),
      db.collection(REQUESTS).find({ studentId: studentObjectId }).sort({ createdAt: -1 }).toArray(),
    ]);
    const facultyIds = [...new Set(courses.map((course) => course.facultyId).filter(Boolean).map(String))].map(userId);
    const faculty = facultyIds.length
      ? await db.collection("users").find({ _id: { $in: facultyIds } }).toArray()
      : [];
    const facultyMap = new Map(faculty.map((member) => [String(member._id), member]));
    const requestMap = new Map();
    for (const request of requests) {
      if (!requestMap.has(String(request.courseId))) {
        requestMap.set(String(request.courseId), request);
      }
    }

    res.status(200).json(courses.map((course) => {
      const request = requestMap.get(String(course._id));
      const enrolled = (course.studentIds || []).some((id) => String(id) === req.user._id);
      return {
        _id: String(course._id),
        courseCode: course.courseCode,
        title: course.title,
        description: course.description || "",
        department: course.department,
        semester: course.semester,
        academicYear: course.academicYear,
        faculty: course.facultyId ? { name: facultyMap.get(String(course.facultyId))?.name || "" } : null,
        enrollmentCount: (course.studentIds || []).length,
        enrollmentStatus: enrolled ? "enrolled" : request?.status || null,
      };
    }));
  } catch (error) {
    console.error("Get available courses error:", error);
    res.status(500).json({ message: "Failed to fetch available courses." });
  }
};

const getEnrollmentRequests = async (req, res) => {
  try {
    const db = getDB();
    const filter = req.user.role === "student"
      ? { studentId: userId(req.user._id) }
      : {};
    if (["pending", "approved", "rejected"].includes(req.query.status)) filter.status = req.query.status;
    const requests = await db.collection(REQUESTS).find(filter).sort({ createdAt: -1 }).limit(500).toArray();
    let serialized = await serializeRequests(db, requests);
    const query = typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";
    if (query) {
      serialized = serialized.filter((request) =>
        [request.student?.name, request.student?.studentId, request.student?.email, request.course?.courseCode, request.course?.title]
          .some((value) => String(value || "").toLowerCase().includes(query)),
      );
    }
    res.status(200).json(serialized);
  } catch (error) {
    console.error("Get enrollment requests error:", error);
    res.status(500).json({ message: "Failed to fetch enrollment requests." });
  }
};

const getEnrollmentRequest = async (req, res) => {
  try {
    if (!ObjectId.isValid(req.params.id)) return res.status(400).json({ message: "Invalid enrollment request ID." });
    const filter = { _id: userId(req.params.id) };
    if (req.user.role === "student") filter.studentId = userId(req.user._id);
    const db = getDB();
    const request = await db.collection(REQUESTS).findOne(filter);
    if (!request) return res.status(404).json({ message: "Enrollment request not found." });
    const [serialized] = await serializeRequests(db, [request]);
    res.status(200).json(serialized);
  } catch (error) {
    console.error("Get enrollment request error:", error);
    res.status(500).json({ message: "Failed to fetch enrollment request." });
  }
};

const createEnrollmentRequest = async (req, res) => {
  if (!req.body || typeof req.body.courseId !== "string" || !ObjectId.isValid(req.body.courseId)) {
    return res.status(400).json({ message: "A valid courseId is required." });
  }

  const db = getDB();
  const session = getClient().startSession();
  const studentObjectId = userId(req.user._id);
  const courseObjectId = userId(req.body.courseId);
  const now = new Date();
  let newRequest;
  try {
    await session.withTransaction(async () => {
      const course = await db.collection("courses").findOne({ _id: courseObjectId }, { session });
      if (!course) throw createHttpError(404, "Course not found.");
      if (course.status !== "active") throw createHttpError(409, "Students can only request active courses.");
      const previousRequest = await db.collection(REQUESTS).findOne({
        studentId: studentObjectId,
        courseId: courseObjectId,
        status: { $in: ["pending", "approved"] },
      }, { session });
      if (previousRequest?.status === "pending") {
        throw createHttpError(409, "You already have a pending request for this course.");
      }
      if (previousRequest?.status === "approved") {
        throw createHttpError(409, "Your enrollment request for this course was already approved.");
      }
      if ((course.studentIds || []).some((id) => String(id) === req.user._id)) {
        throw createHttpError(409, "You are already enrolled in this course.");
      }

      const request = {
        studentId: studentObjectId,
        courseId: courseObjectId,
        status: "pending",
        requestedAt: now,
        reviewedBy: null,
        reviewedAt: null,
        reviewNote: "",
        createdAt: now,
        updatedAt: now,
      };
      const inserted = await db.collection(REQUESTS).insertOne(request, { session });
      newRequest = { ...request, _id: inserted.insertedId };
      const admins = await db.collection("users").find(
        { role: "admin", active: { $ne: false } },
        { projection: { _id: 1 } },
      ).toArray();
      if (admins.length) {
        const student = await db.collection("users").findOne({ _id: studentObjectId }, { session });
        const notification = admins.map((admin) => ({
          recipientId: admin._id,
          requestId: inserted.insertedId,
          type: "enrollment_request_submitted",
          title: "New enrollment request",
          message: `${student?.name || "A student"} requested ${course.courseCode} — ${course.title}.`,
          courseId: courseObjectId,
          readAt: null,
          createdAt: now,
        }));
        await db.collection(NOTIFICATIONS).insertMany(notification, { session });
      }
    });
    const [serialized] = await serializeRequests(db, [newRequest]);
    res.status(201).json({ message: "Enrollment request submitted.", request: serialized });
  } catch (error) {
    if (error?.code === 11000) return res.status(409).json({ message: "You have already requested enrollment in this course." });
    if (error.status) return res.status(error.status).json({ message: error.message });
    console.error("Create enrollment request error:", error);
    res.status(500).json({ message: "Failed to submit enrollment request." });
  } finally {
    await session.endSession();
  }
};

const reviewEnrollmentRequest = async (req, res) => {
  const { status, reviewNote } = req.body || {};
  if (!["approved", "rejected"].includes(status)) {
    return res.status(400).json({ message: "Review status must be approved or rejected." });
  }
  if (reviewNote !== undefined && (typeof reviewNote !== "string" || reviewNote.trim().length > 1000)) {
    return res.status(400).json({ message: "Review note must be text no longer than 1000 characters." });
  }
  if (!ObjectId.isValid(req.params.id)) return res.status(400).json({ message: "Invalid enrollment request ID." });

  const db = getDB();
  const session = getClient().startSession();
  const requestId = userId(req.params.id);
  const reviewedBy = userId(req.user._id);
  const reviewedAt = new Date();
  let reviewedRequest;
  try {
    await session.withTransaction(async () => {
      const request = await db.collection(REQUESTS).findOne({ _id: requestId }, { session });
      if (!request) throw createHttpError(404, "Enrollment request not found.");
      if (request.status !== "pending") throw createHttpError(409, "Only pending requests can be reviewed.");
      const course = await db.collection("courses").findOne({ _id: request.courseId }, { session });
      if (status === "approved") {
        if (!course || course.status !== "active") throw createHttpError(409, "The course is no longer active.");
        const student = await db.collection("users").findOne(
          { _id: request.studentId, role: "student", active: { $ne: false } },
          { session },
        );
        if (!student) throw createHttpError(409, "The student account is no longer active.");
        if ((course.studentIds || []).some((id) => String(id) === String(request.studentId))) {
          throw createHttpError(409, "This student is already enrolled in the course.");
        }
        if (!(await addStudentToCourse(db, request.courseId, request.studentId, session))) {
          throw createHttpError(409, "The student is already enrolled or the course became inactive.");
        }
      }

      const update = await db.collection(REQUESTS).updateOne(
        { _id: requestId, status: "pending" },
        { $set: {
          status,
          reviewedBy,
          reviewedAt,
          reviewNote: typeof reviewNote === "string" ? reviewNote.trim() : "",
          updatedAt: reviewedAt,
        } },
        { session },
      );
      if (!update.modifiedCount) throw createHttpError(409, "This request was already reviewed.");
      reviewedRequest = {
        ...request,
        status,
        reviewedBy,
        reviewedAt,
        reviewNote: typeof reviewNote === "string" ? reviewNote.trim() : "",
        updatedAt: reviewedAt,
      };
      await db.collection(NOTIFICATIONS).insertOne({
        recipientId: request.studentId,
        requestId,
        type: "enrollment_request_reviewed",
        title: `Enrollment request ${status}`,
        message: status === "approved"
          ? `${course.courseCode} — ${course.title} was approved.`
          : `${course?.courseCode || "Your requested course"} was not approved.`,
        courseId: request.courseId,
        readAt: null,
        createdAt: reviewedAt,
      }, { session });
    });
    const [serialized] = await serializeRequests(db, [reviewedRequest]);
    res.status(200).json({ message: `Enrollment request ${status}.`, request: serialized });
  } catch (error) {
    if (error?.code === 11000) return res.status(409).json({ message: "A notification for this request decision already exists." });
    if (error.status) return res.status(error.status).json({ message: error.message });
    console.error("Review enrollment request error:", error);
    res.status(500).json({ message: "Failed to review enrollment request." });
  } finally {
    await session.endSession();
  }
};

module.exports = {
  createEnrollmentRequest,
  ensureEnrollmentIndexes,
  getAvailableCourses,
  getEnrollmentRequest,
  getEnrollmentRequests,
  reviewEnrollmentRequest,
};
