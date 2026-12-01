const express = require("express");
const {
  createAssessment,
  getAssessmentMarks,
  getAssessments,
  getCourseStudents,
  getGradebookCourses,
  publishAssessment,
  reopenAssessment,
  saveAssessmentMarks,
  updateAssessment,
} = require("../controllers/gradebookController");
const { requireAuth, requireRoles } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(requireAuth);

router.get("/courses", requireRoles("admin", "faculty", "cr", "student"), getGradebookCourses);
router.get("/assessments", requireRoles("admin", "faculty", "cr", "student"), getAssessments);
router.get(
  "/courses/:courseId/students",
  requireRoles("admin", "faculty"),
  getCourseStudents,
);
router.post("/assessments", requireRoles("admin", "faculty"), createAssessment);
router.put("/assessments/:id", requireRoles("admin", "faculty"), updateAssessment);
router.get("/assessments/:id/marks", getAssessmentMarks);
router.put(
  "/assessments/:id/marks",
  requireRoles("admin", "faculty"),
  saveAssessmentMarks,
);
router.post(
  "/assessments/:id/publish",
  requireRoles("admin", "faculty"),
  publishAssessment,
);
router.post(
  "/assessments/:id/reopen",
  requireRoles("admin", "faculty"),
  reopenAssessment,
);

module.exports = router;
