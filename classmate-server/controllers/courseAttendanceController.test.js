const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const { ObjectId } = require("mongodb");
const dbModule = require("../config/db");

let mockDb;
const originalGetDB = dbModule.getDB;
dbModule.getDB = () => mockDb;

const {
  calculateAttendanceSummary,
  canManageAttendanceCourse,
  getAttendanceSessions,
  saveCourseAttendance,
} = require("./courseAttendanceController");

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

const cursor = (documents) => ({
  sort() { return this; },
  limit() { return this; },
  async toArray() { return documents; },
});

test("summary counts finalized present and absent marks only", () => {
  const summary = calculateAttendanceSummary([
    {
      status: "finalized",
      records: [
        { studentId: "student-1", status: "present" },
        { studentId: "student-2", status: "absent" },
      ],
    },
    {
      status: "draft",
      records: [{ studentId: "student-1", status: "present" }],
    },
  ]);

  assert.deepEqual(summary, {
    totalClasses: 2,
    present: 1,
    absent: 1,
    percentage: 50,
  });
});

test("only Admin and the assigned Faculty can manage attendance", () => {
  const facultyId = new ObjectId().toHexString();
  const course = {
    status: "active",
    facultyId: new ObjectId(facultyId),
    crId: new ObjectId(),
  };

  assert.equal(canManageAttendanceCourse(course, { _id: facultyId, role: "faculty" }), true);
  assert.equal(canManageAttendanceCourse(course, { _id: new ObjectId().toHexString(), role: "faculty" }), false);
  assert.equal(canManageAttendanceCourse(course, { _id: String(course.crId), role: "cr" }), false);
  assert.equal(canManageAttendanceCourse(course, { _id: new ObjectId().toHexString(), role: "student" }), false);
  assert.equal(canManageAttendanceCourse(course, { _id: new ObjectId().toHexString(), role: "admin" }), true);
});

test("assigned Faculty can finalize a complete course roster", async () => {
  const facultyId = new ObjectId();
  const studentIds = [new ObjectId(), new ObjectId()];
  const courseId = new ObjectId();
  const course = {
    _id: courseId,
    status: "active",
    facultyId,
    studentIds,
  };
  let inserted;
  const notifications = [];
  mockDb = {
    collection(name) {
      if (name === "courses") return { findOne: async () => course };
      if (name === "users") return { find: () => cursor(studentIds.map((_id) => ({ _id, role: "student" }))) };
      if (name === "notifications") {
        return {
          updateOne: async (_filter, update) => notifications.push(update.$setOnInsert),
        };
      }
      if (name === "courseAttendanceSessions") {
        return {
          findOne: async () => null,
          insertOne: async (document) => {
            inserted = document;
            return { insertedId: new ObjectId() };
          },
        };
      }
      throw new Error(`Unexpected collection: ${name}`);
    },
  };

  const res = response();
  await saveCourseAttendance({
    params: { courseId: String(courseId), date: "2026-12-01" },
    body: {
      records: studentIds.map((studentId, index) => ({
        studentId: String(studentId),
        status: index === 0 ? "present" : "absent",
      })),
    },
    user: { _id: String(facultyId), role: "faculty" },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.session.status, "finalized");
  assert.equal(res.body.session.summary.percentage, 50);
  assert.equal(inserted.records.length, 2);
  assert.equal(String(inserted.createdBy), String(facultyId));
  assert.equal(notifications.length, studentIds.length);
  assert.ok(notifications.every((item) => item.type === "attendance_finalized"));
});

test("CR cannot modify attendance even when assigned to the course", async () => {
  const crId = new ObjectId();
  const courseId = new ObjectId();
  const course = {
    _id: courseId,
    status: "active",
    facultyId: new ObjectId(),
    crId,
    studentIds: [],
  };
  let attendanceWrites = 0;
  mockDb = {
    collection(name) {
      if (name === "courses") return { findOne: async () => course };
      if (name === "courseAttendanceSessions") {
        return {
          insertOne: async () => { attendanceWrites += 1; },
          updateOne: async () => { attendanceWrites += 1; },
        };
      }
      throw new Error(`Unexpected collection: ${name}`);
    },
  };

  const res = response();
  await saveCourseAttendance({
    params: { courseId: String(courseId), date: "2026-12-01" },
    body: { records: [] },
    user: { _id: String(crId), role: "cr" },
  }, res);

  assert.equal(res.statusCode, 403);
  assert.equal(attendanceWrites, 0);
});

test("Admin can correct an existing session for an inactive course", async () => {
  const adminId = new ObjectId();
  const studentId = new ObjectId();
  const courseId = new ObjectId();
  const course = {
    _id: courseId,
    status: "inactive",
    facultyId: new ObjectId(),
    studentIds: [studentId],
  };
  const existing = {
    _id: new ObjectId(),
    courseId,
    date: "2026-12-01",
    status: "finalized",
    records: [{ studentId, status: "absent" }],
  };
  let updated;
  let updatedSession = existing;
  mockDb = {
    collection(name) {
      if (name === "courses") return { findOne: async () => course };
      if (name === "users") return { find: () => cursor([{ _id: studentId }]) };
      if (name === "courseAttendanceSessions") {
        return {
          findOne: async () => updatedSession,
          updateOne: async (_query, update) => {
            updated = update;
            updatedSession = { ...existing, ...update.$set };
          },
        };
      }
      throw new Error(`Unexpected collection: ${name}`);
    },
  };

  const res = response();
  await saveCourseAttendance({
    params: { courseId: String(courseId), date: "2026-12-01" },
    body: { records: [{ studentId: String(studentId), status: "present" }] },
    user: { _id: String(adminId), role: "admin" },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.session.records[0].status, "present");
  assert.equal(String(updated.$set.updatedBy), String(adminId));
});

test("student session results include only the authenticated student's records", async () => {
  const studentId = new ObjectId();
  const otherStudentId = new ObjectId();
  const courseId = new ObjectId();
  const facultyId = new ObjectId();
  const session = {
    _id: new ObjectId(),
    courseId,
    facultyId,
    date: "2026-12-01",
    status: "finalized",
    records: [
      { studentId, status: "present" },
      { studentId: otherStudentId, status: "absent" },
    ],
  };
  mockDb = {
    collection(name) {
      if (name === "courses") {
        return {
          find(query) {
            if (query.studentIds) return cursor([{ _id: courseId }]);
            return cursor([{
              _id: courseId,
              courseCode: "CSE 101",
              title: "Foundations",
            }]);
          },
        };
      }
      if (name === "courseAttendanceSessions") {
        return { find: () => cursor([session]) };
      }
      if (name === "users") {
        return {
          find(query) {
            if (query._id.$in.some((id) => String(id) === String(facultyId))) {
              return cursor([{ _id: facultyId, name: "Assigned Faculty" }]);
            }
            return cursor([{ _id: studentId, name: "Current Student", studentId: "S-101" }]);
          },
        };
      }
      throw new Error(`Unexpected collection: ${name}`);
    },
  };

  const res = response();
  await getAttendanceSessions({
    query: {},
    user: { _id: String(studentId), role: "student" },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.summary.totalClasses, 1);
  assert.equal(res.body.summary.present, 1);
  assert.equal(res.body.sessions[0].records.length, 1);
  assert.equal(res.body.sessions[0].records[0].studentId, String(studentId));
});
