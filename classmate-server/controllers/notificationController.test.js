const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const { ObjectId } = require("mongodb");
const dbModule = require("../config/db");

let mockDb;
const originalGetDB = dbModule.getDB;
dbModule.getDB = () => mockDb;

const {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  serializeNotification,
} = require("./notificationController");
const { createNotifications, ensureNotificationIndexes } = require("../utils/notifications");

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

test("notification history paginates and scopes the query and unread count to the session user", async () => {
  const recipientId = new ObjectId();
  const notificationIds = [new ObjectId(), new ObjectId()];
  let findFilter;
  let countFilter;
  let skipValue;
  let limitValue;
  mockDb = {
    collection(name) {
      assert.equal(name, "notifications");
      return {
        find(filter) {
          findFilter = filter;
          return {
            sort() { return this; },
            skip(value) { skipValue = value; return this; },
            limit(value) {
              limitValue = value;
              return this;
            },
            async toArray() {
              return [
                { _id: notificationIds[0], type: "announcement_created", title: "New item", message: "Read this", href: "/dashboard/student#announcements", createdAt: new Date(), readAt: null },
                { _id: notificationIds[1], type: "announcement_created", title: "Another item", message: "Also read this", href: "/dashboard/student#announcements", createdAt: new Date(), readAt: null },
              ];
            },
          };
        },
        async countDocuments(filter) {
          countFilter = filter;
          return 3;
        },
      };
    },
  };

  const res = response();
  await getNotifications({
    query: { page: "2", limit: "1" },
    user: { _id: String(recipientId), role: "student" },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(String(findFilter.recipientId), String(recipientId));
  assert.equal(String(countFilter.recipientId), String(recipientId));
  assert.equal(skipValue, 1);
  assert.equal(limitValue, 2);
  assert.equal(res.body.unreadCount, 3);
  assert.equal(res.body.hasMore, true);
  assert.equal(res.body.notifications.length, 1);
  assert.equal(res.body.notifications[0]._id, String(notificationIds[0]));
  assert.equal(res.body.notifications[0].href, "/dashboard/student#announcements");
});

test("individual read requires ownership and bulk read only updates the authenticated user's items", async () => {
  const recipientId = new ObjectId();
  const notificationId = new ObjectId();
  let updateFilter;
  let updateManyFilter;
  mockDb = {
    collection(name) {
      assert.equal(name, "notifications");
      return {
        async updateOne(filter) {
          updateFilter = filter;
          return { matchedCount: 0 };
        },
        async updateMany(filter) {
          updateManyFilter = filter;
          return { modifiedCount: 2 };
        },
      };
    },
  };

  const res = response();
  await markNotificationRead({
    params: { id: String(notificationId) },
    user: { _id: String(recipientId) },
  }, res);
  assert.equal(res.statusCode, 404);
  assert.equal(String(updateFilter._id), String(notificationId));
  assert.equal(String(updateFilter.recipientId), String(recipientId));

  const allRes = response();
  await markAllNotificationsRead({ user: { _id: String(recipientId) } }, allRes);
  assert.equal(allRes.statusCode, 200);
  assert.equal(allRes.body.modifiedCount, 2);
  assert.equal(String(updateManyFilter.recipientId), String(recipientId));
});

test("notification writer targets only active provided recipients and deduplicates event writes", async () => {
  const studentId = new ObjectId();
  const facultyId = new ObjectId();
  const crId = new ObjectId();
  const adminId = new ObjectId();
  const unrequestedId = new ObjectId();
  const eventId = new ObjectId();
  const stored = [];
  let userFilter;
  mockDb = {
    collection(name) {
      if (name === "users") {
        return {
          find(filter) {
            userFilter = filter;
            return {
              async toArray() {
                return [
                  { _id: studentId, role: "student" },
                  { _id: facultyId, role: "faculty" },
                  { _id: crId, role: "cr" },
                  { _id: adminId, role: "admin" },
                ];
              },
            };
          },
        };
      }
      if (name === "notifications") {
        return {
          async updateOne(filter, update, options) {
            stored.push({ filter, update, options });
          },
        };
      }
      throw new Error(`Unexpected collection: ${name}`);
    },
  };

  await createNotifications(mockDb, {
    recipientIds: [studentId, String(facultyId), crId, adminId, studentId, unrequestedId],
    type: "assignment_created",
    eventId,
    title: "New assignment",
    message: "Assignment available.",
    tab: "assignments",
  });

  assert.deepEqual(userFilter._id.$in.map(String), [
    String(studentId),
    String(facultyId),
    String(crId),
    String(adminId),
    String(unrequestedId),
  ]);
  assert.equal(userFilter.active.$ne, false);
  assert.equal(stored.length, 4);
  assert.equal(stored[0].filter.eventKey, `assignment_created:${eventId}`);
  assert.equal(stored[0].options.upsert, true);
  assert.equal(stored.find((item) => String(item.filter.recipientId) === String(studentId)).update.$setOnInsert.href, "/dashboard/student#assignments");
  assert.equal(stored.find((item) => String(item.filter.recipientId) === String(facultyId)).update.$setOnInsert.href, "/dashboard/faculty#assignments");
  assert.equal(stored.find((item) => String(item.filter.recipientId) === String(crId)).update.$setOnInsert.href, "/dashboard/cr#assignments");
  assert.equal(stored.find((item) => String(item.filter.recipientId) === String(adminId)).update.$setOnInsert.href, "/dashboard/admin#assignments");
});

test("notification indexes migrate enrollment uniqueness and cover new event idempotency", async () => {
  const dropped = [];
  const indexes = [];
  const notifications = {
    listIndexes: () => ({
      toArray: async () => [
        { name: "_id_", key: { _id: 1 } },
        { name: "unique_request_notification", key: { recipientId: 1, requestId: 1, type: 1 }, unique: true },
      ],
    }),
    async dropIndex(name) { dropped.push(name); },
    async createIndex(key, options) { indexes.push({ key, options }); },
  };
  mockDb = { collection: () => notifications };

  await ensureNotificationIndexes();

  assert.deepEqual(dropped, ["unique_request_notification"]);
  assert.equal(indexes.length, 4);
  assert.equal(indexes[0].options.unique, true);
  assert.deepEqual(indexes[0].options.partialFilterExpression, { requestId: { $exists: true } });
  assert.equal(indexes[1].options.unique, true);
  assert.deepEqual(indexes[1].options.partialFilterExpression, { eventKey: { $type: "string" } });
});

test("stored hrefs are restricted to dashboard paths and legacy records get role-specific links", () => {
  const notification = {
    _id: new ObjectId(),
    type: "enrollment_request_reviewed",
    title: "Enrollment decision",
    message: "Your request was reviewed.",
    href: "https://example.test/",
  };

  const studentNotification = serializeNotification(notification, "student");
  assert.equal(studentNotification.href, "/dashboard/student#enrollment-requests");
  assert.equal(serializeNotification({ ...notification, type: "unknown" }, "student").href, null);
});
