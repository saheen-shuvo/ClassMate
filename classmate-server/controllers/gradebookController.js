const { ObjectId } = require("mongodb");
const { getClient, getDB } = require("../config/db");
const {
  canViewCourseRecord,
  courseIdsForUser,
} = require("../utils/courseAccess");
const { createNotifications } = require("../utils/notifications");

const ASSESSMENTS = "gradebookAssessments";
const MARKS = "gradebookMarks";
const COURSES = "courses";
const USERS = "users";
const CATEGORIES = ["Quiz", "Assignment", "Midterm", "Final"];
const OBJECT_ID_PATTERN = /^[0-9a-f]{24}$/i;

const isValidId = (value) =>
  typeof value === "string" && OBJECT_ID_PATTERN.test(value);

const isValidDate = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const validateAssessment = (body = {}) => {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Assessment details must be an object." };
  }
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const category = body.category;
  const date = body.assessmentDate;
  const maxMarks = Number(body.maxMarks);

  if (!title || title.length > 120) {
    return { error: "Assessment title is required and must be 120 characters or fewer." };
  }
  if (!CATEGORIES.includes(category)) {
    return { error: "Select a valid assessment category." };
  }
  if (!isValidDate(date)) {
    return { error: "Provide a valid assessment date." };
  }
  if (!Number.isFinite(maxMarks) || maxMarks <= 0 || maxMarks > 10000) {
    return { error: "Maximum marks must be greater than 0 and no more than 10000." };
  }
  return {
    assessment: {
      title,
      normalizedTitle: title.toLowerCase(),
      category,
      assessmentDate: date,
      maxMarks,
    },
  };
};

const canManageAssessmentCourse = (course, user) =>
  user?.role === "admin" ||
  (user?.role === "faculty" &&
    course?.status === "active" &&
    String(course.facultyId) === String(user._id));

const httpError = (status, message) => Object.assign(new Error(message), { status });

const withTransaction = async (work) => {
  const session = getClient().startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
};

const loadAssessment = async (db, id, user, session = null) => {
  if (!isValidId(id)) throw httpError(400, "Invalid assessment ID.");
  const options = session ? { session } : {};
  const assessment = await db.collection(ASSESSMENTS).findOne(
    { _id: new ObjectId(id) },
    options,
  );
  if (!assessment) throw httpError(404, "Assessment not found.");

  const course = await db.collection(COURSES).findOne(
    { _id: assessment.courseId },
    options,
  );
  if (!course) throw httpError(404, "Assessment course not found.");
  if (!canViewCourseRecord(course, user)) {
    throw httpError(403, "You are not a member of this course.");
  }
  if (["student", "cr"].includes(user.role) && assessment.status !== "published") {
    throw httpError(404, "Assessment not found.");
  }
  return { assessment, course };
};

const loadRoster = async (db, course, session = null) => {
  const studentIds = course.studentIds || [];
  if (!studentIds.length) return [];
  return db.collection(USERS).find(
    { _id: { $in: studentIds }, role: "student" },
    {
      projection: { name: 1, fullName: 1, studentId: 1 },
      ...(session ? { session } : {}),
    },
  ).sort({ name: 1, fullName: 1 }).toArray();
};

const serializeCourse = (course) => ({
  _id: String(course._id),
  courseCode: course.courseCode || "",
  title: course.title || "",
  semester: course.semester || "",
  academicYear: course.academicYear || "",
  facultyId: course.facultyId ? String(course.facultyId) : "",
});

const serializeAssessment = (assessment, course, user) => ({
  _id: String(assessment._id),
  courseId: String(assessment.courseId),
  courseCode: course?.courseCode || "",
  courseTitle: course?.title || "",
  facultyId: assessment.facultyId ? String(assessment.facultyId) : "",
  category: assessment.category,
  title: assessment.title,
  maxMarks: assessment.maxMarks,
  assessmentDate: assessment.assessmentDate,
  status: assessment.status,
  revision: assessment.revision || 0,
  createdBy: String(assessment.createdBy),
  createdAt: assessment.createdAt,
  updatedBy: String(assessment.updatedBy),
  updatedAt: assessment.updatedAt,
  publishedBy: assessment.publishedBy ? String(assessment.publishedBy) : null,
  publishedAt: assessment.publishedAt || null,
  publicationHistory: user.role === "admin" || user.role === "faculty"
    ? assessment.publicationHistory || []
    : undefined,
});

const serializeMark = (mark, student) => ({
  _id: String(mark._id),
  assessmentId: String(mark.assessmentId),
  courseId: String(mark.courseId),
  studentId: String(mark.studentId),
  studentName: student?.name || student?.fullName || "",
  studentNumber: student?.studentId || "",
  obtainedMarks: mark.obtainedMarks,
  createdBy: String(mark.createdBy),
  createdAt: mark.createdAt,
  updatedBy: String(mark.updatedBy),
  updatedAt: mark.updatedAt,
});

const getGradebookCourses = async (req, res) => {
  try {
    const db = getDB();
    let filter = {};
    if (req.user.role === "admin") {
      filter = {};
    } else if (["faculty", "cr"].includes(req.user.role)) {
      filter[req.user.role === "faculty" ? "facultyId" : "crId"] = new ObjectId(req.user._id);
      filter.status = "active";
    } else if (req.user.role === "student") {
      filter = { studentIds: new ObjectId(req.user._id), status: "active" };
    } else {
      return res.status(403).json({ message: "You cannot view Gradebook courses." });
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
    res.status(200).json(courses.map((course) => ({
      ...serializeCourse(course),
      facultyName: facultyById.get(String(course.facultyId))?.name ||
        facultyById.get(String(course.facultyId))?.fullName || "",
    })));
  } catch (error) {
    console.error("Get Gradebook courses error:", error);
    res.status(500).json({ message: "Failed to fetch Gradebook courses." });
  }
};

const getAssessments = async (req, res) => {
  try {
    const db = getDB();
    const filter = {};
    let visibleCourseIds = null;
    if (req.user.role !== "admin") {
      visibleCourseIds = await courseIdsForUser(db, req.user);
      if (!visibleCourseIds.length) return res.status(200).json([]);
      filter.courseId = { $in: visibleCourseIds };
    }

    if (req.query.courseId !== undefined) {
      if (!isValidId(req.query.courseId)) {
        return res.status(400).json({ message: "Invalid course ID." });
      }
      const courseId = new ObjectId(req.query.courseId);
      if (
        visibleCourseIds &&
        !visibleCourseIds.some((id) => String(id) === String(courseId))
      ) {
        return res.status(403).json({ message: "You are not a member of this course." });
      }
      filter.courseId = courseId;
    }

    if (req.query.category !== undefined) {
      if (!CATEGORIES.includes(req.query.category)) {
        return res.status(400).json({ message: "Invalid assessment category." });
      }
      filter.category = req.query.category;
    }
    if (req.query.assessmentDate !== undefined) {
      if (!isValidDate(req.query.assessmentDate)) {
        return res.status(400).json({ message: "Invalid assessment date." });
      }
      filter.assessmentDate = req.query.assessmentDate;
    }

    if (req.user.role === "admin") {
      if (req.query.facultyId !== undefined) {
        if (!isValidId(req.query.facultyId)) {
          return res.status(400).json({ message: "Invalid faculty ID." });
        }
        filter.facultyId = new ObjectId(req.query.facultyId);
      }
      if (req.query.studentId !== undefined) {
        if (!isValidId(req.query.studentId)) {
          return res.status(400).json({ message: "Invalid student ID." });
        }
        const marks = await db.collection(MARKS).find(
          { studentId: new ObjectId(req.query.studentId) },
          { projection: { assessmentId: 1 } },
        ).toArray();
        const assessmentIds = [...new Set(marks.map((mark) => String(mark.assessmentId)))]
          .map((id) => new ObjectId(id));
        filter._id = { $in: assessmentIds };
      }
    } else if (req.query.facultyId !== undefined || req.query.studentId !== undefined) {
      return res.status(403).json({ message: "Only Admin can filter Gradebook by user." });
    }

    if (["student", "cr"].includes(req.user.role)) filter.status = "published";
    const assessments = await db.collection(ASSESSMENTS).find(filter)
      .sort({ assessmentDate: -1, createdAt: -1 }).toArray();
    const courseIds = [...new Set(assessments.map((assessment) => String(assessment.courseId)))]
      .map((id) => new ObjectId(id));
    const courses = courseIds.length
      ? await db.collection(COURSES).find({ _id: { $in: courseIds } }).toArray()
      : [];
    const coursesById = new Map(courses.map((course) => [String(course._id), course]));
    const assessmentIds = assessments.map((assessment) => assessment._id);
    const markFilter = { assessmentId: { $in: assessmentIds } };
    if (req.user.role === "student") markFilter.studentId = new ObjectId(req.user._id);
    const marks = assessmentIds.length
      ? await db.collection(MARKS).find(markFilter).toArray()
      : [];
    const marksByAssessment = new Map();
    for (const mark of marks) {
      const key = String(mark.assessmentId);
      if (!marksByAssessment.has(key)) marksByAssessment.set(key, []);
      marksByAssessment.get(key).push(mark);
    }

    res.status(200).json(assessments.map((assessment) => {
      const serialized = serializeAssessment(
        assessment,
        coursesById.get(String(assessment.courseId)),
        req.user,
      );
      const assessmentMarks = marksByAssessment.get(String(assessment._id)) || [];
      if (req.user.role === "student") {
        serialized.myMark = assessmentMarks[0]?.obtainedMarks ?? null;
      } else {
        const graded = assessmentMarks
          .map((mark) => mark.obtainedMarks)
          .filter((value) => Number.isFinite(value));
        serialized.summary = {
          markedStudents: graded.length,
          averageMarks: graded.length
            ? Number((graded.reduce((sum, value) => sum + value, 0) / graded.length).toFixed(2))
            : null,
        };
      }
      return serialized;
    }));
  } catch (error) {
    console.error("Get Gradebook assessments error:", error);
    res.status(500).json({ message: "Failed to fetch assessments." });
  }
};

const getCourseStudents = async (req, res) => {
  try {
    if (!isValidId(req.params.courseId)) {
      return res.status(400).json({ message: "Invalid course ID." });
    }
    const db = getDB();
    const course = await db.collection(COURSES).findOne({
      _id: new ObjectId(req.params.courseId),
    });
    if (!course) return res.status(404).json({ message: "Course not found." });
    if (!canManageAssessmentCourse(course, req.user)) {
      return res.status(403).json({ message: "You are not authorized to view this roster." });
    }
    const students = await loadRoster(db, course);
    res.status(200).json(students.map((student) => ({
      _id: String(student._id),
      name: student.name || student.fullName || "",
      studentId: student.studentId || "",
    })));
  } catch (error) {
    console.error("Get Gradebook roster error:", error);
    res.status(500).json({ message: "Failed to fetch enrolled students." });
  }
};

const createAssessment = async (req, res) => {
  try {
    const { courseId } = req.body || {};
    if (!isValidId(courseId)) return res.status(400).json({ message: "A valid course ID is required." });
    const details = validateAssessment(req.body);
    if (details.error) return res.status(400).json({ message: details.error });
    const db = getDB();
    const course = await db.collection(COURSES).findOne({ _id: new ObjectId(courseId) });
    if (!course) return res.status(404).json({ message: "Course not found." });
    if (!canManageAssessmentCourse(course, req.user)) {
      return res.status(403).json({ message: "You are not authorized to manage this course." });
    }

    const now = new Date();
    const assessment = {
      ...details.assessment,
      courseId: course._id,
      facultyId: course.facultyId || null,
      status: "draft",
      revision: 0,
      createdBy: new ObjectId(req.user._id),
      updatedBy: new ObjectId(req.user._id),
      createdAt: now,
      updatedAt: now,
      publicationHistory: [],
    };
    const { insertedId } = await db.collection(ASSESSMENTS).insertOne(assessment);
    res.status(201).json({
      message: "Assessment draft created.",
      assessment: serializeAssessment(
        { ...assessment, _id: insertedId },
        course,
        req.user,
      ),
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({
        message: "An assessment with this title, category, and date already exists for the course.",
      });
    }
    console.error("Create assessment error:", error);
    res.status(500).json({ message: "Failed to create assessment." });
  }
};

const updateAssessment = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ message: "Invalid assessment ID." });
    const details = validateAssessment(req.body);
    if (details.error) return res.status(400).json({ message: details.error });
    const db = getDB();
    const updated = await withTransaction(async (session) => {
      const { assessment, course } = await loadAssessment(db, id, req.user, session);
      if (!canManageAssessmentCourse(course, req.user)) {
        throw httpError(403, "You are not authorized to manage this course.");
      }
      if (assessment.status !== "draft") {
        throw httpError(409, "Reopen published results before editing this assessment.");
      }
      const markAboveLimit = await db.collection(MARKS).findOne(
        { assessmentId: assessment._id, obtainedMarks: { $gt: details.assessment.maxMarks } },
        { session },
      );
      if (markAboveLimit) {
        throw httpError(409, "Maximum marks cannot be lower than marks already entered.");
      }

      const now = new Date();
      const result = await db.collection(ASSESSMENTS).updateOne(
        { _id: assessment._id, status: "draft", revision: assessment.revision || 0 },
        {
          $set: {
            ...details.assessment,
            updatedBy: new ObjectId(req.user._id),
            updatedAt: now,
          },
          $inc: { revision: 1 },
        },
        { session },
      );
      if (!result.modifiedCount) throw httpError(409, "Assessment changed; reload before editing.");
      return db.collection(ASSESSMENTS).findOne({ _id: assessment._id }, { session });
    });
    const course = await getDB().collection(COURSES).findOne({ _id: updated.courseId });
    res.status(200).json({
      message: "Assessment updated.",
      assessment: serializeAssessment(updated, course, req.user),
    });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    if (error?.code === 11000) {
      return res.status(409).json({ message: "That assessment title, category, and date already exists." });
    }
    console.error("Update assessment error:", error);
    res.status(500).json({ message: "Failed to update assessment." });
  }
};

const getAssessmentMarks = async (req, res) => {
  try {
    const db = getDB();
    const { assessment, course } = await loadAssessment(db, req.params.id, req.user);
    const filter = { assessmentId: assessment._id };
    if (req.user.role === "student") {
      filter.studentId = new ObjectId(req.user._id);
    } else if (req.query.studentId !== undefined) {
      if (req.user.role !== "admin") {
        return res.status(403).json({ message: "Only Admin can filter marks by student." });
      }
      if (!isValidId(req.query.studentId)) {
        return res.status(400).json({ message: "Invalid student ID." });
      }
      filter.studentId = new ObjectId(req.query.studentId);
    }
    const marks = await db.collection(MARKS).find(filter).sort({ studentId: 1 }).toArray();
    const students = marks.length
      ? await db.collection(USERS).find(
        { _id: { $in: marks.map((mark) => mark.studentId) } },
        { projection: { name: 1, fullName: 1, studentId: 1 } },
      ).toArray()
      : [];
    const studentsById = new Map(students.map((student) => [String(student._id), student]));
    res.status(200).json({
      assessment: serializeAssessment(assessment, course, req.user),
      marks: marks.map((mark) => serializeMark(mark, studentsById.get(String(mark.studentId)))),
    });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    console.error("Get assessment marks error:", error);
    res.status(500).json({ message: "Failed to fetch assessment marks." });
  }
};

const saveAssessmentMarks = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ message: "Invalid assessment ID." });
    const { revision, marks } = req.body || {};
    if (!Number.isInteger(revision) || !Array.isArray(marks) || marks.length > 1000) {
      return res.status(400).json({ message: "A valid revision and marks array are required." });
    }
    if (marks.some((entry) =>
      !entry ||
      !isValidId(entry.studentId) ||
      (entry.obtainedMarks !== null &&
        (!Number.isFinite(entry.obtainedMarks) || entry.obtainedMarks < 0)),
    )) {
      return res.status(400).json({ message: "Each mark must be a non-negative number or blank." });
    }
    const studentIds = marks.map((entry) => entry.studentId.toLowerCase());
    if (new Set(studentIds).size !== studentIds.length) {
      return res.status(400).json({ message: "Duplicate student marks are not allowed." });
    }

    const db = getDB();
    const saved = await withTransaction(async (session) => {
      const { assessment, course } = await loadAssessment(db, id, req.user, session);
      if (!canManageAssessmentCourse(course, req.user)) {
        throw httpError(403, "You are not authorized to manage this course.");
      }
      if (assessment.status !== "draft") {
        throw httpError(409, "Reopen published results before changing marks.");
      }
      if (assessment.revision !== revision) {
        throw httpError(409, "Assessment changed; reload the marks before saving.");
      }
      if (marks.some((entry) => entry.obtainedMarks != null && entry.obtainedMarks > assessment.maxMarks)) {
        throw httpError(400, `Obtained marks cannot exceed ${assessment.maxMarks}.`);
      }

      const roster = await loadRoster(db, course, session);
      const enrolledIds = new Set(roster.map((student) => String(student._id).toLowerCase()));
      if (marks.some((entry) => !enrolledIds.has(entry.studentId.toLowerCase()))) {
        throw httpError(403, "Marks can only be recorded for currently enrolled students.");
      }

      const now = new Date();
      const update = await db.collection(ASSESSMENTS).updateOne(
        { _id: assessment._id, status: "draft", revision },
        {
          $set: { updatedBy: new ObjectId(req.user._id), updatedAt: now },
          $inc: { revision: 1 },
        },
        { session },
      );
      if (!update.modifiedCount) throw httpError(409, "Assessment changed; reload before saving.");

      for (const entry of marks) {
        const studentId = new ObjectId(entry.studentId);
        await db.collection(MARKS).updateOne(
          { assessmentId: assessment._id, studentId },
          {
            $set: {
              courseId: course._id,
              obtainedMarks: entry.obtainedMarks,
              updatedBy: new ObjectId(req.user._id),
              updatedAt: now,
            },
            $setOnInsert: {
              assessmentId: assessment._id,
              studentId,
              createdBy: new ObjectId(req.user._id),
              createdAt: now,
            },
          },
          { upsert: true, session },
        );
      }

      const savedAssessment = await db.collection(ASSESSMENTS).findOne(
        { _id: assessment._id },
        { session },
      );
      const savedMarks = marks.length
        ? await db.collection(MARKS).find(
          { assessmentId: assessment._id },
          { session },
        ).toArray()
        : [];
      return { assessment: savedAssessment, course, roster, marks: savedMarks };
    });

    const studentsById = new Map(saved.roster.map((student) => [String(student._id), student]));
    res.status(200).json({
      message: "Draft marks saved.",
      assessment: serializeAssessment(saved.assessment, saved.course, req.user),
      marks: saved.marks.map((mark) => serializeMark(mark, studentsById.get(String(mark.studentId)))),
    });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    if (error?.code === 11000) {
      return res.status(409).json({ message: "Duplicate student marks were detected." });
    }
    console.error("Save assessment marks error:", error);
    res.status(500).json({ message: "Failed to save marks." });
  }
};

const publishAssessment = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ message: "Invalid assessment ID." });
    const db = getDB();
    const assessment = await withTransaction(async (session) => {
      const loaded = await loadAssessment(db, id, req.user, session);
      if (!canManageAssessmentCourse(loaded.course, req.user)) {
        throw httpError(403, "You are not authorized to manage this course.");
      }
      if (loaded.assessment.status !== "draft") {
        throw httpError(409, "Only draft assessments can be published.");
      }

      const roster = await loadRoster(db, loaded.course, session);
      if (!roster.length) throw httpError(409, "Enroll students before publishing results.");
      const marks = await db.collection(MARKS).find(
        { assessmentId: loaded.assessment._id },
        { session },
      ).toArray();
      const marksByStudent = new Map(marks.map((mark) => [
        String(mark.studentId),
        mark.obtainedMarks,
      ]));
      if (roster.some((student) => !Number.isFinite(marksByStudent.get(String(student._id))))) {
        throw httpError(409, "Enter marks for every enrolled student before publishing.");
      }

      const now = new Date();
      const result = await db.collection(ASSESSMENTS).updateOne(
        {
          _id: loaded.assessment._id,
          status: "draft",
          revision: loaded.assessment.revision || 0,
        },
        {
          $set: {
            status: "published",
            publishedBy: new ObjectId(req.user._id),
            publishedAt: now,
            updatedBy: new ObjectId(req.user._id),
            updatedAt: now,
          },
          $push: {
            publicationHistory: {
              publishedBy: new ObjectId(req.user._id),
              publishedAt: now,
            },
          },
          $inc: { revision: 1 },
        },
        { session },
      );
      if (!result.modifiedCount) throw httpError(409, "Assessment changed; reload before publishing.");
      await createNotifications(db, {
        recipientIds: roster.map((student) => student._id),
        type: "results_published",
        eventId: `${loaded.assessment._id}:${(loaded.assessment.revision || 0) + 1}`,
        title: "Results published",
        message: `New results for ${loaded.course.courseCode} are available.`,
        tab: "gradebook",
        createdAt: now,
        session,
      });
      return db.collection(ASSESSMENTS).findOne(
        { _id: loaded.assessment._id },
        { session },
      );
    });
    const course = await db.collection(COURSES).findOne({ _id: assessment.courseId });
    res.status(200).json({
      message: "Results published.",
      assessment: serializeAssessment(assessment, course, req.user),
    });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    console.error("Publish assessment error:", error);
    res.status(500).json({ message: "Failed to publish results." });
  }
};

const reopenAssessment = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ message: "Invalid assessment ID." });
    const db = getDB();
    const assessment = await withTransaction(async (session) => {
      const loaded = await loadAssessment(db, id, req.user, session);
      if (!canManageAssessmentCourse(loaded.course, req.user)) {
        throw httpError(403, "You are not authorized to manage this course.");
      }
      if (loaded.assessment.status !== "published") {
        throw httpError(409, "Only published assessments can be reopened.");
      }

      const now = new Date();
      const result = await db.collection(ASSESSMENTS).updateOne(
        {
          _id: loaded.assessment._id,
          status: "published",
          revision: loaded.assessment.revision || 0,
        },
        {
          $set: {
            status: "draft",
            reopenedBy: new ObjectId(req.user._id),
            reopenedAt: now,
            updatedBy: new ObjectId(req.user._id),
            updatedAt: now,
          },
          $inc: { revision: 1 },
        },
        { session },
      );
      if (!result.modifiedCount) throw httpError(409, "Assessment changed; reload before reopening.");
      return db.collection(ASSESSMENTS).findOne(
        { _id: loaded.assessment._id },
        { session },
      );
    });
    const course = await db.collection(COURSES).findOne({ _id: assessment.courseId });
    res.status(200).json({
      message: "Results are now unpublished and can be edited.",
      assessment: serializeAssessment(assessment, course, req.user),
    });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    console.error("Reopen assessment error:", error);
    res.status(500).json({ message: "Failed to reopen results." });
  }
};

const ensureGradebookIndexes = async () => {
  const db = getDB();
  await Promise.all([
    db.collection(ASSESSMENTS).createIndex(
      { courseId: 1, category: 1, normalizedTitle: 1, assessmentDate: 1 },
      { unique: true, name: "unique_course_assessment_title_date" },
    ),
    db.collection(ASSESSMENTS).createIndex({ courseId: 1, status: 1, assessmentDate: -1 }),
    db.collection(ASSESSMENTS).createIndex({ facultyId: 1, assessmentDate: -1 }),
    db.collection(MARKS).createIndex(
      { assessmentId: 1, studentId: 1 },
      { unique: true, name: "unique_mark_per_assessment_student" },
    ),
    db.collection(MARKS).createIndex({ courseId: 1, studentId: 1, updatedAt: -1 }),
  ]);
};

module.exports = {
  CATEGORIES,
  canManageAssessmentCourse,
  createAssessment,
  ensureGradebookIndexes,
  getAssessmentMarks,
  getAssessments,
  getCourseStudents,
  getGradebookCourses,
  isValidDate,
  publishAssessment,
  reopenAssessment,
  saveAssessmentMarks,
  updateAssessment,
  validateAssessment,
};
