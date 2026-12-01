const express = require("express");

const {
  getScheduleAttendance,
  saveScheduleAttendance,
} = require("../controllers/attendanceController");
const {
  getAttendanceCourses,
  getAttendanceSessions,
  getCourseAttendanceRoster,
  saveCourseAttendance,
} = require("../controllers/courseAttendanceController");
const { requireAuth, requireRoles } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(requireAuth);

router.get(
  "/courses",
  requireRoles("admin", "faculty", "cr", "student"),
  getAttendanceCourses,
);
router.get(
  "/sessions",
  requireRoles("admin", "faculty", "cr", "student"),
  getAttendanceSessions,
);
router.get(
  "/courses/:courseId/roster",
  requireRoles("admin", "faculty"),
  getCourseAttendanceRoster,
);
router.put(
  "/courses/:courseId/sessions/:date",
  requireRoles("admin", "faculty"),
  saveCourseAttendance,
);

router.get(
  "/schedule/:scheduleId",
  requireRoles("faculty"),
  getScheduleAttendance,
);
router.put(
  "/schedule/:scheduleId",
  requireRoles("faculty"),
  saveScheduleAttendance,
);

module.exports = router;
