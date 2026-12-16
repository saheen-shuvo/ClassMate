const { connectDB, getDB } = require("./db");
const { ensureCourseIndexes } = require("../controllers/courseController");
const { ensureEnrollmentIndexes } = require("../controllers/enrollmentRequestController");
const { ensureClassScheduleIndexes } = require("../controllers/classScheduleController");
const { ensureAttendanceIndexes } = require("../controllers/attendanceController");
const { ensureCourseAttendanceIndexes } = require("../controllers/courseAttendanceController");
const { ensureGradebookIndexes } = require("../controllers/gradebookController");
const { ensureQuestionIndexes } = require("../controllers/questionController");
const { ensureQuizPaperIndexes } = require("../controllers/quizPaperController");
const { ensureNotificationIndexes } = require("../utils/notifications");
const { ensureAIKnowledgeIndexes } = require("../utils/aiKnowledge");
const { ensureAIConversationIndexes } = require("../controllers/aiController");

let initializationPromise;

const initializeDatabase = () => {
  if (!initializationPromise) {
    initializationPromise = (async () => {
      await connectDB();
      await getDB().collection("users").createIndex({ email: 1 }, { unique: true });
      await ensureCourseIndexes();
      await ensureClassScheduleIndexes();
      await ensureEnrollmentIndexes();
      await ensureNotificationIndexes();
      await ensureAttendanceIndexes();
      await ensureCourseAttendanceIndexes();
      await ensureGradebookIndexes();
      await ensureQuestionIndexes();
      await ensureQuizPaperIndexes();
      await ensureAIKnowledgeIndexes();
      await ensureAIConversationIndexes();
    })().catch((error) => {
      initializationPromise = undefined;
      throw error;
    });
  }

  return initializationPromise;
};

module.exports = { initializeDatabase };
