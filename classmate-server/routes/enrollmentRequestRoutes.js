const express = require("express");
const {
  createEnrollmentRequest,
  getAvailableCourses,
  getEnrollmentRequest,
  getEnrollmentRequests,
  reviewEnrollmentRequest,
} = require("../controllers/enrollmentRequestController");
const { requireAuth, requireRoles } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(requireAuth);
router.get("/available-courses", requireRoles("student"), getAvailableCourses);
router.get("/", requireRoles("student", "admin"), getEnrollmentRequests);
router.post("/", requireRoles("student"), createEnrollmentRequest);
router.patch("/:id/review", requireRoles("admin"), reviewEnrollmentRequest);
router.get("/:id", requireRoles("student", "admin"), getEnrollmentRequest);

module.exports = router;
