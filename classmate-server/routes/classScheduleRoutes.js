
const express = require("express");
const {
  createClassSchedule,
  deleteClassSchedule,
  getClassSchedules,
  updateClassSchedule,
} = require("../controllers/classScheduleController");

const { requireAuth, requireRoles } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(requireAuth, requireRoles("faculty", "admin"));

router.get("/", getClassSchedules);
router.post("/", createClassSchedule);
router.put("/:id", updateClassSchedule);
router.delete("/:id", deleteClassSchedule);

module.exports = router;
