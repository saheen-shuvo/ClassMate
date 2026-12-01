const express = require("express");
const {
  createQuiz,
  deleteQuiz,
  getAttempt,
  getMyAttempts,
  getQuiz,
  getQuizAttempts,
  gradeAttempt,
  listQuizzes,
  saveAnswer,
  setQuizStatus,
  startAttempt,
  submitAttempt,
  updateQuiz,
} = require("../controllers/quizController");
const { requireAuth, requireRoles } = require("../middleware/authMiddleware");

const router = express.Router();
const quizManagers = requireRoles("admin", "faculty", "cr");
const studentsOnly = requireRoles("student");

router.use(requireAuth);
router.get("/", listQuizzes);
router.get("/attempts/mine", studentsOnly, getMyAttempts);
router.get("/attempts/:attemptId", getAttempt);
router.put("/attempts/:attemptId/answers", studentsOnly, saveAnswer);
router.post("/attempts/:attemptId/submit", studentsOnly, submitAttempt);
router.post("/attempts/:attemptId/grade", quizManagers, gradeAttempt);
router.get("/:id/attempts", quizManagers, getQuizAttempts);
router.post("/:id/attempts", studentsOnly, startAttempt);
router.patch("/:id/status", quizManagers, setQuizStatus);
router.get("/:id", getQuiz);
router.post("/", quizManagers, createQuiz);
router.put("/:id", quizManagers, updateQuiz);
router.delete("/:id", quizManagers, deleteQuiz);

module.exports = router;
