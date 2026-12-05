const express = require("express");
const {
  createConversation,
  deleteConversation,
  getConversation,
  limitAIRequests,
  listConversations,
  sendMessage,
} = require("../controllers/aiController");
const { requireAuth, requireRoles } = require("../middleware/authMiddleware");

const router = express.Router();
router.use(requireAuth, requireRoles("admin", "faculty", "cr", "student"));

router.get("/conversations", listConversations);
router.post("/conversations", createConversation);
router.get("/conversations/:id", getConversation);
router.delete("/conversations/:id", deleteConversation);
router.post("/chat", limitAIRequests, sendMessage);

module.exports = router;
