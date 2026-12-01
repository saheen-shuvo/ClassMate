const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");
const {
  canManageLinkedCourse,
  canReadLinkedCourse,
  courseIdsForUser,
  getLinkedCourse,
  resolveCourseForResourceWrite,
} = require("../utils/courseAccess");

const COLLECTION = "questions";
const QUESTION_TYPES = ["mcq", "true_false", "short_answer"];
const DIFFICULTIES = ["easy", "medium", "hard"];
const OBJECT_ID_PATTERN = /^[0-9a-f]{24}$/i;

const ensureQuestionIndexes = async () => {
  const questions = getDB().collection(COLLECTION);
  await Promise.all([
    questions.createIndex({ courseId: 1, createdAt: -1 }),
    questions.createIndex({ courseId: 1, questionType: 1, difficulty: 1, topic: 1 }),
    questions.createIndex({ "createdBy._id": 1, courseId: 1 }),
  ]);
};

const validId = (value) =>
  typeof value === "string" && OBJECT_ID_PATTERN.test(value);

const validateQuestion = (body = {}) => {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Question details must be an object." };
  }

  const questionText = typeof body.questionText === "string" ? body.questionText.trim() : "";
  const topic = typeof body.topic === "string" ? body.topic.trim() : "";
  const explanation = body.explanation === undefined
    ? ""
    : typeof body.explanation === "string"
      ? body.explanation.trim()
      : null;
  const { questionType, difficulty } = body;

  if (!questionText || questionText.length > 3000) {
    return { error: "Question text is required and must be 3000 characters or fewer." };
  }
  if (!QUESTION_TYPES.includes(questionType)) {
    return { error: "Select a valid question type." };
  }
  if (!DIFFICULTIES.includes(difficulty)) {
    return { error: "Select a valid difficulty." };
  }
  if (!topic || topic.length > 120) {
    return { error: "Topic is required and must be 120 characters or fewer." };
  }
  if (explanation === null || explanation.length > 2000) {
    return { error: "Explanation must be text no longer than 2000 characters." };
  }

  let options = [];
  let correctAnswer;
  if (questionType === "mcq") {
    if (!Array.isArray(body.options) || body.options.length < 2 || body.options.length > 6) {
      return { error: "Multiple choice questions need between 2 and 6 options." };
    }
    if (body.options.some((option) => typeof option !== "string" || !option.trim() || option.trim().length > 500)) {
      return { error: "Each multiple choice option must contain 1 to 500 characters." };
    }
    options = body.options.map((option) => option.trim());
    const normalizedOptions = options.map((option) => option.toLocaleLowerCase());
    if (new Set(normalizedOptions).size !== options.length) {
      return { error: "Multiple choice options must be unique." };
    }
    if (typeof body.correctAnswer !== "string") {
      return { error: "Choose a correct answer from the options." };
    }
    correctAnswer = body.correctAnswer.trim();
    if (!options.includes(correctAnswer)) {
      return { error: "Correct answer must match one of the multiple choice options." };
    }
  } else if (questionType === "true_false") {
    if (body.options !== undefined && (!Array.isArray(body.options) || body.options.length > 0)) {
      return { error: "True/False questions do not accept custom options." };
    }
    if (!["True", "False"].includes(body.correctAnswer)) {
      return { error: "True/False questions need a True or False answer." };
    }
    correctAnswer = body.correctAnswer;
  } else {
    if (body.options !== undefined && (!Array.isArray(body.options) || body.options.length > 0)) {
      return { error: "Short answer questions do not accept options." };
    }
    if (typeof body.correctAnswer !== "string" || !body.correctAnswer.trim() || body.correctAnswer.trim().length > 1000) {
      return { error: "A short answer is required and must be 1000 characters or fewer." };
    }
    correctAnswer = body.correctAnswer.trim();
  }

  return {
    question: {
      questionText,
      questionType,
      options,
      correctAnswer,
      explanation,
      difficulty,
      topic,
    },
  };
};

const canManageQuestion = (question, course, user) => {
  if (user.role === "admin") return true;
  if (!canManageLinkedCourse(course, user)) return false;
  if (user.role === "faculty") return true;
  return user.role === "cr" &&
    String(question.createdBy?._id) === String(user._id) &&
    question.createdBy?.role === "cr";
};

const serializeQuestion = (question, course, user) => {
  const result = {
    id: String(question._id),
    questionText: question.questionText,
    questionType: question.questionType,
    options: Array.isArray(question.options) ? question.options : [],
    difficulty: question.difficulty,
    topic: question.topic,
    courseId: String(question.courseId),
    courseCode: course?.courseCode || "",
    courseTitle: course?.title || "",
    createdBy: question.createdBy
      ? {
          id: String(question.createdBy._id),
          name: question.createdBy.name || "",
          role: question.createdBy.role || "",
          ...(user.role === "admin" ? { email: question.createdBy.email || "" } : {}),
        }
      : null,
    createdAt: question.createdAt,
    updatedAt: question.updatedAt,
    canManage: canManageQuestion(question, course, user),
  };

  if (["admin", "faculty", "cr"].includes(user.role)) {
    result.correctAnswer = question.correctAnswer;
    result.explanation = question.explanation || "";
  }
  return result;
};

const serializeQuestions = async (db, questions, user) => {
  const courseIds = [...new Set(questions.map((question) => String(question.courseId)))]
    .map((id) => new ObjectId(id));
  const courses = courseIds.length
    ? await db.collection("courses").find({ _id: { $in: courseIds } }).toArray()
    : [];
  const courseMap = new Map(courses.map((course) => [String(course._id), course]));
  return questions.map((question) =>
    serializeQuestion(question, courseMap.get(String(question.courseId)), user),
  );
};

const escapedRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const getQuestions = async (req, res) => {
  try {
    const db = getDB();
    const filter = {};
    let allowedCourseIds = null;
    if (req.user.role !== "admin") {
      allowedCourseIds = await courseIdsForUser(db, req.user);
      filter.courseId = { $in: allowedCourseIds };
    }

    if (req.query.courseId !== undefined) {
      if (!validId(req.query.courseId)) {
        return res.status(400).json({ message: "Invalid course ID." });
      }
      const requestedId = new ObjectId(req.query.courseId);
      if (
        allowedCourseIds &&
        !allowedCourseIds.some((courseId) => String(courseId) === String(requestedId))
      ) {
        return res.status(403).json({ message: "You are not a member of this course." });
      }
      filter.courseId = requestedId;
    }

    if (req.query.questionType !== undefined) {
      if (!QUESTION_TYPES.includes(req.query.questionType)) {
        return res.status(400).json({ message: "Invalid question type filter." });
      }
      filter.questionType = req.query.questionType;
    }
    if (req.query.difficulty !== undefined) {
      if (!DIFFICULTIES.includes(req.query.difficulty)) {
        return res.status(400).json({ message: "Invalid difficulty filter." });
      }
      filter.difficulty = req.query.difficulty;
    }
    if (req.query.topic !== undefined) {
      if (typeof req.query.topic !== "string" || req.query.topic.trim().length > 120) {
        return res.status(400).json({ message: "Invalid topic filter." });
      }
      filter.topic = new RegExp(escapedRegex(req.query.topic.trim()), "i");
    }
    if (req.query.search !== undefined) {
      if (typeof req.query.search !== "string" || req.query.search.trim().length > 120) {
        return res.status(400).json({ message: "Search must be 120 characters or fewer." });
      }
      const search = new RegExp(escapedRegex(req.query.search.trim()), "i");
      filter.$or = [{ questionText: search }, { topic: search }];
    }

    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 25);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      return res.status(400).json({ message: "Page must be positive and limit must be between 1 and 100." });
    }

    const [questions, total] = await Promise.all([
      db.collection(COLLECTION).find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray(),
      db.collection(COLLECTION).countDocuments(filter),
    ]);

    res.status(200).json({
      questions: await serializeQuestions(db, questions, req.user),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("Get questions error:", error);
    res.status(500).json({ message: "Failed to fetch questions." });
  }
};

const getQuestionById = async (req, res) => {
  if (!validId(req.params.id)) {
    return res.status(400).json({ message: "Invalid question ID." });
  }

  try {
    const db = getDB();
    const question = await db.collection(COLLECTION).findOne({
      _id: new ObjectId(req.params.id),
    });
    if (!question) return res.status(404).json({ message: "Question not found." });

    const course = await getLinkedCourse(db, question.courseId);
    if (!canReadLinkedCourse(course, req.user)) {
      return res.status(403).json({ message: "You are not a member of this course." });
    }

    return res.status(200).json(serializeQuestion(question, course, req.user));
  } catch (error) {
    console.error("Get question error:", error);
    return res.status(500).json({ message: "Failed to fetch question." });
  }
};

const createQuestion = async (req, res) => {
  const details = validateQuestion(req.body);
  if (details.error) return res.status(400).json({ message: details.error });
  if (!validId(req.body.courseId)) {
    return res.status(400).json({ message: "A valid courseId is required." });
  }

  try {
    const db = getDB();
    const resolved = await resolveCourseForResourceWrite(db, req.user, req.body.courseId);
    if (resolved.error) {
      return res.status(resolved.error.status).json({ message: resolved.error.message });
    }

    const now = new Date();
    const question = {
      ...details.question,
      courseId: resolved.course._id,
      createdBy: {
        _id: new ObjectId(req.user._id),
        name: req.user.name,
        email: req.user.email,
        role: req.user.role,
      },
      createdAt: now,
      updatedAt: now,
    };
    const result = await db.collection(COLLECTION).insertOne(question);
    return res.status(201).json({
      message: "Question created successfully.",
      question: serializeQuestion(
        { ...question, _id: result.insertedId },
        resolved.course,
        req.user,
      ),
    });
  } catch (error) {
    console.error("Create question error:", error);
    return res.status(500).json({ message: "Failed to create question." });
  }
};

const getAuthorizedQuestion = async (db, id, user) => {
  const question = await db.collection(COLLECTION).findOne({ _id: new ObjectId(id) });
  if (!question) return { error: { status: 404, message: "Question not found." } };

  const course = await getLinkedCourse(db, question.courseId);
  if (!canManageQuestion(question, course, user)) {
    return { error: { status: 403, message: "You are not authorized to manage this question." } };
  }
  return { question, course };
};

const updateQuestion = async (req, res) => {
  if (!validId(req.params.id)) {
    return res.status(400).json({ message: "Invalid question ID." });
  }
  const details = validateQuestion(req.body);
  if (details.error) return res.status(400).json({ message: details.error });

  try {
    const db = getDB();
    const authorized = await getAuthorizedQuestion(db, req.params.id, req.user);
    if (authorized.error) {
      return res.status(authorized.error.status).json({ message: authorized.error.message });
    }
    if (req.body.courseId !== undefined && (
      !validId(req.body.courseId) ||
      String(req.body.courseId) !== String(authorized.question.courseId)
    )) {
      return res.status(403).json({ message: "A question cannot be moved to another course." });
    }

    const now = new Date();
    await db.collection(COLLECTION).updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: { ...details.question, updatedAt: now } },
    );
    const updated = { ...authorized.question, ...details.question, updatedAt: now };
    return res.status(200).json({
      message: "Question updated successfully.",
      question: serializeQuestion(updated, authorized.course, req.user),
    });
  } catch (error) {
    console.error("Update question error:", error);
    return res.status(500).json({ message: "Failed to update question." });
  }
};

const deleteQuestion = async (req, res) => {
  if (!validId(req.params.id)) {
    return res.status(400).json({ message: "Invalid question ID." });
  }

  try {
    const db = getDB();
    const authorized = await getAuthorizedQuestion(db, req.params.id, req.user);
    if (authorized.error) {
      return res.status(authorized.error.status).json({ message: authorized.error.message });
    }
    const result = await db.collection(COLLECTION).deleteOne({
      _id: new ObjectId(req.params.id),
    });
    if (!result.deletedCount) {
      return res.status(404).json({ message: "Question not found." });
    }
    return res.status(200).json({ message: "Question deleted successfully." });
  } catch (error) {
    console.error("Delete question error:", error);
    return res.status(500).json({ message: "Failed to delete question." });
  }
};

module.exports = {
  canManageQuestion,
  createQuestion,
  deleteQuestion,
  ensureQuestionIndexes,
  getQuestionById,
  getQuestions,
  serializeQuestion,
  updateQuestion,
  validateQuestion,
};
