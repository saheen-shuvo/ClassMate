const { startQuizPaperCreditWorker } = require("../controllers/quizPaperController");
const { getDB } = require("./db");
const { backfillAIKnowledge } = require("../utils/aiKnowledge");

const startBackgroundJobs = () => {
  const workerTimer = startQuizPaperCreditWorker();

  void backfillAIKnowledge(getDB())
    .then(({ indexed, failed }) => {
      if (indexed || failed) {
        console.log("AI document indexing completed:", { indexed, failed });
      }
    })
    .catch((error) => {
      console.error("AI document indexing failed:", error.message);
    });

  return workerTimer;
};

module.exports = { startBackgroundJobs };
