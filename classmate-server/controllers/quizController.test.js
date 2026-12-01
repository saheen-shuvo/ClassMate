const assert = require("node:assert/strict");
const test = require("node:test");
const { ObjectId } = require("mongodb");
const {
  canManageQuiz,
  gradeAttemptData,
  parseQuizDetails,
  studentAttemptView,
} = require("./quizController");

const validQuiz = () => ({
  title: "Networks assessment",
  description: "Core network concepts",
  courseId: new ObjectId().toHexString(),
  questions: [
    { questionId: new ObjectId().toHexString(), marks: 2 },
    { questionId: new ObjectId().toHexString(), marks: 3 },
  ],
  durationMinutes: 30,
  startsAt: "2030-01-01T10:00:00.000Z",
  endsAt: "2030-01-01T11:00:00.000Z",
  maximumAttempts: 2,
  status: "Draft",
});

test("validates quiz schedules, attempts, selected references, and derived marks", () => {
  const parsed = parseQuizDetails(validQuiz());
  const duplicateQuestionQuiz = validQuiz();
  duplicateQuestionQuiz.questions = [
    duplicateQuestionQuiz.questions[0],
    duplicateQuestionQuiz.questions[0],
  ];
  assert.equal(parsed.quiz.totalMarks, 5);
  assert.equal(parsed.quiz.questions.length, 2);
  assert.match(parseQuizDetails({ ...validQuiz(), totalMarks: 6 }).error, /calculated/);
  assert.match(parseQuizDetails({ ...validQuiz(), maximumAttempts: 21 }).error, /Maximum attempts/);
  assert.match(parseQuizDetails({ ...validQuiz(), endsAt: "2030-01-01T09:00:00.000Z" }).error, /end must follow/);
  assert.match(parseQuizDetails(duplicateQuestionQuiz).error, /more than once/);
});

test("quiz managers are constrained by course assignment and CR quiz ownership", () => {
  const crId = new ObjectId().toHexString();
  const otherCrId = new ObjectId().toHexString();
  const facultyId = new ObjectId().toHexString();
  const course = {
    status: "active",
    facultyId: new ObjectId(facultyId),
    crId: new ObjectId(crId),
  };
  const quiz = { createdBy: { _id: new ObjectId(crId), role: "cr" } };

  assert.equal(canManageQuiz(quiz, course, { _id: crId, role: "cr" }), true);
  assert.equal(canManageQuiz(quiz, course, { _id: otherCrId, role: "cr" }), false);
  assert.equal(canManageQuiz(quiz, course, { _id: facultyId, role: "faculty" }), true);
  assert.equal(canManageQuiz(quiz, course, { _id: otherCrId, role: "admin" }), true);
  assert.equal(canManageQuiz(quiz, course, { _id: otherCrId, role: "student" }), false);
});

test("student attempt views omit answer keys until submitted results are released", () => {
  const attempt = {
    _id: new ObjectId(),
    quizId: new ObjectId(),
    attemptNumber: 1,
    status: "in_progress",
    totalMarks: 5,
    questions: [{
      questionId: new ObjectId(),
      questionText: "One plus one?",
      questionType: "mcq",
      options: ["1", "2"],
      points: 2,
      answer: "2",
      correctAnswer: "2",
      explanation: "Basic arithmetic.",
      awardedMarks: 2,
      feedback: "Correct.",
      gradingStatus: "graded",
    }],
  };

  const active = studentAttemptView(attempt);
  assert.equal(Object.hasOwn(active.questions[0], "correctAnswer"), false);
  assert.equal(Object.hasOwn(active.questions[0], "explanation"), false);
  assert.equal(Object.hasOwn(active.questions[0], "awardedMarks"), false);

  const submitted = studentAttemptView({ ...attempt, status: "submitted" }, true);
  assert.equal(submitted.questions[0].correctAnswer, "2");
  assert.equal(submitted.questions[0].awardedMarks, 2);
});

test("submission automatically grades objective questions and leaves short answers pending", () => {
  const submittedAt = new Date();
  const graded = gradeAttemptData({
    questions: [
      { questionType: "mcq", answer: "A", correctAnswer: "A", points: 2 },
      { questionType: "true_false", answer: "False", correctAnswer: "True", points: 1 },
      { questionType: "short_answer", answer: "because", correctAnswer: "expected", points: 2 },
    ],
  }, submittedAt);

  assert.equal(graded.obtainedMarks, 2);
  assert.equal(graded.gradingStatus, "pending");
  assert.deepEqual(graded.questions.map((question) => question.gradingStatus), ["graded", "graded", "pending"]);
  assert.equal(graded.submittedAt, submittedAt);
});
