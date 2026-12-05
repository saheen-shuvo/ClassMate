const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { ObjectId } = require("mongodb");
const {
  extractPdfText,
  findRelevantChunks,
  indexQuizPaper,
  splitTextIntoChunks,
} = require("./aiKnowledge");

const equals = (left, right) => String(left) === String(right);

const matchesCourseFilter = (course, filter) => {
  if (filter.status && course.status !== filter.status) return false;
  if (filter.studentIds && !course.studentIds.some((id) => equals(id, filter.studentIds))) return false;
  if (filter.facultyId && !equals(course.facultyId, filter.facultyId)) return false;
  if (filter.crId && !equals(course.crId, filter.crId)) return false;
  return true;
};

const createMockDb = (courses, chunks) => ({
  collection(name) {
    return {
      find(filter, options = {}) {
        if (name === "aiDocumentChunks") {
          for (const field of ["content", "sourceType", "sourceId", "sourceName", "courseId"]) {
            assert.equal(options.projection[field], 1);
          }
        }
        const cursor = {
          maxResults: Infinity,
          sort() { return this; },
          limit(value) { this.maxResults = value; return this; },
          async toArray() {
            if (name === "courses") {
              return courses.filter((course) => matchesCourseFilter(course, filter))
                .map(({ _id }) => ({ _id }));
            }
            if (name !== "aiDocumentChunks") return [];
            const terms = filter.$text.$search.toLowerCase().split(/\s+/);
            return chunks.filter((chunk) =>
              chunk.status === filter.status &&
              filter.sourceType.$in.includes(chunk.sourceType) &&
              filter.courseId.$in.some((courseId) => equals(courseId, chunk.courseId)) &&
              terms.some((term) => chunk.content.toLowerCase().includes(term)),
            ).slice(0, this.maxResults);
          },
        };
        return cursor;
      },
    };
  },
});

const createPdf = (text) => {
  const stream = `BT\n/F1 12 Tf\n72 720 Td\n(${text}) Tj\nET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let document = "%PDF-1.4\n";
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(document));
    document += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(document);
  document += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  document += offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  document += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(document);
};

test("PDF text extraction reads source text from an uploaded PDF", async (context) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "classmate-ai-pdf-"));
  context.after(() => fs.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, "source.pdf");
  await fs.writeFile(filePath, createPdf("Explain recursion using a simple example."));

  const text = await extractPdfText(filePath);

  assert.match(text, /Explain recursion using a simple example/);
});

test("PDF text is split into bounded chunks with overlap", () => {
  const chunks = splitTextIntoChunks("word ".repeat(800));

  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.length <= 1200));
  assert.ok(chunks[0].slice(-30).split(" ").some((word) => chunks[1].startsWith(word)));
});

test("pending quiz papers are excluded from the AI document index", async () => {
  let deleted = false;
  const db = {
    collection(name) {
      assert.equal(name, "aiDocumentChunks");
      return {
        async deleteMany(filter) {
          assert.equal(filter.sourceType, "quizPaper");
          deleted = true;
        },
      };
    },
  };

  const count = await indexQuizPaper(db, { _id: new ObjectId(), status: "pending" });

  assert.equal(count, 0);
  assert.equal(deleted, true);
});

test("retrieval limits student results to enrolled courses and approved material types", async () => {
  const studentId = new ObjectId();
  const enrolledCourseId = new ObjectId();
  const otherCourseId = new ObjectId();
  const courses = [
    { _id: enrolledCourseId, status: "active", studentIds: [studentId] },
    { _id: otherCourseId, status: "active", studentIds: [new ObjectId()] },
  ];
  const chunks = [
    {
      sourceId: "enrolled-note",
      sourceName: "Enrolled course.pdf",
      courseId: enrolledCourseId,
      sourceType: "courseNote",
      status: "available",
      content: "Binary search trees keep keys sorted.",
    },
    {
      sourceId: "other-note",
      sourceName: "Other course.pdf",
      courseId: otherCourseId,
      sourceType: "courseNote",
      status: "available",
      content: "Binary search trees keep keys sorted.",
    },
    {
      sourceId: "private-answer-key",
      sourceName: "Question bank",
      courseId: enrolledCourseId,
      sourceType: "questionBank",
      status: "available",
      content: "Binary search trees keep keys sorted.",
    },
  ];

  const results = await findRelevantChunks(
    createMockDb(courses, chunks),
    { _id: studentId.toString(), role: "student" },
    "Explain binary search trees",
  );

  assert.deepEqual(results.map(({ sourceName }) => sourceName), ["Enrolled course.pdf"]);
});

test("faculty and CR retrieval is limited to their assigned active courses", async () => {
  const facultyId = new ObjectId();
  const crId = new ObjectId();
  const assignedCourseId = new ObjectId();
  const otherCourseId = new ObjectId();
  const courses = [
    { _id: assignedCourseId, status: "active", facultyId, crId },
    { _id: otherCourseId, status: "active", facultyId: new ObjectId(), crId: new ObjectId() },
  ];
  const chunks = courses.map((course, index) => ({
    sourceName: `Course ${index + 1}.pdf`,
    courseId: course._id,
    sourceType: "courseNote",
    status: "available",
    content: "Dynamic programming optimizes overlapping subproblems.",
  }));
  const db = createMockDb(courses, chunks);

  for (const [userId, role] of [[facultyId, "faculty"], [crId, "cr"]]) {
    const results = await findRelevantChunks(
      db,
      { _id: userId.toString(), role },
      "Explain dynamic programming",
    );
    assert.deepEqual(results.map(({ sourceName }) => sourceName), ["Course 1.pdf"]);
  }
});

test("admin retrieval spans linked courses while still excluding private Question Bank data", async () => {
  const activeCourseId = new ObjectId();
  const inactiveCourseId = new ObjectId();
  const courses = [
    { _id: activeCourseId, status: "active" },
    { _id: inactiveCourseId, status: "inactive" },
  ];
  const chunks = [
    {
      sourceName: "Active.pdf",
      courseId: activeCourseId,
      sourceType: "quizPaper",
      status: "available",
      content: "Binary search trees keep keys sorted.",
    },
    {
      sourceName: "Inactive.pdf",
      courseId: inactiveCourseId,
      sourceType: "courseNote",
      status: "available",
      content: "Binary search trees keep keys sorted.",
    },
    {
      sourceName: "Private key",
      courseId: activeCourseId,
      sourceType: "questionBank",
      status: "available",
      content: "Binary search trees keep keys sorted.",
    },
  ];

  const results = await findRelevantChunks(
    createMockDb(courses, chunks),
    { _id: new ObjectId().toString(), role: "admin" },
    "Explain binary search trees",
  );

  assert.deepEqual(new Set(results.map(({ sourceName }) => sourceName)), new Set(["Active.pdf", "Inactive.pdf"]));
});
