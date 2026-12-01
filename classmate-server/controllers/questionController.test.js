const assert = require("node:assert/strict");
const test = require("node:test");
const { ObjectId } = require("mongodb");
const {
  canManageQuestion,
  createQuestion,
  deleteQuestion,
  getQuestionById,
  serializeQuestion,
  updateQuestion,
  validateQuestion,
} = require("./questionController");
const {
  canReadLinkedCourse,
  resolveCourseForResourceWrite,
} = require("../utils/courseAccess");

const validQuestion = {
  questionText: "Which layer routes packets?",
  questionType: "mcq",
  options: ["Network", "Transport"],
  correctAnswer: "Network",
  explanation: "Routers operate at the network layer.",
  difficulty: "medium",
  topic: "Networking",
};

test("validates MCQ options and correct answer", () => {
  assert.equal(validateQuestion(validQuestion).question.correctAnswer, "Network");
  assert.match(validateQuestion({
    ...validQuestion,
    options: ["Network", " network "],
  }).error, /unique/);
  assert.match(validateQuestion({
    ...validQuestion,
    correctAnswer: "Application",
  }).error, /match one/);
});

test("validates true/false and short-answer payload shapes", () => {
  assert.equal(validateQuestion({
    ...validQuestion,
    questionType: "true_false",
    options: [],
    correctAnswer: "False",
  }).question.correctAnswer, "False");
  assert.match(validateQuestion({
    ...validQuestion,
    questionType: "short_answer",
    options: [],
    correctAnswer: "   ",
  }).error, /short answer/);
});

test("rejects malformed question fields and limits", () => {
  assert.match(validateQuestion({
    ...validQuestion,
    difficulty: "expert",
  }).error, /difficulty/);
  assert.match(validateQuestion({
    ...validQuestion,
    topic: "",
  }).error, /Topic/);
});

test("student serialization omits answer-key fields", () => {
  const course = { _id: new ObjectId(), courseCode: "CSE 101", title: "Networks" };
  const question = {
    ...validQuestion,
    _id: new ObjectId(),
    courseId: course._id,
    createdBy: { _id: new ObjectId(), name: "Author", email: "author@example.test", role: "faculty" },
    answerKey: "must not leak",
    internalAnswerNotes: "must not leak",
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const student = serializeQuestion(question, course, { _id: new ObjectId().toHexString(), role: "student" });

  assert.equal(Object.hasOwn(student, "correctAnswer"), false);
  assert.equal(Object.hasOwn(student, "explanation"), false);
  assert.equal(Object.hasOwn(student, "answerKey"), false);
  assert.equal(Object.hasOwn(student, "internalAnswerNotes"), false);
  assert.equal(student.options.length, 2);

  const admin = serializeQuestion(question, course, { _id: new ObjectId().toHexString(), role: "admin" });
  assert.equal(admin.correctAnswer, "Network");
  assert.equal(admin.createdBy.email, "author@example.test");
});

test("CR question ownership is limited to the creator; faculty and admins follow course rules", () => {
  const crId = new ObjectId().toHexString();
  const facultyId = new ObjectId().toHexString();
  const question = {
    createdBy: { _id: new ObjectId(crId), role: "cr" },
  };
  const course = { facultyId: new ObjectId(facultyId), crId: new ObjectId(crId), status: "active" };

  assert.equal(canManageQuestion(question, course, { _id: crId, role: "cr" }), true);
  assert.equal(canManageQuestion(question, course, { _id: new ObjectId().toHexString(), role: "cr" }), false);
  assert.equal(canManageQuestion(question, course, { _id: facultyId, role: "faculty" }), true);
  assert.equal(canManageQuestion(question, course, { _id: new ObjectId().toHexString(), role: "admin" }), true);
});

test("course membership prevents faculty from writing to another faculty's course", async () => {
  const courseId = new ObjectId();
  const assignedFacultyId = new ObjectId();
  const course = {
    _id: courseId,
    status: "active",
    facultyId: assignedFacultyId,
  };
  const db = {
    collection(name) {
      assert.equal(name, "courses");
      return { findOne: async () => course };
    },
  };
  const result = await resolveCourseForResourceWrite(db, {
    _id: new ObjectId().toHexString(),
    role: "faculty",
  }, String(courseId));

  assert.equal(result.error.status, 403);
  assert.equal(canReadLinkedCourse(course, {
    _id: new ObjectId().toHexString(),
    role: "faculty",
  }), false);
});

test("question handlers reject malformed IDs and course IDs", async () => {
  const responseFor = () => ({
    statusCode: 0,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  });
  const user = { _id: new ObjectId().toHexString(), role: "admin" };

  for (const handler of [getQuestionById, updateQuestion, deleteQuestion]) {
    const response = responseFor();
    await handler({ params: { id: "invalid" }, body: validQuestion, user }, response);
    assert.equal(response.statusCode, 400);
  }

  const response = responseFor();
  await createQuestion({
    body: { ...validQuestion, courseId: "invalid" },
    user,
  }, response);
  assert.equal(response.statusCode, 400);
});
