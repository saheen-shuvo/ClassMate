require("dotenv").config();

const { initializeDatabase } = require("../config/initializeDatabase");
const { getClient } = require("../config/db");
const { startBackgroundJobs } = require("../config/backgroundJobs");

const run = async () => {
  await initializeDatabase();

  const timer = startBackgroundJobs();
  timer.ref();

  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    clearInterval(timer);

    try {
      await getClient().close();
    } catch (error) {
      console.error("Background worker shutdown failed:", error.message);
      process.exitCode = 1;
    }
  };

  process.once("SIGINT", () => void shutdown());
  process.once("SIGTERM", () => void shutdown());
};

run().catch((error) => {
  console.error("Background jobs failed to start:", error.message);
  process.exitCode = 1;
});
