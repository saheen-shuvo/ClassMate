const express = require("express");
const {
  createQuestion,
  deleteQuestion,
  getQuestionById,
  getQuestions,
  updateQuestion,
} = require("../controllers/questionController");
const { requireAuth, requireRoles } = require("../middleware/authMiddleware");

const router = express.Router();
const questionManagers = requireRoles("admin", "faculty", "cr");

router.get("/", requireAuth, getQuestions);
router.get("/:id", requireAuth, getQuestionById);
router.post("/", requireAuth, questionManagers, createQuestion);
router.put("/:id", requireAuth, questionManagers, updateQuestion);
router.delete("/:id", requireAuth, questionManagers, deleteQuestion);

module.exports = router;
