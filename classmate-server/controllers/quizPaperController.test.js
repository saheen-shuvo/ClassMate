const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { after, test } = require("node:test");
const { ObjectId } = require("mongodb");
const dbModule = require("../config/db");
let mockDb;
const originalGetDB = dbModule.getDB;
dbModule.getDB = () => mockDb;

const {
  hasPdfSignature,
  moderateQuizPaper,
  validatePaperMetadata,
  validStoredFilePath,
} = require("./quizPaperController");
const { UPLOAD_DIRECTORY } = require("../middleware/quizPaperUpload");

after(() => {
  dbModule.getDB = originalGetDB;
});

const response = () => ({
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

const validMetadata = () => ({
  courseId: new ObjectId().toHexString(),
  semester: "Fall 2025",
  facultyName: "Professor Example",
  quizTitle: "Quiz 1",
  academicYear: "2025-2026",
});

test("validates and normalizes required archive metadata", () => {
  const parsed = validatePaperMetadata({
    ...validMetadata(),
    semester: "  Fall 2025 ",
    facultyName: " Professor Example ",
    quizTitle: "",
  });
  assert.equal(parsed.details.semester, "Fall 2025");
  assert.equal(parsed.details.semesterKey, "fall 2025");
  assert.equal(parsed.details.facultyName, "Professor Example");
  assert.equal(parsed.details.quizTitle, "");
  assert.match(validatePaperMetadata({ ...validMetadata(), courseId: "invalid" }).error, /course/);
  assert.match(validatePaperMetadata({ ...validMetadata(), semester: "" }).error, /Semester/);
  assert.match(validatePaperMetadata({ ...validMetadata(), facultyName: "" }).error, /Faculty name/);
});

test("checks PDF header and EOF signature rather than trusting the supplied MIME type", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "classmate-quiz-paper-"));
  const validPdf = path.join(directory, "valid.pdf");
  const invalidPdf = path.join(directory, "invalid.pdf");
  try {
    await fs.writeFile(validPdf, "%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF");
    await fs.writeFile(invalidPdf, "not a pdf file");
    assert.equal(await hasPdfSignature(validPdf), true);
    assert.equal(await hasPdfSignature(invalidPdf), false);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("stored PDF paths accept generated UUID names only", () => {
  assert.equal(
    validStoredFilePath({ storedFileName: "550e8400-e29b-41d4-a716-446655440000.pdf" }),
    path.join(UPLOAD_DIRECTORY, "550e8400-e29b-41d4-a716-446655440000.pdf"),
  );
  assert.equal(validStoredFilePath({ storedFileName: "../private.pdf" }), null);
});

test("quiz paper rejection notifies only the upload owner", async () => {
  const uploaderId = new ObjectId();
  const paperId = new ObjectId();
  let savedNotification;
  let moderationFilter;
  mockDb = {
    collection(name) {
      if (name === "quizPaperUploads") {
        return {
          findOne: async () => ({ _id: paperId, uploadedBy: { _id: uploaderId } }),
          updateOne: async (filter) => {
            moderationFilter = filter;
            return { modifiedCount: 1 };
          },
        };
      }
      if (name === "users") {
        return {
          find: () => ({
            toArray: async () => [{ _id: uploaderId, role: "student" }],
          }),
        };
      }
      if (name === "notifications") {
        return {
          updateOne: async (_filter, update) => {
            savedNotification = update.$setOnInsert;
          },
        };
      }
      throw new Error(`Unexpected collection: ${name}`);
    },
  };

  const res = response();
  await moderateQuizPaper({
    params: { id: String(paperId) },
    body: { status: "rejected" },
    user: { _id: new ObjectId().toHexString(), role: "admin" },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(String(moderationFilter._id), String(paperId));
  assert.equal(moderationFilter.status, "pending");
  assert.equal(String(savedNotification.recipientId), String(uploaderId));
  assert.equal(savedNotification.type, "quiz_paper_rejected");
  assert.equal(savedNotification.href, "/dashboard/student#quizzes");
});
