const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const { ObjectId } = require("mongodb");
const dbModule = require("../config/db");

let mockDb;
let mockClient;
const originalGetDB = dbModule.getDB;
const originalGetClient = dbModule.getClient;
dbModule.getDB = () => mockDb;
dbModule.getClient = () => mockClient;

const {
  canManageAssessmentCourse,
  createAssessment,
  ensureGradebookIndexes,
  getAssessmentMarks,
  getAssessments,
  isValidDate,
  publishAssessment,
  reopenAssessment,
  saveAssessmentMarks,
  validateAssessment,
} = require("./gradebookController");

after(() => {
  dbModule.getDB = originalGetDB;
  dbModule.getClient = originalGetClient;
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

const cursor = (documents) => ({
  sort() { return this; },
  async toArray() { return documents; },
});

const transactionClient = () => ({
  startSession: () => ({
    withTransaction: async (callback) => callback(),
    endSession: async () => {},
  }),
});

const assessmentForm = (overrides = {}) => ({
  courseId: new ObjectId().toHexString(),
  title: "Quiz 1",
  category: "Quiz",
  maxMarks: 20,
  assessmentDate: "2026-12-01",
  ...overrides,
});

test("validates category, marks maximum, and real calendar dates", () => {
  assert.equal(validateAssessment(assessmentForm()).assessment.maxMarks, 20);
  assert.match(validateAssessment(assessmentForm({ maxMarks: 0 })).error, /Maximum marks/);
  assert.match(validateAssessment(assessmentForm({ category: "Project" })).error, /category/);
  assert.equal(isValidDate("2026-12-01"), true);
  assert.equal(isValidDate("2026-13-01"), false);
  assert.equal(isValidDate("2026-02-30"), false);
});

test("only Admin and assigned Faculty can manage course assessments", () => {
  const facultyId = new ObjectId();
  const course = { status: "active", facultyId, crId: new ObjectId() };

  assert.equal(canManageAssessmentCourse(course, { _id: String(facultyId), role: "faculty" }), true);
  assert.equal(canManageAssessmentCourse(course, { _id: new ObjectId().toHexString(), role: "faculty" }), false);
  assert.equal(canManageAssessmentCourse(course, { _id: String(course.crId), role: "cr" }), false);
  assert.equal(canManageAssessmentCourse(course, { _id: new ObjectId().toHexString(), role: "student" }), false);
  assert.equal(canManageAssessmentCourse(course, { _id: new ObjectId().toHexString(), role: "admin" }), true);
});

test("duplicate assessment keys are rejected by the database unique constraint", async () => {
  const facultyId = new ObjectId();
  const courseId = new ObjectId();
  const course = { _id: courseId, status: "active", facultyId };
  mockDb = {
    collection(name) {
      if (name === "courses") return { findOne: async () => course };
      if (name === "gradebookAssessments") {
        return {
          insertOne: async () => { throw Object.assign(new Error("duplicate"), { code: 11000 }); },
        };
      }
      throw new Error(`Unexpected collection: ${name}`);
    },
  };

  const res = response();
  await createAssessment({
    body: assessmentForm({ courseId: String(courseId) }),
    user: { _id: String(facultyId), role: "faculty" },
  }, res);

  assert.equal(res.statusCode, 409);
  assert.match(res.body.message, /already exists/);
});

test("Admin can correct marks even on an inactive course", async () => {
  const adminId = new ObjectId();
  const courseId = new ObjectId();
  const assessmentId = new ObjectId();
  const studentId = new ObjectId();
  const course = { _id: courseId, status: "inactive", facultyId: new ObjectId(), studentIds: [studentId] };
  const assessment = {
    _id: assessmentId,
    courseId,
    status: "draft",
    revision: 0,
    maxMarks: 20,
    createdBy: new ObjectId(),
    updatedBy: new ObjectId(),
  };
  let markWritten = false;
  let currentAssessment = assessment;
  mockClient = transactionClient();
  mockDb = {
    collection(name) {
      if (name === "gradebookAssessments") {
        return {
          findOne: async () => currentAssessment,
          updateOne: async (_query, update) => {
            currentAssessment = {
              ...currentAssessment,
              ...update.$set,
              revision: currentAssessment.revision + update.$inc.revision,
            };
            return { modifiedCount: 1 };
          },
        };
      }
      if (name === "courses") return { findOne: async () => course };
      if (name === "users") return { find: () => cursor([{ _id: studentId, name: "Student" }]) };
      if (name === "gradebookMarks") {
        return {
          updateOne: async () => { markWritten = true; },
          find: () => cursor([{
            _id: new ObjectId(),
            assessmentId,
            courseId,
            studentId,
            obtainedMarks: 19,
            createdBy: adminId,
            updatedBy: adminId,
            createdAt: new Date(),
            updatedAt: new Date(),
          }]),
        };
      }
      throw new Error(`Unexpected collection: ${name}`);
    },
  };

  const res = response();
  await saveAssessmentMarks({
    params: { id: String(assessmentId) },
    body: {
      revision: 0,
      marks: [{ studentId: String(studentId), obtainedMarks: 19 }],
    },
    user: { _id: String(adminId), role: "admin" },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(markWritten, true);
  assert.equal(res.body.marks[0].obtainedMarks, 19);
});

test("Faculty cannot modify marks for a course assigned to someone else", async () => {
  const facultyId = new ObjectId();
  const assessmentId = new ObjectId();
  const courseId = new ObjectId();
  const course = {
    _id: courseId,
    status: "active",
    facultyId: new ObjectId(),
    studentIds: [],
  };
  const assessment = {
    _id: assessmentId,
    courseId,
    status: "draft",
    revision: 0,
    maxMarks: 20,
    createdBy: new ObjectId(),
    updatedBy: new ObjectId(),
  };
  let markWrites = 0;
  mockClient = transactionClient();
  mockDb = {
    collection(name) {
      if (name === "gradebookAssessments") return { findOne: async () => assessment };
      if (name === "courses") return { findOne: async () => course };
      if (name === "gradebookMarks") return { updateOne: async () => { markWrites += 1; } };
      throw new Error(`Unexpected collection: ${name}`);
    },
  };

  const res = response();
  await saveAssessmentMarks({
    params: { id: String(assessmentId) },
    body: { revision: 0, marks: [] },
    user: { _id: String(facultyId), role: "faculty" },
  }, res);

  assert.equal(res.statusCode, 403);
  assert.equal(markWrites, 0);
});

test("faculty can save draft marks for enrolled students; over-maximum marks are rejected", async () => {
  const facultyId = new ObjectId();
  const courseId = new ObjectId();
  const assessmentId = new ObjectId();
  const studentId = new ObjectId();
  const course = {
    _id: courseId,
    status: "active",
    facultyId,
    crId: new ObjectId(),
    studentIds: [studentId],
  };
  const assessment = {
    _id: assessmentId,
    courseId,
    facultyId,
    status: "draft",
    revision: 0,
    maxMarks: 20,
    title: "Quiz 1",
    category: "Quiz",
    assessmentDate: "2026-12-01",
    createdBy: facultyId,
    updatedBy: facultyId,
  };
  let markWrites = 0;
  let currentAssessment = assessment;
  mockClient = transactionClient();
  mockDb = {
    collection(name) {
      if (name === "gradebookAssessments") {
        return {
          findOne: async () => currentAssessment,
          updateOne: async (_query, update) => {
            currentAssessment = {
              ...currentAssessment,
              ...update.$set,
              revision: currentAssessment.revision + update.$inc.revision,
            };
            return { modifiedCount: 1 };
          },
        };
      }
      if (name === "courses") return { findOne: async () => course };
      if (name === "users") {
        return { find: () => cursor([{ _id: studentId, name: "Student One", studentId: "S-1" }]) };
      }
      if (name === "gradebookMarks") {
        return {
          updateOne: async () => { markWrites += 1; },
          find: () => cursor([{
            _id: new ObjectId(),
            assessmentId,
            courseId,
            studentId,
            obtainedMarks: 17,
            createdBy: facultyId,
            updatedBy: facultyId,
            createdAt: new Date(),
            updatedAt: new Date(),
          }]),
        };
      }
      throw new Error(`Unexpected collection: ${name}`);
    },
  };

  const res = response();
  await saveAssessmentMarks({
    params: { id: String(assessmentId) },
    body: {
      revision: 0,
      marks: [{ studentId: String(studentId), obtainedMarks: 17 }],
    },
    user: { _id: String(facultyId), role: "faculty" },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.assessment.status, "draft");
  assert.equal(res.body.marks[0].obtainedMarks, 17);
  assert.equal(markWrites, 1);

  const tooHigh = response();
  await saveAssessmentMarks({
    params: { id: String(assessmentId) },
    body: {
      revision: currentAssessment.revision,
      marks: [{ studentId: String(studentId), obtainedMarks: 21 }],
    },
    user: { _id: String(facultyId), role: "faculty" },
  }, tooHigh);
  assert.equal(tooHigh.statusCode, 400);
  assert.equal(markWrites, 1);
});

test("duplicate student marks and stale revisions are rejected", async () => {
  const duplicate = response();
  const id = new ObjectId().toHexString();
  await saveAssessmentMarks({
    params: { id: new ObjectId().toHexString() },
    body: {
      revision: 0,
      marks: [
        { studentId: id, obtainedMarks: 10 },
        { studentId: id, obtainedMarks: 11 },
      ],
    },
    user: { _id: new ObjectId().toHexString(), role: "faculty" },
  }, duplicate);
  assert.equal(duplicate.statusCode, 400);

  const facultyId = new ObjectId();
  const courseId = new ObjectId();
  const assessmentId = new ObjectId();
  const course = { _id: courseId, status: "active", facultyId, studentIds: [] };
  const assessment = {
    _id: assessmentId,
    courseId,
    status: "draft",
    revision: 3,
    maxMarks: 20,
    createdBy: facultyId,
    updatedBy: facultyId,
  };
  let writes = 0;
  mockClient = transactionClient();
  mockDb = {
    collection(name) {
      if (name === "gradebookAssessments") return { findOne: async () => assessment };
      if (name === "courses") return { findOne: async () => course };
      if (name === "gradebookMarks") return { updateOne: async () => { writes += 1; } };
      throw new Error(`Unexpected collection: ${name}`);
    },
  };
  const stale = response();
  await saveAssessmentMarks({
    params: { id: String(assessmentId) },
    body: { revision: 2, marks: [] },
    user: { _id: String(facultyId), role: "faculty" },
  }, stale);
  assert.equal(stale.statusCode, 409);
  assert.equal(writes, 0);
});

test("students receive only their own marks and assessment queries restrict to published", async () => {
  const studentId = new ObjectId();
  const otherStudentId = new ObjectId();
  const courseId = new ObjectId();
  const assessmentId = new ObjectId();
  const facultyId = new ObjectId();
  const course = {
    _id: courseId,
    status: "active",
    facultyId,
    crId: new ObjectId(),
    studentIds: [studentId, otherStudentId],
    courseCode: "CSE 101",
    title: "Foundations",
  };
  const assessment = {
    _id: assessmentId,
    courseId,
    facultyId,
    status: "published",
    revision: 2,
    maxMarks: 20,
    title: "Quiz 1",
    category: "Quiz",
    assessmentDate: "2026-12-01",
    createdBy: facultyId,
    updatedBy: facultyId,
  };
  let assessmentFilter;
  let markFilter;
  mockDb = {
    collection(name) {
      if (name === "courses") {
        return {
          find(query) {
            return cursor(query.studentIds ? [{ _id: courseId }] : [course]);
          },
          findOne: async () => course,
        };
      }
      if (name === "gradebookAssessments") {
        return {
          find(query) {
            assessmentFilter = query;
            return cursor([assessment]);
          },
          findOne: async () => assessment,
        };
      }
      if (name === "gradebookMarks") {
        return {
          find(query) {
            markFilter = query;
            return cursor([{
              _id: new ObjectId(),
              assessmentId,
              courseId,
              studentId,
              obtainedMarks: 18,
              createdBy: facultyId,
              updatedBy: facultyId,
              createdAt: new Date(),
              updatedAt: new Date(),
            }]);
          },
        };
      }
      if (name === "users") {
        return {
          find: () => cursor([{ _id: studentId, name: "Current Student", studentId: "S-1" }]),
        };
      }
      throw new Error(`Unexpected collection: ${name}`);
    },
  };

  const student = { _id: String(studentId), role: "student" };
  const listRes = response();
  await getAssessments({ query: {}, user: student }, listRes);
  assert.equal(listRes.statusCode, 200);
  assert.equal(assessmentFilter.status, "published");
  assert.equal(listRes.body[0].myMark, 18);

  const crRes = response();
  await getAssessments({
    query: {},
    user: { _id: String(course.crId), role: "cr" },
  }, crRes);
  assert.equal(crRes.statusCode, 200);
  assert.equal(assessmentFilter.status, "published");
  assert.equal(crRes.body[0].summary.markedStudents, 1);

  const marksRes = response();
  await getAssessmentMarks({
    params: { id: String(assessmentId) },
    query: {},
    user: student,
  }, marksRes);
  assert.equal(marksRes.statusCode, 200);
  assert.equal(String(markFilter.studentId), String(studentId));
  assert.equal(marksRes.body.marks.length, 1);
  assert.equal(marksRes.body.marks[0].studentId, String(studentId));
});

test("publishing requires a complete roster and published results can be reopened for edits", async () => {
  const facultyId = new ObjectId();
  const courseId = new ObjectId();
  const assessmentId = new ObjectId();
  const studentId = new ObjectId();
  const course = { _id: courseId, status: "active", facultyId, studentIds: [studentId] };
  const notifications = [];
  let currentAssessment = {
    _id: assessmentId,
    courseId,
    facultyId,
    status: "draft",
    revision: 1,
    maxMarks: 20,
    title: "Quiz 1",
    category: "Quiz",
    assessmentDate: "2026-12-01",
    createdBy: facultyId,
    updatedBy: facultyId,
    publicationHistory: [],
  };
  let marks = [];
  let assessmentWrites = 0;
  mockClient = transactionClient();
  mockDb = {
    collection(name) {
      if (name === "gradebookAssessments") {
        return {
          findOne: async () => currentAssessment,
          updateOne: async (_query, update) => {
            assessmentWrites += 1;
            currentAssessment = {
              ...currentAssessment,
              ...update.$set,
              ...(update.$push
                ? { publicationHistory: [...currentAssessment.publicationHistory, update.$push.publicationHistory] }
                : {}),
              revision: currentAssessment.revision + update.$inc.revision,
            };
            return { modifiedCount: 1 };
          },
        };
      }
      if (name === "courses") return { findOne: async () => course };
      if (name === "users") {
        return { find: () => cursor([{ _id: studentId, name: "Student", role: "student" }]) };
      }
      if (name === "notifications") {
        return {
          updateOne: async (_filter, update) => notifications.push(update.$setOnInsert),
        };
      }
      if (name === "gradebookMarks") return { find: () => cursor(marks) };
      throw new Error(`Unexpected collection: ${name}`);
    },
  };

  const incomplete = response();
  await publishAssessment({
    params: { id: String(assessmentId) },
    user: { _id: String(facultyId), role: "faculty" },
  }, incomplete);
  assert.equal(incomplete.statusCode, 409);
  assert.equal(assessmentWrites, 0);

  marks = [{
    _id: new ObjectId(),
    assessmentId,
    studentId,
    obtainedMarks: 16,
  }];
  const published = response();
  await publishAssessment({
    params: { id: String(assessmentId) },
    user: { _id: String(facultyId), role: "faculty" },
  }, published);
  assert.equal(published.statusCode, 200);
  assert.equal(published.body.assessment.status, "published");
  assert.equal(published.body.assessment.publishedBy, String(facultyId));
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].type, "results_published");
  assert.equal(notifications[0].href, "/dashboard/student#gradebook");

  const reopened = response();
  await reopenAssessment({
    params: { id: String(assessmentId) },
    user: { _id: String(facultyId), role: "faculty" },
  }, reopened);
  assert.equal(reopened.statusCode, 200);
  assert.equal(reopened.body.assessment.status, "draft");
  assert.equal(reopened.body.assessment.updatedBy, String(facultyId));
});

test("CR cannot modify marks even for an assigned course", async () => {
  const crId = new ObjectId();
  const courseId = new ObjectId();
  const assessmentId = new ObjectId();
  const course = { _id: courseId, status: "active", crId, facultyId: new ObjectId() };
  const assessment = {
    _id: assessmentId,
    courseId,
    status: "published",
    revision: 0,
    maxMarks: 20,
    createdBy: crId,
    updatedBy: crId,
  };
  let writes = 0;
  mockClient = transactionClient();
  mockDb = {
    collection(name) {
      if (name === "gradebookAssessments") return { findOne: async () => assessment };
      if (name === "courses") return { findOne: async () => course };
      if (name === "gradebookMarks") return { updateOne: async () => { writes += 1; } };
      throw new Error(`Unexpected collection: ${name}`);
    },
  };
  const res = response();
  await saveAssessmentMarks({
    params: { id: String(assessmentId) },
    body: { revision: 0, marks: [] },
    user: { _id: String(crId), role: "cr" },
  }, res);

  assert.equal(res.statusCode, 403);
  assert.equal(writes, 0);
});

test("database indexes enforce unique assessment keys and one mark per student", async () => {
  const indexCalls = [];
  mockDb = {
    collection(name) {
      return {
        createIndex: async (key, options = {}) => indexCalls.push({ name, key, options }),
      };
    },
  };
  await ensureGradebookIndexes();

  assert.equal(indexCalls.some((index) =>
    index.name === "gradebookAssessments" &&
    index.options.name === "unique_course_assessment_title_date" &&
    index.options.unique === true,
  ), true);
  assert.equal(indexCalls.some((index) =>
    index.name === "gradebookMarks" &&
    index.options.name === "unique_mark_per_assessment_student" &&
    index.options.unique === true,
  ), true);
});
