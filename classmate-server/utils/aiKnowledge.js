const fs = require("node:fs/promises");
const path = require("node:path");
const { CanvasFactory } = require("pdf-parse/worker");
const { PDFParse } = require("pdf-parse");
const { getDB } = require("../config/db");
const { UPLOAD_DIRECTORY: NOTE_UPLOAD_DIRECTORY } = require("../middleware/courseNoteUpload");
const { UPLOAD_DIRECTORY: QUIZ_UPLOAD_DIRECTORY } = require("../middleware/quizPaperUpload");
const {
  courseIdsForUser,
  getLinkedCourse,
  resourceVisibilityFilter,
  resolveLegacyCourse,
} = require("./courseAccess");

const COLLECTION = "aiDocumentChunks";
const CHUNK_SIZE = 1200;
const CHUNK_OVERLAP = 180;

const ensureAIKnowledgeIndexes = async () => {
  const chunks = getDB().collection(COLLECTION);
  await Promise.all([
    chunks.createIndex({ content: "text" }),
    chunks.createIndex({ courseId: 1, sourceType: 1, sourceId: 1, status: 1 }),
    chunks.createIndex({ sourceType: 1, sourceId: 1, chunkIndex: 1 }, { unique: true }),
  ]);
};

const extractPdfText = async (filePath) => {
  const parser = new PDFParse({
    data: new Uint8Array(await fs.readFile(filePath)),
    CanvasFactory,
  });
  try {
    const result = await parser.getText();
    return typeof result.text === "string"
      ? result.text.replace(/\u0000/g, " ").replace(/[ \t]+\n/g, "\n").trim()
      : "";
  } finally {
    await parser.destroy();
  }
};

const splitTextIntoChunks = (text) => {
  const normalized = String(text || "").replace(/\s+/g, " ").trim();
  const chunks = [];
  let start = 0;
  while (start < normalized.length) {
    let end = Math.min(start + CHUNK_SIZE, normalized.length);
    if (end < normalized.length) {
      const boundary = normalized.lastIndexOf(" ", end);
      if (boundary > start + CHUNK_SIZE * 0.6) end = boundary;
    }
    const content = normalized.slice(start, end).trim();
    if (content) chunks.push(content);
    if (end >= normalized.length) break;
    start = Math.max(start + 1, end - CHUNK_OVERLAP);
  }
  return chunks;
};

const validPdfPath = (directory, fileName) => {
  if (typeof fileName !== "string" || !/^[0-9a-f-]{36}\.pdf$/i.test(fileName)) {
    return null;
  }
  const target = path.resolve(directory, fileName);
  return path.dirname(target) === directory ? target : null;
};

const replaceDocumentChunks = async (db, {
  sourceType,
  sourceId,
  sourceName,
  course,
  filePath,
}) => {
  const sourceFilter = { sourceType, sourceId: String(sourceId) };
  await db.collection(COLLECTION).deleteMany(sourceFilter);

  const text = await extractPdfText(filePath);
  const contents = splitTextIntoChunks(text);
  if (!contents.length) {
    throw new Error("No searchable text could be extracted from the PDF.");
  }

  const createdAt = new Date();
  await db.collection(COLLECTION).insertMany(contents.map((content, chunkIndex) => ({
    ...sourceFilter,
    sourceName,
    courseId: course._id,
    courseCode: course.courseCode || "",
    courseTitle: course.title || "",
    status: "available",
    chunkIndex,
    content,
    createdAt,
  })));
  return contents.length;
};

const resolveNoteCourse = async (db, note) => {
  if (note.courseId) return getLinkedCourse(db, note.courseId);
  const { course } = await resolveLegacyCourse(db, [note.course, note.courseName]);
  return course;
};

const indexCourseNote = async (db, note) => {
  const course = await resolveNoteCourse(db, note);
  const filePath = validPdfPath(NOTE_UPLOAD_DIRECTORY, note.storedFileName);
  if (!course || !filePath) {
    await db.collection(COLLECTION).deleteMany({
      sourceType: "courseNote",
      sourceId: String(note._id),
    });
    return 0;
  }

  return replaceDocumentChunks(db, {
    sourceType: "courseNote",
    sourceId: note._id,
    sourceName: note.originalFileName || note.title || "Course note PDF",
    course,
    filePath,
  });
};

const indexQuizPaper = async (db, paper) => {
  const sourceFilter = { sourceType: "quizPaper", sourceId: String(paper._id) };
  if (paper.status !== "approved") {
    await db.collection(COLLECTION).deleteMany(sourceFilter);
    return 0;
  }

  const course = await getLinkedCourse(db, paper.courseId);
  const filePath = validPdfPath(QUIZ_UPLOAD_DIRECTORY, paper.storedFileName);
  if (!course || !filePath) {
    await db.collection(COLLECTION).deleteMany(sourceFilter);
    return 0;
  }

  return replaceDocumentChunks(db, {
    sourceType: "quizPaper",
    sourceId: paper._id,
    sourceName: paper.originalFileName || paper.quizTitle || "Approved quiz paper PDF",
    course,
    filePath,
  });
};

const removeDocumentChunks = (db, sourceType, sourceId) =>
  db.collection(COLLECTION).deleteMany({
    sourceType,
    sourceId: String(sourceId),
  });

const backfillAIKnowledge = async (db) => {
  const [notes, papers] = await Promise.all([
    db.collection("courseNotes").find({}).toArray(),
    db.collection("quizPaperUploads").find({ status: "approved" }).toArray(),
  ]);
  let indexed = 0;
  let failed = 0;

  for (const [sourceType, documents] of [["courseNote", notes], ["quizPaper", papers]]) {
    for (const document of documents) {
      try {
        const existing = await db.collection(COLLECTION).findOne({
          sourceType,
          sourceId: String(document._id),
        });
        if (existing) continue;
        const chunks = sourceType === "courseNote"
          ? await indexCourseNote(db, document)
          : await indexQuizPaper(db, document);
        if (chunks) indexed += 1;
      } catch (error) {
        failed += 1;
        console.error("AI document indexing failed:", {
          sourceType,
          sourceId: String(document._id),
          message: error.message,
        });
      }
    }
  }

  return { indexed, failed };
};

const authorizedCourseIds = async (db, user) => {
  const ids = await courseIdsForUser(db, user);
  if (ids !== null) return ids;
  const courses = await db.collection("courses").find(
    {},
    { projection: { _id: 1 } },
  ).toArray();
  return courses.map(({ _id }) => _id);
};

const findRelevantChunks = async (db, user, question) => {
  const courseIds = await authorizedCourseIds(db, user);
  if (!courseIds.length) return [];

  const searchTerms = [...new Set(
    question.toLocaleLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [],
  )].slice(0, 12).join(" ");
  if (!searchTerms) return [];

  const chunks = await db.collection(COLLECTION).find({
    $text: { $search: searchTerms },
    courseId: { $in: courseIds },
    status: "available",
    sourceType: { $in: ["courseNote", "quizPaper"] },
  }, {
    projection: {
      content: 1,
      sourceType: 1,
      sourceId: 1,
      sourceName: 1,
      courseId: 1,
      courseCode: 1,
      courseTitle: 1,
      score: { $meta: "textScore" },
    },
  }).sort({ score: { $meta: "textScore" } }).limit(6).toArray();

  return chunks.filter((chunk) =>
    courseIds.some((courseId) => String(courseId) === String(chunk.courseId)),
  );
};

const relevantAcademicRecords = (records, question, recordType) => {
  const terms = [...new Set(
    question.toLocaleLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [],
  )];
  const recordRequest = recordType === "assignment"
    ? /\b(assignments?|homework|due|deadlines?)\b/i.test(question)
    : /\b(announcements?|notices?|updates?)\b/i.test(question);

  return records.filter((record) => {
    if (recordRequest) return true;
    const searchable = Object.values(record).join(" ").toLocaleLowerCase();
    return terms.some((term) => searchable.includes(term));
  }).slice(0, 4);
};

const getAuthorizedAcademicContext = async (db, user, question = "") => {
  const [assignmentFilter, courseIds] = await Promise.all([
    resourceVisibilityFilter(db, user, {
      collectionName: "assignments",
      legacyLabelFields: ["course", "courseName"],
    }),
    authorizedCourseIds(db, user),
  ]);
  const assignments = await db.collection("assignments").find(assignmentFilter)
    .sort({ createdAt: -1 }).limit(8).toArray();

  const courses = courseIds.length
    ? await db.collection("courses").find({ _id: { $in: courseIds } }).toArray()
    : [];
  const labels = [...new Set(courses.flatMap((course) => [
    course.courseCode,
    course.title,
    course.courseCode && course.title ? `${course.courseCode} - ${course.title}` : "",
  ]).filter(Boolean))];
  const announcements = labels.length
    ? await db.collection("announcements").find({
        course: { $in: labels.map((label) => new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i")) },
      }).sort({ createdAt: -1 }).limit(8).toArray()
    : [];

  const relevantAssignments = relevantAcademicRecords(assignments, question, "assignment")
    .map(({ title, description, instructions, course, dueDate }) => ({
      title,
      description,
      instructions,
      course,
      dueDate,
    }));
  const relevantAnnouncements = relevantAcademicRecords(announcements, question, "announcement")
    .map(({ title, description, course, priority, createdAt }) => ({
      title,
      description,
      course,
      priority,
      createdAt,
    }));

  return {
    assignments: relevantAssignments,
    announcements: relevantAnnouncements,
    sources: [
      ...relevantAssignments.map((item) => ({
        name: item.title,
        course: item.course || "",
        type: "assignment",
      })),
      ...relevantAnnouncements.map((item) => ({
        name: item.title,
        course: item.course || "",
        type: "announcement",
      })),
    ],
  };
};

module.exports = {
  backfillAIKnowledge,
  ensureAIKnowledgeIndexes,
  extractPdfText,
  findRelevantChunks,
  getAuthorizedAcademicContext,
  indexCourseNote,
  indexQuizPaper,
  removeDocumentChunks,
  splitTextIntoChunks,
};
