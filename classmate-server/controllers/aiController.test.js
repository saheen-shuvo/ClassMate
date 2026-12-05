const assert = require("node:assert/strict");
const test = require("node:test");
const express = require("express");
const { ObjectId } = require("mongodb");
const {
  createAIController,
  createGeminiResponse,
  generateWithRetries,
  validateChatRequest,
} = require("./aiController");
const aiRoutes = require("../routes/aiRoutes");

const createResponse = () => ({
  statusCode: 200,
  body: null,
  status(value) {
    this.statusCode = value;
    return this;
  },
  json(value) {
    this.body = value;
    return this;
  },
});

test("AI endpoints reject unauthenticated requests", async (context) => {
  const app = express();
  app.use("/api/ai", express.json(), aiRoutes);
  const server = app.listen(0);
  context.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();

  const responses = await Promise.all([
    fetch(`http://127.0.0.1:${port}/api/ai/conversations`),
    fetch(`http://127.0.0.1:${port}/api/ai/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    }),
  ]);
  for (const response of responses) {
    assert.equal(response.status, 401);
    await response.arrayBuffer();
  }
});

test("chat request validation rejects missing, oversized, and invalid conversation data", () => {
  assert.match(validateChatRequest({ message: "", conversationId: new ObjectId().toString() }).error, /1 to 4000/);
  assert.match(validateChatRequest({ message: "x".repeat(4001), conversationId: new ObjectId().toString() }).error, /4000/);
  assert.match(validateChatRequest({ message: "Explain recursion", conversationId: "invalid" }).error, /conversationId/);
  assert.equal(validateChatRequest({
    message: "  Explain recursion  ",
    conversationId: new ObjectId().toString(),
  }).message, "Explain recursion");
});

test("chat uses a mocked Gemini response and returns retrieved source attribution", async () => {
  const userId = new ObjectId();
  const conversationId = new ObjectId();
  let savedMessages;
  let generatedPrompt = "";
  const conversation = {
    _id: conversationId,
    userId,
    title: "New conversation",
    messages: [],
  };
  const db = {
    collection(name) {
      assert.equal(name, "aiConversations");
      return {
        async findOne(filter) {
          return String(filter.userId) === String(userId) ? conversation : null;
        },
        async updateOne(_filter, update) {
          savedMessages = update.$push.messages.$each;
          return { matchedCount: 1 };
        },
      };
    },
  };
  const controller = createAIController({
    database: () => db,
    retrieveChunks: async () => [{
      sourceType: "courseNote",
      sourceId: "note-1",
      sourceName: "Algorithms.pdf",
      courseCode: "CSE 101",
      courseTitle: "Algorithms",
      content: "A binary search tree stores ordered keys.",
    }],
    getAcademicContext: async () => ({ assignments: [], announcements: [] }),
    generateResponse: async (prompt) => {
      generatedPrompt = prompt;
      return "A binary search tree keeps its keys ordered. (Algorithms.pdf)";
    },
  });
  const response = createResponse();

  await controller.sendMessage({
    user: { _id: userId.toString(), role: "student" },
    body: { conversationId: conversationId.toString(), message: "Explain binary search trees" },
  }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.sourceType, "classmate-material");
  assert.equal(response.body.sources[0].name, "Algorithms.pdf");
  assert.match(generatedPrompt, /A binary search tree stores ordered keys/);
  assert.equal(savedMessages.length, 2);
  assert.equal(savedMessages[0].role, "user");
  assert.equal(savedMessages[1].role, "assistant");
});

test("a user cannot load another user's conversation", async () => {
  const controller = createAIController({
    database: () => ({
      collection: () => ({ findOne: async () => null }),
    }),
  });
  const response = createResponse();

  await controller.getConversation({
    user: { _id: new ObjectId().toString() },
    params: { id: new ObjectId().toString() },
  }, response);

  assert.equal(response.statusCode, 404);
  assert.equal(response.body.message, "Conversation not found.");
});

test("Gemini configuration errors do not expose credentials", async () => {
  const previousKey = process.env.GEMINI_API_KEY;
  const previousModel = process.env.GEMINI_MODEL;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_MODEL;
  try {
    await assert.rejects(createGeminiResponse("test"), (error) => error.status === 503);
  } finally {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
    if (previousModel === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = previousModel;
  }
});

test("Gemini rate-limit errors return a retryable response", async () => {
  const userId = new ObjectId();
  const conversationId = new ObjectId();
  const controller = createAIController({
    database: () => ({
      collection: () => ({
        findOne: async () => ({ _id: conversationId, userId, messages: [] }),
      }),
    }),
    retrieveChunks: async () => [],
    getAcademicContext: async () => ({ assignments: [], announcements: [] }),
    generateResponse: async () => {
      const error = new Error("rate limited");
      error.status = 429;
      throw error;
    },
  });
  const response = createResponse();

  await controller.sendMessage({
    user: { _id: userId.toString(), role: "student" },
    body: { conversationId: conversationId.toString(), message: "Help me study" },
  }, response);

  assert.equal(response.statusCode, 429);
  assert.match(response.body.message, /rate limiting/);
});

test("Gemini service failures return an unavailable response", async () => {
  const userId = new ObjectId();
  const conversationId = new ObjectId();
  const controller = createAIController({
    database: () => ({
      collection: () => ({
        findOne: async () => ({ _id: conversationId, userId, messages: [] }),
      }),
    }),
    retrieveChunks: async () => [],
    getAcademicContext: async () => ({ assignments: [], announcements: [] }),
    generateResponse: async () => { throw new TypeError("network unavailable"); },
  });
  const response = createResponse();

  await controller.sendMessage({
    user: { _id: userId.toString(), role: "student" },
    body: { conversationId: conversationId.toString(), message: "Help me study" },
  }, response);

  assert.equal(response.statusCode, 503);
  assert.match(response.body.message, /temporarily unavailable/);
});

test("Gemini retries temporary 503 and 429 errors with exponential backoff", async () => {
  let calls = 0;
  const delays = [];
  const logs = [];
  const result = await generateWithRetries({
    model: "configured-model",
    delay: async (milliseconds) => delays.push(milliseconds),
    log: (details) => logs.push(details),
    generate: async () => {
      calls += 1;
      if (calls === 1 || calls === 2) {
        const error = new Error(JSON.stringify({
          error: { message: "Temporary provider overload" },
        }));
        error.status = calls === 1 ? 503 : 429;
        throw error;
      }
      return "OK";
    },
  });

  assert.equal(result, "OK");
  assert.equal(calls, 3);
  assert.deepEqual(delays, [500, 1000]);
  assert.deepEqual(logs.map(({ retryWillOccur }) => retryWillOccur), [true, true]);
  assert.equal(logs[0].model, "configured-model");
  assert.equal(logs[0].message, "Temporary provider overload");
});

test("Gemini stops after three retries when all retryable attempts fail", async () => {
  let calls = 0;
  const delays = [];
  const logs = [];

  await assert.rejects(generateWithRetries({
    model: "configured-model",
    delay: async (milliseconds) => delays.push(milliseconds),
    log: (details) => logs.push(details),
    generate: async () => {
      calls += 1;
      const error = new Error("Provider unavailable");
      error.status = 503;
      throw error;
    },
  }), /Provider unavailable/);

  assert.equal(calls, 4);
  assert.deepEqual(delays, [500, 1000, 2000]);
  assert.equal(logs.length, 4);
  assert.equal(logs.at(-1).retryWillOccur, false);
});

test("Gemini does not retry authentication or unsupported-model errors", async () => {
  for (const status of [401, 403, 404]) {
    let calls = 0;
    const delays = [];
    await assert.rejects(generateWithRetries({
      model: "configured-model",
      delay: async (milliseconds) => delays.push(milliseconds),
      log: () => {},
      generate: async () => {
        calls += 1;
        const error = new Error("Non-retryable provider error");
        error.status = status;
        throw error;
      },
    }), /Non-retryable provider error/);
    assert.equal(calls, 1);
    assert.deepEqual(delays, []);
  }
});

test("retry success persists one user/assistant pair in conversation history", async () => {
  const userId = new ObjectId();
  const conversationId = new ObjectId();
  let updateCalls = 0;
  let savedMessages;
  let generationCalls = 0;
  const controller = createAIController({
    database: () => ({
      collection: () => ({
        findOne: async () => ({ _id: conversationId, userId, messages: [] }),
        updateOne: async (_filter, update) => {
          updateCalls += 1;
          savedMessages = update.$push.messages.$each;
          return { matchedCount: 1 };
        },
      }),
    }),
    retrieveChunks: async () => [],
    getAcademicContext: async () => ({ assignments: [], announcements: [] }),
    generateResponse: () => generateWithRetries({
      model: "configured-model",
      delay: async () => {},
      log: () => {},
      generate: async () => {
        generationCalls += 1;
        if (generationCalls < 3) {
          const error = new Error("Temporary provider overload");
          error.status = 503;
          throw error;
        }
        return "OK";
      },
    }),
  });
  const response = createResponse();

  await controller.sendMessage({
    user: { _id: userId.toString(), role: "student" },
    body: { conversationId: conversationId.toString(), message: "Explain recursion" },
  }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(generationCalls, 3);
  assert.equal(updateCalls, 1);
  assert.deepEqual(savedMessages.map(({ role }) => role), ["user", "assistant"]);
});

test("exhausted retries return a clear service error without saving duplicate messages", async () => {
  const userId = new ObjectId();
  const conversationId = new ObjectId();
  let generationCalls = 0;
  let updateCalls = 0;
  const controller = createAIController({
    database: () => ({
      collection: () => ({
        findOne: async () => ({ _id: conversationId, userId, messages: [] }),
        updateOne: async () => { updateCalls += 1; },
      }),
    }),
    retrieveChunks: async () => [],
    getAcademicContext: async () => ({ assignments: [], announcements: [] }),
    generateResponse: () => generateWithRetries({
      model: "configured-model",
      delay: async () => {},
      log: () => {},
      generate: async () => {
        generationCalls += 1;
        const error = new Error("Provider unavailable");
        error.status = 503;
        throw error;
      },
    }),
  });
  const response = createResponse();

  await controller.sendMessage({
    user: { _id: userId.toString(), role: "student" },
    body: { conversationId: conversationId.toString(), message: "Explain recursion" },
  }, response);

  assert.equal(response.statusCode, 503);
  assert.match(response.body.message, /after retries/);
  assert.equal(generationCalls, 4);
  assert.equal(updateCalls, 0);
});

test("provider permission and model errors return actionable messages", async () => {
  for (const [status, messagePattern] of [
    [403, /billing configuration/],
    [404, /GEMINI_MODEL/],
  ]) {
    const userId = new ObjectId();
    const conversationId = new ObjectId();
    const controller = createAIController({
      database: () => ({
        collection: () => ({
          findOne: async () => ({ _id: conversationId, userId, messages: [] }),
        }),
      }),
      retrieveChunks: async () => [],
      getAcademicContext: async () => ({ assignments: [], announcements: [] }),
      generateResponse: async () => {
        const error = new Error("Provider request rejected");
        error.status = status;
        throw error;
      },
    });
    const response = createResponse();

    await controller.sendMessage({
      user: { _id: userId.toString(), role: "student" },
      body: { conversationId: conversationId.toString(), message: "Explain recursion" },
    }, response);

    assert.equal(response.statusCode, 502);
    assert.match(response.body.message, messagePattern);
  }
});

test("provider diagnostics redact an API key from the error message", async () => {
  const previousKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "test-key-not-real";
  const logs = [];
  try {
    await assert.rejects(generateWithRetries({
      model: "configured-model",
      delay: async () => {},
      log: (details) => logs.push(details),
      generate: async () => {
        const error = new Error(JSON.stringify({
          error: { message: `Rejected key test-key-not-real` },
        }));
        error.status = 403;
        throw error;
      },
    }));
  } finally {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
  assert.equal(logs[0].message, "Rejected key [REDACTED]");
});
