const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { ObjectId } = require("mongodb");
const {
  hasPdfSignature,
  validatePaperMetadata,
  validStoredFilePath,
} = require("./quizPaperController");
const { UPLOAD_DIRECTORY } = require("../middleware/quizPaperUpload");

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
