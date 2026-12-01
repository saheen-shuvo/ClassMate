const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const { ObjectId } = require("mongodb");
const dbModule = require("../config/db");

let mockDb;
let requestDocument;
let insertedNotifications;
let course;
const student = { _id: new ObjectId(), name: "Student", role: "student", studentId: "S-1" };
const admin = { _id: new ObjectId(), name: "Admin", role: "admin" };
const faculty = { _id: new ObjectId(), name: "Faculty", role: "faculty" };
const originalGetDB = dbModule.getDB;
const originalGetClient = dbModule.getClient;
dbModule.getDB = () => mockDb;
dbModule.getClient = () => ({
  startSession: () => ({
    withTransaction: async (callback) => callback(),
    endSession: async () => {},
  }),
});

const {
  createEnrollmentRequest,
  reviewEnrollmentRequest,
} = require("./enrollmentRequestController");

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

const configureDb = () => {
  insertedNotifications = [];
  mockDb = {
    collection(name) {
      if (name === "courses") {
        return {
          findOne: async () => course,
          find: () => cursor([course]),
          updateOne: async () => {
            course.studentIds = [...(course.studentIds || []), student._id];
            return { modifiedCount: 1 };
          },
        };
      }
      if (name === "users") {
        return {
          findOne: async (filter) => {
            if (filter.role === "student") return student;
            if (String(filter._id) === String(student._id)) return student;
            return null;
          },
          find: (filter) => {
            if (filter.role === "admin") return cursor([admin]);
            const ids = filter._id?.$in || [];
            return cursor([student, admin, faculty].filter((user) =>
              ids.some((id) => String(id) === String(user._id))));
          },
        };
      }
      if (name === "enrollmentRequests") {
        return {
          findOne: async () => requestDocument?.status === "pending" ? requestDocument : null,
          insertOne: async (document) => {
            requestDocument = { ...document, _id: new ObjectId() };
            return { insertedId: requestDocument._id };
          },
          updateOne: async (_filter, update) => {
            requestDocument = { ...requestDocument, ...update.$set };
            return { modifiedCount: 1 };
          },
        };
      }
      if (name === "notifications") {
        return {
          insertMany: async (documents) => insertedNotifications.push(...documents),
          insertOne: async (document) => insertedNotifications.push(document),
        };
      }
      throw new Error(`Unexpected collection: ${name}`);
    },
  };
};

test("enrollment submission still notifies active admins within the request transaction", async () => {
  course = {
    _id: new ObjectId(),
    courseCode: "CSE 101",
    title: "Foundations",
    status: "active",
    facultyId: faculty._id,
    studentIds: [],
  };
  requestDocument = null;
  configureDb();

  const res = response();
  await createEnrollmentRequest({
    body: { courseId: String(course._id) },
    user: { _id: String(student._id), role: "student" },
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(insertedNotifications.length, 1);
  assert.equal(String(insertedNotifications[0].recipientId), String(admin._id));
  assert.equal(insertedNotifications[0].type, "enrollment_request_submitted");
  assert.equal(insertedNotifications[0].href, "/dashboard/admin#enrollment-requests");
});

test("enrollment approval still notifies the requesting student", async () => {
  course = {
    _id: new ObjectId(),
    courseCode: "CSE 101",
    title: "Foundations",
    status: "active",
    facultyId: faculty._id,
    studentIds: [],
  };
  requestDocument = {
    _id: new ObjectId(),
    studentId: student._id,
    courseId: course._id,
    status: "pending",
    createdAt: new Date(),
  };
  configureDb();

  const res = response();
  await reviewEnrollmentRequest({
    params: { id: String(requestDocument._id) },
    body: { status: "approved" },
    user: { _id: String(admin._id), role: "admin" },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(insertedNotifications.length, 1);
  assert.equal(String(insertedNotifications[0].recipientId), String(student._id));
  assert.equal(insertedNotifications[0].type, "enrollment_request_reviewed");
  assert.equal(insertedNotifications[0].href, "/dashboard/student#enrollment-requests");
});
