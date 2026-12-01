const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");

const DASHBOARD_PATHS = {
  admin: "/dashboard/admin",
  faculty: "/dashboard/faculty",
  cr: "/dashboard/cr",
  student: "/dashboard/student",
};

const LEGACY_TABS = {
  enrollment_request_submitted: { role: "admin", tab: "enrollment-requests" },
  enrollment_request_reviewed: { role: "student", tab: "enrollment-requests" },
};

const serializeNotification = (notification, role) => {
  const legacyDestination = LEGACY_TABS[notification.type];
  const fallbackPath = legacyDestination && role === legacyDestination.role
    ? `${DASHBOARD_PATHS[role]}#${legacyDestination.tab}`
    : null;
  const href = typeof notification.href === "string" &&
      notification.href.startsWith("/dashboard/") &&
      !notification.href.startsWith("//")
    ? notification.href
    : fallbackPath;

  return {
    _id: String(notification._id),
    type: notification.type,
    title: notification.title,
    message: notification.message,
    href,
    requestId: notification.requestId ? String(notification.requestId) : null,
    courseId: notification.courseId ? String(notification.courseId) : null,
    readAt: notification.readAt || null,
    createdAt: notification.createdAt || null,
  };
};

const getNotifications = async (req, res) => {
  const page = Number(req.query.page ?? 1);
  const requestedLimit = Number(req.query.limit ?? 30);
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 100000 ||
    !Number.isSafeInteger(requestedLimit) ||
    requestedLimit < 1
  ) {
    return res.status(400).json({ message: "Page and limit must be positive integers." });
  }

  const limit = Math.min(requestedLimit, 50);
  try {
    const recipientId = new ObjectId(req.user._id);
    const collection = getDB().collection("notifications");
    const [pageItems, unreadCount] = await Promise.all([
      collection.find({ recipientId })
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit + 1)
        .toArray(),
      collection.countDocuments({
        recipientId,
        $or: [{ readAt: null }, { readAt: { $exists: false } }],
      }),
    ]);
    const hasMore = pageItems.length > limit;
    const notifications = pageItems.slice(0, limit);
    res.status(200).json({
      unreadCount,
      page,
      pageSize: limit,
      hasMore,
      notifications: notifications.map((notification) =>
        serializeNotification(notification, req.user.role)),
    });
  } catch (error) {
    console.error("Get notifications error:", error);
    res.status(500).json({ message: "Failed to fetch notifications." });
  }
};

const markAllNotificationsRead = async (req, res) => {
  try {
    const result = await getDB().collection("notifications").updateMany(
      {
        recipientId: new ObjectId(req.user._id),
        $or: [{ readAt: null }, { readAt: { $exists: false } }],
      },
      { $set: { readAt: new Date() } },
    );
    res.status(200).json({
      message: "All notifications marked as read.",
      modifiedCount: result.modifiedCount,
    });
  } catch (error) {
    console.error("Mark all notifications read error:", error);
    res.status(500).json({ message: "Failed to update notifications." });
  }
};

const markNotificationRead = async (req, res) => {
  if (!ObjectId.isValid(req.params.id)) return res.status(400).json({ message: "Invalid notification ID." });
  try {
    const result = await getDB().collection("notifications").updateOne(
      { _id: new ObjectId(req.params.id), recipientId: new ObjectId(req.user._id) },
      { $set: { readAt: new Date() } },
    );
    if (!result.matchedCount) return res.status(404).json({ message: "Notification not found." });
    res.status(200).json({ message: "Notification marked as read." });
  } catch (error) {
    console.error("Mark notification read error:", error);
    res.status(500).json({ message: "Failed to update notification." });
  }
};

module.exports = {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  serializeNotification,
};
