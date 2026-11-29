const express = require("express");
const { getNotifications, markNotificationRead } = require("../controllers/notificationController");
const { requireAuth } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(requireAuth);
router.get("/", getNotifications);
router.patch("/:id/read", markNotificationRead);

module.exports = router;
