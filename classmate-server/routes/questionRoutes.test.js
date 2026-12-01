const assert = require("node:assert/strict");
const test = require("node:test");
const express = require("express");
const questionRoutes = require("./questionRoutes");
const { requireRoles } = require("../middleware/authMiddleware");

test("question endpoints reject requests without an authenticated session", async (context) => {
  const app = express();
  app.use("/api/questions", express.json(), questionRoutes);
  const server = app.listen(0);
  context.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();
  const endpoint = `http://127.0.0.1:${port}/api/questions`;

  const requests = [
    fetch(endpoint),
    fetch(`${endpoint}/507f1f77bcf86cd799439011`),
    fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }),
    fetch(`${endpoint}/507f1f77bcf86cd799439011`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }),
    fetch(`${endpoint}/507f1f77bcf86cd799439011`, { method: "DELETE" }),
  ];

  for (const response of await Promise.all(requests)) {
    assert.equal(response.status, 401);
    await response.arrayBuffer();
  }
});

test("student role is denied the question manager role gate", () => {
  let status;
  let nextCalled = false;
  const response = {
    status(value) {
      status = value;
      return this;
    },
    json() {},
  };

  requireRoles("admin", "faculty", "cr")(
    { user: { role: "student" } },
    response,
    () => { nextCalled = true; },
  );

  assert.equal(status, 403);
  assert.equal(nextCalled, false);
});
