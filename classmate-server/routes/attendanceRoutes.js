const express = require("express");

const {
  getScheduleAttendance,
  saveScheduleAttendance,
} = require("../controllers/attendanceController");

const {
  requireAuth,
  requireRoles,
} = require("../middleware/authMiddleware");

const router = express.Router();

router.use(requireAuth, requireRoles("faculty"));

router.get("/schedule/:scheduleId", getScheduleAttendance);
router.put("/schedule/:scheduleId", saveScheduleAttendance);

module.exports = router;
