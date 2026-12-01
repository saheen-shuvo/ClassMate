const assert = require("node:assert/strict");
const test = require("node:test");
const express = require("express");
const quizPaperRoutes = require("./quizPaperRoutes");
const { requireRoles } = require("../middleware/authMiddleware");

test("quiz paper APIs require an authenticated session for library and file routes", async (context) => {
  const app = express();
  app.use("/api/quiz-papers", express.json(), quizPaperRoutes);
  const server = app.listen(0);
  context.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once("listening", resolve));
  const endpoint = `http://127.0.0.1:${server.address().port}/api/quiz-papers`;
  const responses = await Promise.all([
    fetch(endpoint),
    fetch(`${endpoint}/leaderboard`),
    fetch(`${endpoint}/507f1f77bcf86cd799439011/file`),
    fetch(`${endpoint}/507f1f77bcf86cd799439011/download`),
    fetch(endpoint, { method: "POST" }),
    fetch(`${endpoint}/507f1f77bcf86cd799439011/moderation`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "approved" }),
    }),
  ]);
  for (const response of responses) {
    assert.equal(response.status, 401);
    await response.arrayBuffer();
  }
});

test("only admins pass the moderation role gate", () => {
  let status;
  let nextCalled = false;
  const response = {
    status(value) {
      status = value;
      return this;
    },
    json() {},
  };
  requireRoles("admin")(
    { user: { role: "student" } },
    response,
    () => { nextCalled = true; },
  );
  assert.equal(status, 403);
  assert.equal(nextCalled, false);
});
