const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");
const {
  canManageLinkedCourse,
  canReadLinkedCourse,
  courseIdsForUser,
  getLinkedCourse,
  resolveCourseForResourceWrite,
} = require("../utils/courseAccess");

const QUIZZES = "quizzes";
const ATTEMPTS = "quizAttempts";
const QUESTIONS = "questions";
const OBJECT_ID_PATTERN = /^[0-9a-f]{24}$/i;
const QUIZ_STATUSES = ["Draft", "Published", "Closed"];
const MAX_DURATION_MINUTES = 1440;

const validId = (value) => typeof value === "string" && OBJECT_ID_PATTERN.test(value);
const objectId = (value) => new ObjectId(String(value));

const ensureQuizIndexes = async () => {
  const db = getDB();
  await Promise.all([
    db.collection(QUIZZES).createIndex({ courseId: 1, status: 1, startsAt: 1, endsAt: 1 }),
    db.collection(QUIZZES).createIndex({ "createdBy._id": 1, courseId: 1 }),
    db.collection(ATTEMPTS).createIndex({ quizId: 1, studentId: 1, attemptNumber: 1 }, { unique: true }),
    db.collection(ATTEMPTS).createIndex(
      { quizId: 1, studentId: 1 },
      {
        unique: true,
        partialFilterExpression: { status: { $in: ["in_progress", "submitting"] } },
      },
    ),
    db.collection(ATTEMPTS).createIndex({ studentId: 1, submittedAt: -1 }),
    db.collection(ATTEMPTS).createIndex({ quizId: 1, status: 1, submittedAt: -1 }),
  ]);
};

const parseQuizDetails = (body = {}) => {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Quiz details must be an object." };
  }
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const instructions = body.instructions === undefined
    ? ""
    : typeof body.instructions === "string"
      ? body.instructions.trim()
      : null;
  const durationMinutes = Number(body.durationMinutes);
  const maximumAttempts = Number(body.maximumAttempts);
  const startsAt = new Date(body.startsAt);
  const endsAt = new Date(body.endsAt);

  if (!title || title.length > 160) return { error: "Title is required and must be 160 characters or fewer." };
  if (description.length > 3000 || instructions === null || instructions.length > 5000) {
    return { error: "Description or instructions exceed the allowed length." };
  }
  if (!validId(body.courseId)) return { error: "A valid courseId is required." };
  if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > MAX_DURATION_MINUTES) {
    return { error: "Duration must be between 1 and 1440 minutes." };
  }
  if (!Number.isInteger(maximumAttempts) || maximumAttempts < 1 || maximumAttempts > 20) {
    return { error: "Maximum attempts must be between 1 and 20." };
  }
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || startsAt >= endsAt) {
    return { error: "Valid start and end times are required, and the end must follow the start." };
  }
  if (!QUIZ_STATUSES.includes(body.status || "Draft")) return { error: "Select a valid quiz status." };
  if (!Array.isArray(body.questions) || body.questions.length < 1 || body.questions.length > 100) {
    return { error: "Select between 1 and 100 questions." };
  }

  const questions = [];
  const questionIds = new Set();
  for (const item of body.questions) {
    if (!item || typeof item !== "object" || Array.isArray(item) || !validId(item.questionId)) {
      return { error: "Each selected question must have a valid questionId." };
    }
    const id = item.questionId.toLowerCase();
    const marks = Number(item.marks);
    if (questionIds.has(id)) return { error: "A question cannot be selected more than once." };
    if (!Number.isFinite(marks) || marks <= 0 || marks > 10000) {
      return { error: "Each question must have positive marks no greater than 10000." };
    }
    questionIds.add(id);
    questions.push({ questionId: new ObjectId(id), marks });
  }

  const totalMarks = questions.reduce((sum, question) => sum + question.marks, 0);
  if (!Number.isFinite(totalMarks) || totalMarks > 100000) return { error: "Total marks cannot exceed 100000." };
  if (body.totalMarks !== undefined && Number(body.totalMarks) !== totalMarks) {
    return { error: "Total marks are calculated from the selected question marks." };
  }

  return {
    quiz: {
      title,
      description,
      instructions: instructions || "",
      courseId: new ObjectId(body.courseId),
      questions,
      totalMarks,
      durationMinutes,
      startsAt,
      endsAt,
      maximumAttempts,
      status: body.status || "Draft",
    },
  };
};

const canManageQuiz = (quiz, course, user) => {
  if (!quiz || !user) return false;
  if (user.role === "admin") return true;
  if (!course) return false;
  if (!canManageLinkedCourse(course, user)) return false;
  if (user.role === "faculty") return true;
  return user.role === "cr" &&
    String(quiz.createdBy?._id) === String(user._id) &&
    quiz.createdBy?.role === "cr";
};

const serializeQuiz = (quiz, course, user, attemptInfo = {}) => ({
  id: String(quiz._id),
  title: quiz.title,
  description: quiz.description || "",
  instructions: quiz.instructions || "",
  courseId: String(quiz.courseId),
  courseCode: course?.courseCode || "",
  courseTitle: course?.title || "",
  questions: (quiz.questions || []).map((question) => ({
    questionId: String(question.questionId),
    marks: question.marks,
  })),
  totalMarks: quiz.totalMarks,
  durationMinutes: quiz.durationMinutes,
  startsAt: quiz.startsAt,
  endsAt: quiz.endsAt,
  maximumAttempts: quiz.maximumAttempts,
  status: quiz.status,
  createdBy: quiz.createdBy
    ? { id: String(quiz.createdBy._id), name: quiz.createdBy.name || "", role: quiz.createdBy.role || "" }
    : null,
  createdAt: quiz.createdAt,
  updatedAt: quiz.updatedAt,
  canManage: canManageQuiz(quiz, course, user),
  ...attemptInfo,
});

const studentAttemptView = (attempt, revealResults = false) => ({
  id: String(attempt._id),
  quizId: String(attempt.quizId),
  attemptNumber: attempt.attemptNumber,
  status: attempt.status,
  startedAt: attempt.startedAt,
  deadlineAt: attempt.deadlineAt,
  submittedAt: attempt.submittedAt || null,
  totalMarks: attempt.totalMarks,
  obtainedMarks: attempt.obtainedMarks ?? null,
  gradingStatus: attempt.gradingStatus || "pending",
  questions: (attempt.questions || []).map((question) => ({
    questionId: String(question.questionId),
    questionText: question.questionText,
    questionType: question.questionType,
    options: question.questionType === "true_false"
      ? ["True", "False"]
      : question.options || [],
    points: question.points,
    answer: question.answer ?? "",
    ...(revealResults && attempt.status === "submitted" ? {
      correctAnswer: question.correctAnswer,
      explanation: question.explanation || "",
      awardedMarks: question.awardedMarks ?? null,
      feedback: question.feedback || "",
      gradingStatus: question.gradingStatus,
    } : {}),
  })),
});

const managerAttemptView = (attempt) => ({
  ...studentAttemptView(attempt, true),
  student: {
    id: String(attempt.studentId),
    name: attempt.student?.name || "",
    email: attempt.student?.email || "",
  },
});

const loadQuiz = async (db, id) => db.collection(QUIZZES).findOne({ _id: objectId(id) });

const getAuthorizedQuiz = async (db, quiz, user, { manage = false } = {}) => {
  const course = await getLinkedCourse(db, quiz.courseId);
  const allowed = manage
    ? canManageQuiz(quiz, course, user)
    : canReadLinkedCourse(course, user);
  return allowed ? { course } : { error: { status: 403, message: "You are not authorized to access this course quiz." } };
};

const quizQuestionRecords = async (db, quiz) => {
  const ids = quiz.questions.map((question) => question.questionId);
  const records = await db.collection(QUESTIONS).find({
    _id: { $in: ids },
    courseId: quiz.courseId,
  }).toArray();
  const byId = new Map(records.map((question) => [String(question._id), question]));
  if (byId.size !== ids.length) return { error: "One or more selected questions no longer exist in this course." };
  return { records: quiz.questions.map((item) => ({ ...byId.get(String(item.questionId)), points: item.marks })) };
};

const validateSelectedQuestions = async (db, quiz) => {
  const selected = await quizQuestionRecords(db, quiz);
  if (selected.error) return { error: { status: 400, message: selected.error } };
  return selected;
};

const listQuizzes = async (req, res) => {
  try {
    const db = getDB();
    const user = req.user;
    const filter = {};
    if (user.role === "student") {
      const courseIds = await courseIdsForUser(db, user);
      filter.courseId = { $in: courseIds || [] };
      filter.status = "Published";
      if (req.query.courseId !== undefined) {
        if (!validId(req.query.courseId)) return res.status(400).json({ message: "Invalid course ID." });
        if (!(courseIds || []).some((id) => String(id) === req.query.courseId)) {
          return res.status(403).json({ message: "You are not a member of this course." });
        }
        filter.courseId = objectId(req.query.courseId);
      }
    } else {
      const courseIds = await courseIdsForUser(db, user);
      if (courseIds) filter.courseId = { $in: courseIds };
      if (user.role === "cr") filter["createdBy._id"] = objectId(user._id);
      if (req.query.courseId !== undefined) {
        if (!validId(req.query.courseId)) return res.status(400).json({ message: "Invalid course ID." });
        const course = await getLinkedCourse(db, req.query.courseId);
        if (!canManageLinkedCourse(course, user)) return res.status(403).json({ message: "You are not assigned to manage this course." });
        filter.courseId = objectId(req.query.courseId);
      }
    }

    const quizzes = await db.collection(QUIZZES).find(filter).sort({ startsAt: 1, createdAt: -1 }).toArray();
    const courseIds = [...new Set(quizzes.map((quiz) => String(quiz.courseId)))].map(objectId);
    const courses = courseIds.length
      ? await db.collection("courses").find({ _id: { $in: courseIds } }).toArray()
      : [];
    const courseMap = new Map(courses.map((course) => [String(course._id), course]));
    let attemptsByQuiz = new Map();
    if (user.role === "student" && quizzes.length) {
      const attempts = await db.collection(ATTEMPTS).find({
        quizId: { $in: quizzes.map((quiz) => quiz._id) },
        studentId: objectId(user._id),
      }).sort({ attemptNumber: -1 }).toArray();
      attemptsByQuiz = new Map();
      const reservedAttempts = new Map(quizzes.map((quiz) => [
        String(quiz._id),
        Number(quiz.attemptCounts?.[String(user._id)]) || 0,
      ]));
      for (const [quizId, attemptsUsed] of reservedAttempts) {
        attemptsByQuiz.set(quizId, { attemptsUsed, latestAttempt: null });
      }
      for (const attempt of attempts) {
        const id = String(attempt.quizId);
        const info = attemptsByQuiz.get(id);
        info.attemptsUsed = Math.max(info.attemptsUsed, attempt.attemptNumber);
        if (!info.latestAttempt || attempt.attemptNumber > info.latestAttempt.attemptNumber) {
          info.latestAttempt = {
            id: String(attempt._id),
            attemptNumber: attempt.attemptNumber,
            status: attempt.status,
            submittedAt: attempt.submittedAt || null,
            obtainedMarks: attempt.obtainedMarks ?? null,
            gradingStatus: attempt.gradingStatus || "pending",
          };
        }
        attemptsByQuiz.set(id, info);
      }
    }

    return res.status(200).json(quizzes.map((quiz) => serializeQuiz(
      quiz,
      courseMap.get(String(quiz.courseId)),
      user,
      user.role === "student" ? {
        attemptsUsed: attemptsByQuiz.get(String(quiz._id))?.attemptsUsed || 0,
        latestAttempt: attemptsByQuiz.get(String(quiz._id))?.latestAttempt || null,
      } : {},
    )));
  } catch (error) {
    console.error("List quizzes error:", error);
    return res.status(500).json({ message: "Failed to fetch quizzes." });
  }
};

const getQuiz = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: "Invalid quiz ID." });
  try {
    const db = getDB();
    const quiz = await loadQuiz(db, req.params.id);
    if (!quiz) return res.status(404).json({ message: "Quiz not found." });
    const access = await getAuthorizedQuiz(db, quiz, req.user, { manage: req.user.role !== "student" });
    if (access.error) return res.status(access.error.status).json({ message: access.error.message });
    if (req.user.role === "student" && quiz.status !== "Published") {
      return res.status(404).json({ message: "Quiz not found." });
    }
    return res.status(200).json(serializeQuiz(quiz, access.course, req.user));
  } catch (error) {
    console.error("Get quiz error:", error);
    return res.status(500).json({ message: "Failed to fetch quiz." });
  }
};

const createQuiz = async (req, res) => {
  const parsed = parseQuizDetails(req.body);
  if (parsed.error) return res.status(400).json({ message: parsed.error });
  try {
    const db = getDB();
    const resolved = await resolveCourseForResourceWrite(db, req.user, req.body.courseId);
    if (resolved.error) return res.status(resolved.error.status).json({ message: resolved.error.message });
    const selected = await validateSelectedQuestions(db, parsed.quiz);
    if (selected.error) return res.status(selected.error.status).json({ message: selected.error.message });

    const now = new Date();
    const quiz = {
      ...parsed.quiz,
      createdBy: {
        _id: objectId(req.user._id),
        name: req.user.name || "",
        role: req.user.role,
      },
      createdAt: now,
      updatedAt: now,
    };
    const result = await db.collection(QUIZZES).insertOne(quiz);
    return res.status(201).json({
      message: "Quiz created successfully.",
      quiz: serializeQuiz({ ...quiz, _id: result.insertedId }, resolved.course, req.user),
    });
  } catch (error) {
    console.error("Create quiz error:", error);
    return res.status(500).json({ message: "Failed to create quiz." });
  }
};

const updateQuiz = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: "Invalid quiz ID." });
  const parsed = parseQuizDetails(req.body);
  if (parsed.error) return res.status(400).json({ message: parsed.error });
  try {
    const db = getDB();
    const existing = await loadQuiz(db, req.params.id);
    if (!existing) return res.status(404).json({ message: "Quiz not found." });
    const access = await getAuthorizedQuiz(db, existing, req.user, { manage: true });
    if (access.error) return res.status(access.error.status).json({ message: access.error.message });
    if (String(existing.courseId) !== String(parsed.quiz.courseId)) {
      return res.status(403).json({ message: "A quiz cannot be moved to another course." });
    }
    const selected = await validateSelectedQuestions(db, parsed.quiz);
    if (selected.error) return res.status(selected.error.status).json({ message: selected.error.message });

    const updatedAt = new Date();
    const result = await db.collection(QUIZZES).updateOne(
      { _id: existing._id, updatedAt: existing.updatedAt, attemptCounts: { $exists: false } },
      { $set: { ...parsed.quiz, updatedAt } },
    );
    if (!result.matchedCount) return res.status(409).json({ message: "A quiz with attempts cannot be edited, or it changed while you were editing." });
    return res.status(200).json({
      message: "Quiz updated successfully.",
      quiz: serializeQuiz({ ...existing, ...parsed.quiz, updatedAt }, access.course, req.user),
    });
  } catch (error) {
    console.error("Update quiz error:", error);
    return res.status(500).json({ message: "Failed to update quiz." });
  }
};

const setQuizStatus = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: "Invalid quiz ID." });
  if (!["Published", "Closed"].includes(req.body?.status)) {
    return res.status(400).json({ message: "Status must be Published or Closed." });
  }
  try {
    const db = getDB();
    const quiz = await loadQuiz(db, req.params.id);
    if (!quiz) return res.status(404).json({ message: "Quiz not found." });
    const access = await getAuthorizedQuiz(db, quiz, req.user, { manage: true });
    if (access.error) return res.status(access.error.status).json({ message: access.error.message });
    if (req.body.status === "Published") {
      const resolved = await resolveCourseForResourceWrite(db, req.user, String(quiz.courseId));
      if (resolved.error) return res.status(resolved.error.status).json({ message: resolved.error.message });
    }
    await db.collection(QUIZZES).updateOne(
      { _id: quiz._id },
      { $set: { status: req.body.status, updatedAt: new Date() } },
    );
    return res.status(200).json({ message: `Quiz ${req.body.status.toLowerCase()} successfully.` });
  } catch (error) {
    console.error("Set quiz status error:", error);
    return res.status(500).json({ message: "Failed to update quiz status." });
  }
};

const deleteQuiz = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: "Invalid quiz ID." });
  try {
    const db = getDB();
    const quiz = await loadQuiz(db, req.params.id);
    if (!quiz) return res.status(404).json({ message: "Quiz not found." });
    const access = await getAuthorizedQuiz(db, quiz, req.user, { manage: true });
    if (access.error) return res.status(access.error.status).json({ message: access.error.message });
    const result = await db.collection(QUIZZES).deleteOne({
      _id: quiz._id,
      attemptCounts: { $exists: false },
    });
    if (!result.deletedCount) return res.status(409).json({ message: "A quiz with attempts cannot be deleted. Close it instead." });
    return res.status(200).json({ message: "Quiz deleted successfully." });
  } catch (error) {
    console.error("Delete quiz error:", error);
    return res.status(500).json({ message: "Failed to delete quiz." });
  }
};

const gradeAttemptData = (attempt, submittedAt) => {
  let obtainedMarks = 0;
  let hasPendingManual = false;
  const questions = attempt.questions.map((question) => {
    if (question.questionType === "short_answer") {
      hasPendingManual = true;
      return { ...question, gradingStatus: "pending", awardedMarks: null };
    }
    const correct = String(question.answer ?? "").trim() === String(question.correctAnswer).trim();
    const awardedMarks = correct ? question.points : 0;
    obtainedMarks += awardedMarks;
    return { ...question, gradingStatus: "graded", awardedMarks };
  });
  return {
    questions,
    obtainedMarks,
    gradingStatus: hasPendingManual ? "pending" : "graded",
    submittedAt,
  };
};

const finalizeAttempt = async (db, attemptId, now = new Date()) => {
  const attempts = db.collection(ATTEMPTS);
  const attempt = await attempts.findOne({ _id: attemptId });
  if (!attempt || attempt.status === "submitted") return attempt;
  if (attempt.status === "in_progress") {
    if (attempt.deadlineAt > now) return attempt;
    await attempts.updateOne(
      { _id: attemptId, status: "in_progress", deadlineAt: { $lte: now } },
      { $set: { status: "submitting", submittedAt: attempt.deadlineAt } },
    );
  } else if (attempt.status !== "submitting") {
    return attempt;
  }
  const current = await attempts.findOne({ _id: attemptId });
  const submittedAt = current.submittedAt || now;
  const graded = gradeAttemptData(current, submittedAt);
  await attempts.updateOne(
    { _id: attemptId, status: "submitting" },
    { $set: { ...graded, status: "submitted", updatedAt: submittedAt } },
  );
  return attempts.findOne({ _id: attemptId });
};

const finalizeExpiredAttempts = async () => {
  const db = getDB();
  const now = new Date();
  const expired = await db.collection(ATTEMPTS).find({
    $or: [
      { status: "in_progress", deadlineAt: { $lte: now } },
      { status: "submitting" },
    ],
  }, { projection: { _id: 1 } }).toArray();
  for (const attempt of expired) {
    await finalizeAttempt(db, attempt._id, now);
  }
};

const startQuizExpiryWorker = (intervalMs = 15000) => {
  const run = () => {
    void finalizeExpiredAttempts().catch((error) => {
      console.error("Finalize expired quiz attempts error:", error);
    });
  };
  const timer = setInterval(run, intervalMs);
  timer.unref();
  run();
  return timer;
};

const startAttempt = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: "Invalid quiz ID." });
  try {
    const db = getDB();
    const quiz = await loadQuiz(db, req.params.id);
    if (!quiz || quiz.status !== "Published") return res.status(404).json({ message: "Quiz not found." });
    const access = await getAuthorizedQuiz(db, quiz, req.user);
    if (access.error) return res.status(access.error.status).json({ message: access.error.message });
    const now = new Date();
    if (now < quiz.startsAt || now >= quiz.endsAt) {
      return res.status(409).json({ message: "This quiz is not currently available." });
    }

    const studentId = objectId(req.user._id);
    const active = await db.collection(ATTEMPTS).findOne({
      quizId: quiz._id,
      studentId,
      status: { $in: ["in_progress", "submitting"] },
    });
    if (active) {
      const updated = active.status === "in_progress" ? await finalizeAttempt(db, active._id, now) : active;
      if (updated?.status === "in_progress" || updated?.status === "submitting") {
        return res.status(409).json({ message: "You already have an active attempt.", attempt: studentAttemptView(updated) });
      }
    }

    const selected = await quizQuestionRecords(db, quiz);
    if (selected.error) return res.status(409).json({ message: selected.error });
    const key = `attemptCounts.${String(studentId)}`;
    const reservation = await db.collection(QUIZZES).updateOne(
      {
        _id: quiz._id,
        updatedAt: quiz.updatedAt,
        status: "Published",
        startsAt: { $lte: now },
        endsAt: { $gt: now },
        $or: [{ [key]: { $exists: false } }, { [key]: { $lt: quiz.maximumAttempts } }],
      },
      { $inc: { [key]: 1 } },
    );
    if (!reservation.modifiedCount) {
      return res.status(409).json({ message: "Maximum attempts reached or the quiz is no longer available." });
    }
    const attemptNumber = (quiz.attemptCounts?.[String(studentId)] || 0) + 1;
    const deadlineAt = new Date(Math.min(
      now.getTime() + quiz.durationMinutes * 60 * 1000,
      quiz.endsAt.getTime(),
    ));
    const attempt = {
      quizId: quiz._id,
      courseId: quiz.courseId,
      studentId,
      student: { name: req.user.name || "", email: req.user.email || "" },
      attemptNumber,
      status: "in_progress",
      startedAt: now,
      deadlineAt,
      submittedAt: null,
      totalMarks: quiz.totalMarks,
      obtainedMarks: null,
      gradingStatus: "pending",
      gradingVersion: 0,
      questions: selected.records.map((question) => ({
        questionId: question._id,
        questionText: question.questionText,
        questionType: question.questionType,
        options: question.options || [],
        points: question.points,
        correctAnswer: question.correctAnswer,
        explanation: question.explanation || "",
        answer: "",
        awardedMarks: null,
        feedback: "",
        gradingStatus: "pending",
      })),
      createdAt: now,
      updatedAt: now,
    };
    try {
      const result = await db.collection(ATTEMPTS).insertOne(attempt);
      return res.status(201).json({
        message: "Quiz attempt started.",
        attempt: studentAttemptView({ ...attempt, _id: result.insertedId }),
      });
    } catch (error) {
      if (error.code === 11000) {
        await db.collection(QUIZZES).updateOne({ _id: quiz._id }, { $inc: { [key]: -1 } });
        return res.status(409).json({ message: "You already have an active attempt or reached the attempt limit." });
      }
      throw error;
    }
  } catch (error) {
    console.error("Start quiz attempt error:", error);
    return res.status(500).json({ message: "Failed to start quiz attempt." });
  }
};

const getAttempt = async (req, res) => {
  if (!validId(req.params.attemptId)) return res.status(400).json({ message: "Invalid attempt ID." });
  try {
    const db = getDB();
    let attempt = await db.collection(ATTEMPTS).findOne({ _id: objectId(req.params.attemptId) });
    if (!attempt) return res.status(404).json({ message: "Quiz attempt not found." });
    if (req.user.role === "student") {
      if (String(attempt.studentId) !== String(req.user._id)) return res.status(404).json({ message: "Quiz attempt not found." });
      if (attempt.status === "submitting" || (attempt.status === "in_progress" && attempt.deadlineAt <= new Date())) {
        attempt = await finalizeAttempt(db, attempt._id);
      }
      return res.status(200).json(studentAttemptView(attempt, attempt.status === "submitted"));
    }
    const quiz = await loadQuiz(db, String(attempt.quizId));
    const access = quiz && await getAuthorizedQuiz(db, quiz, req.user, { manage: true });
    if (!quiz || access.error) return res.status(access?.error?.status || 404).json({ message: access?.error?.message || "Quiz not found." });
    return res.status(200).json(managerAttemptView(attempt));
  } catch (error) {
    console.error("Get quiz attempt error:", error);
    return res.status(500).json({ message: "Failed to fetch quiz attempt." });
  }
};

const saveAnswer = async (req, res) => {
  if (!validId(req.params.attemptId) || !validId(req.body?.questionId)) {
    return res.status(400).json({ message: "Valid attempt and question IDs are required." });
  }
  const answer = req.body?.answer;
  if (typeof answer !== "string" || answer.length > 5000) {
    return res.status(400).json({ message: "Answer must be text no longer than 5000 characters." });
  }
  try {
    const db = getDB();
    const attemptId = objectId(req.params.attemptId);
    const attempt = await db.collection(ATTEMPTS).findOne({ _id: attemptId });
    if (!attempt || String(attempt.studentId) !== String(req.user._id)) {
      return res.status(404).json({ message: "Quiz attempt not found." });
    }
    if (attempt.status !== "in_progress") return res.status(409).json({ message: "This attempt is no longer accepting answers." });
    if (attempt.deadlineAt <= new Date()) {
      await finalizeAttempt(db, attemptId);
      return res.status(409).json({ message: "The quiz deadline has passed; the attempt was submitted." });
    }
    const question = attempt.questions.find((item) => String(item.questionId) === req.body.questionId);
    if (!question) return res.status(400).json({ message: "Question is not part of this attempt." });
    if (question.questionType !== "short_answer" && answer !== "" && !question.options.includes(answer)) {
      return res.status(400).json({ message: "Select one of the available answer options." });
    }
    const result = await db.collection(ATTEMPTS).updateOne(
      {
        _id: attemptId,
        studentId: objectId(req.user._id),
        status: "in_progress",
        deadlineAt: { $gt: new Date() },
      },
      {
        $set: {
          "questions.$[question].answer": answer,
          updatedAt: new Date(),
        },
      },
      { arrayFilters: [{ "question.questionId": objectId(req.body.questionId) }] },
    );
    if (!result.modifiedCount) return res.status(409).json({ message: "The attempt expired or was submitted before the answer could be saved." });
    return res.status(200).json({ message: "Answer saved." });
  } catch (error) {
    console.error("Save quiz answer error:", error);
    return res.status(500).json({ message: "Failed to save answer." });
  }
};

const submitAttempt = async (req, res) => {
  if (!validId(req.params.attemptId)) return res.status(400).json({ message: "Invalid attempt ID." });
  try {
    const db = getDB();
    const attempts = db.collection(ATTEMPTS);
    const id = objectId(req.params.attemptId);
    let attempt = await attempts.findOne({ _id: id });
    if (!attempt || String(attempt.studentId) !== String(req.user._id)) {
      return res.status(404).json({ message: "Quiz attempt not found." });
    }
    if (attempt.status === "in_progress" && attempt.deadlineAt <= new Date()) {
      attempt = await finalizeAttempt(db, id);
    } else if (attempt.status === "in_progress") {
      const submittedAt = new Date();
      const locked = await attempts.updateOne(
        {
          _id: id,
          studentId: objectId(req.user._id),
          status: "in_progress",
          deadlineAt: { $gt: submittedAt },
        },
        { $set: { status: "submitting", submittedAt, updatedAt: submittedAt } },
      );
      if (locked.modifiedCount) {
        attempt = await attempts.findOne({ _id: id });
        const grade = gradeAttemptData(attempt, submittedAt);
        await attempts.updateOne(
          { _id: id, status: "submitting" },
          { $set: { ...grade, status: "submitted", updatedAt: submittedAt } },
        );
      } else {
        attempt = await attempts.findOne({ _id: id });
        if (attempt?.status === "in_progress" && attempt.deadlineAt <= new Date()) {
          attempt = await finalizeAttempt(db, id);
        }
      }
      attempt = await attempts.findOne({ _id: id });
    }
    if (attempt.status === "submitting") attempt = await finalizeAttempt(db, id);
    if (attempt.status !== "submitted") return res.status(409).json({ message: "This attempt is already being submitted." });
    return res.status(200).json({
      message: "Quiz submitted successfully.",
      attempt: studentAttemptView(attempt, true),
    });
  } catch (error) {
    console.error("Submit quiz attempt error:", error);
    return res.status(500).json({ message: "Failed to submit quiz attempt." });
  }
};

const getMyAttempts = async (req, res) => {
  try {
    const db = getDB();
    const attempts = await db.collection(ATTEMPTS).find({ studentId: objectId(req.user._id) })
      .sort({ startedAt: -1 }).toArray();
    const results = [];
    for (let attempt of attempts) {
      if (attempt.status === "submitting" || (attempt.status === "in_progress" && attempt.deadlineAt <= new Date())) {
        attempt = await finalizeAttempt(db, attempt._id);
      }
      const quiz = await loadQuiz(db, String(attempt.quizId));
      results.push({
        ...studentAttemptView(attempt, attempt.status === "submitted"),
        quizTitle: quiz?.title || "Quiz",
      });
    }
    return res.status(200).json(results);
  } catch (error) {
    console.error("List student quiz attempts error:", error);
    return res.status(500).json({ message: "Failed to fetch quiz attempts." });
  }
};

const getQuizAttempts = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: "Invalid quiz ID." });
  try {
    const db = getDB();
    const quiz = await loadQuiz(db, req.params.id);
    if (!quiz) return res.status(404).json({ message: "Quiz not found." });
    const access = await getAuthorizedQuiz(db, quiz, req.user, { manage: true });
    if (access.error) return res.status(access.error.status).json({ message: access.error.message });
    const attempts = await db.collection(ATTEMPTS).find({ quizId: quiz._id })
      .sort({ submittedAt: -1, startedAt: -1 }).toArray();
    return res.status(200).json(attempts.map(managerAttemptView));
  } catch (error) {
    console.error("List quiz attempts error:", error);
    return res.status(500).json({ message: "Failed to fetch quiz submissions." });
  }
};

const gradeAttempt = async (req, res) => {
  if (!validId(req.params.attemptId)) return res.status(400).json({ message: "Invalid attempt ID." });
  if (!Array.isArray(req.body?.grades) || req.body.grades.length < 1 || req.body.grades.length > 100) {
    return res.status(400).json({ message: "Provide at least one short-answer grade." });
  }
  try {
    const db = getDB();
    const attempts = db.collection(ATTEMPTS);
    const attemptId = objectId(req.params.attemptId);
    const attempt = await attempts.findOne({ _id: attemptId });
    if (!attempt) return res.status(404).json({ message: "Quiz attempt not found." });
    const quiz = await loadQuiz(db, String(attempt.quizId));
    if (!quiz) return res.status(404).json({ message: "Quiz not found." });
    const access = await getAuthorizedQuiz(db, quiz, req.user, { manage: true });
    if (access.error) return res.status(access.error.status).json({ message: access.error.message });
    if (attempt.status !== "submitted") return res.status(409).json({ message: "Only submitted attempts can be graded." });

    const gradeById = new Map();
    for (const grade of req.body.grades) {
      if (!grade || !validId(grade.questionId) || gradeById.has(grade.questionId.toLowerCase())) {
        return res.status(400).json({ message: "Each grade must reference a unique valid questionId." });
      }
      if (!Number.isFinite(grade.marks) || typeof grade.marks !== "number") {
        return res.status(400).json({ message: "Marks must be a number." });
      }
      if (grade.feedback !== undefined && (typeof grade.feedback !== "string" || grade.feedback.length > 2000)) {
        return res.status(400).json({ message: "Feedback must be text no longer than 2000 characters." });
      }
      gradeById.set(grade.questionId.toLowerCase(), grade);
    }
    const questions = attempt.questions.map((question) => {
      const grade = gradeById.get(String(question.questionId).toLowerCase());
      if (!grade) return question;
      if (question.questionType !== "short_answer" || question.gradingStatus !== "pending") {
        throw new Error("GRADING_TARGET_INVALID");
      }
      if (grade.marks < 0 || grade.marks > question.points) throw new Error("GRADING_MARKS_INVALID");
      return {
        ...question,
        awardedMarks: grade.marks,
        feedback: (grade.feedback || "").trim(),
        gradingStatus: "graded",
      };
    });
    if (questions.some((question) => gradeById.has(String(question.questionId).toLowerCase()) && question.gradingStatus !== "graded")) {
      return res.status(400).json({ message: "Only pending short-answer questions can be graded." });
    }
    for (const questionId of gradeById.keys()) {
      if (!attempt.questions.some((question) => String(question.questionId).toLowerCase() === questionId)) {
        return res.status(400).json({ message: "A grade references a question outside this attempt." });
      }
    }
    const obtainedMarks = questions.reduce((sum, question) => sum + (question.awardedMarks || 0), 0);
    const gradingStatus = questions.some((question) => question.gradingStatus === "pending") ? "pending" : "graded";
    const result = await attempts.updateOne(
      { _id: attemptId, status: "submitted", gradingVersion: attempt.gradingVersion || 0 },
      { $set: { questions, obtainedMarks, gradingStatus, updatedAt: new Date() }, $inc: { gradingVersion: 1 } },
    );
    if (!result.modifiedCount) return res.status(409).json({ message: "This attempt was graded by another user. Reload the submission." });
    const updated = await attempts.findOne({ _id: attemptId });
    return res.status(200).json({ message: "Grades saved.", attempt: managerAttemptView(updated) });
  } catch (error) {
    if (error.message === "GRADING_TARGET_INVALID") {
      return res.status(400).json({ message: "Only pending short-answer questions can be graded." });
    }
    if (error.message === "GRADING_MARKS_INVALID") {
      return res.status(400).json({ message: "Marks must be between zero and the question's maximum." });
    }
    console.error("Grade quiz attempt error:", error);
    return res.status(500).json({ message: "Failed to grade quiz attempt." });
  }
};

module.exports = {
  canManageQuiz,
  createQuiz,
  deleteQuiz,
  gradeAttemptData,
  ensureQuizIndexes,
  getAttempt,
  getMyAttempts,
  getQuiz,
  getQuizAttempts,
  gradeAttempt,
  listQuizzes,
  parseQuizDetails,
  saveAnswer,
  serializeQuiz,
  startQuizExpiryWorker,
  setQuizStatus,
  startAttempt,
  studentAttemptView,
  submitAttempt,
  updateQuiz,
};
