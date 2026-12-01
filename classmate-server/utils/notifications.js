const { ObjectId } = require("mongodb");
const NOTIFICATIONS = "notifications";
const { getDB } = require("../config/db");

const DASHBOARD_PATHS = {
  admin: "/dashboard/admin",
  faculty: "/dashboard/faculty",
  cr: "/dashboard/cr",
  student: "/dashboard/student",
};

const createNotifications = async (
  db,
  { recipientIds, type, eventId, title, message, tab, createdAt = new Date(), session = null },
) => {
  const idsByValue = new Map();
  for (const id of recipientIds || []) {
    if (id && ObjectId.isValid(String(id))) {
      idsByValue.set(String(id), id instanceof ObjectId ? id : new ObjectId(String(id)));
    }
  }
  if (!idsByValue.size) return;

  const options = { projection: { role: 1 } };
  if (session) options.session = session;
  const users = await db.collection("users").find(
    { _id: { $in: [...idsByValue.values()] }, active: { $ne: false } },
    options,
  ).toArray();
  const notifications = db.collection(NOTIFICATIONS);
  const eventKey = `${type}:${String(eventId)}`;

  await Promise.all(users.flatMap((user) => {
    const dashboardPath = DASHBOARD_PATHS[user.role];
    if (!dashboardPath) return [];

    const notification = {
      recipientId: user._id,
      type,
      eventKey,
      title,
      message,
      href: `${dashboardPath}#${tab}`,
      readAt: null,
      createdAt,
    };
    const updateOptions = session ? { upsert: true, session } : { upsert: true };

    return [notifications.updateOne(
      { recipientId: user._id, eventKey },
      { $setOnInsert: notification },
      updateOptions,
    ).catch((error) => {
      if (error?.code !== 11000) throw error;
    })];
  }));
};

const ensureNotificationIndexes = async () => {
  const notifications = getDB().collection(NOTIFICATIONS);
  let indexes = [];
  try {
    indexes = await notifications.listIndexes().toArray();
  } catch (error) {
    if (error?.code !== 26) throw error;
  }
  const legacyUniqueIndex = indexes.find((index) =>
    index.name === "unique_request_notification" &&
    !index.partialFilterExpression,
  );
  if (legacyUniqueIndex) {
    await notifications.dropIndex(legacyUniqueIndex.name);
  }

  await Promise.all([
    notifications.createIndex(
      { recipientId: 1, requestId: 1, type: 1 },
      {
        unique: true,
        partialFilterExpression: { requestId: { $exists: true } },
        name: "unique_request_notification",
      },
    ),
    notifications.createIndex(
      { recipientId: 1, eventKey: 1 },
      {
        unique: true,
        partialFilterExpression: { eventKey: { $type: "string" } },
        name: "unique_notification_event",
      },
    ),
    notifications.createIndex({ recipientId: 1, createdAt: -1 }),
    notifications.createIndex({ recipientId: 1, readAt: 1 }),
  ]);
};

module.exports = { createNotifications, ensureNotificationIndexes };
