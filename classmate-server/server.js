require("dotenv").config();

const app = require("./index");
const { initializeDatabase } = require("./config/initializeDatabase");
const { startBackgroundJobs } = require("./config/backgroundJobs");

const startServer = async () => {
  await initializeDatabase();
  startBackgroundJobs();

  const port = process.env.PORT || 5001;
  app.listen(port, () => {
    console.log(`Server running on port ${port}`);
  });
};

startServer().catch((error) => {
  console.error("Server startup failed:", error.message);
  process.exitCode = 1;
});
