const express = require("express");
const {
  createQuizPaper,
  deleteQuizPaper,
  downloadQuizPaper,
  getLeaderboard,
  getQuizPapers,
  moderateQuizPaper,
  serveQuizPaperPreview,
} = require("../controllers/quizPaperController");
const { requireAuth, requireRoles } = require("../middleware/authMiddleware");
const { handleQuizPaperUpload } = require("../middleware/quizPaperUpload");

const router = express.Router();
const allRoles = requireRoles("admin", "faculty", "cr", "student");
const adminsOnly = requireRoles("admin");

router.use(requireAuth, allRoles);
router.get("/leaderboard", getLeaderboard);
router.get("/", getQuizPapers);
router.post("/", handleQuizPaperUpload, createQuizPaper);
router.patch("/:id/moderation", adminsOnly, moderateQuizPaper);
router.get("/:id/file", serveQuizPaperPreview);
router.get("/:id/download", downloadQuizPaper);
router.delete("/:id", deleteQuizPaper);

module.exports = router;
