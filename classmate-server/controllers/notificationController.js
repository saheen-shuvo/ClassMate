const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");

const getNotifications = async (req, res) => {
  try {
    const recipientId = new ObjectId(req.user._id);
    const collection = getDB().collection("notifications");
    const [notifications, unreadCount] = await Promise.all([
      collection.find({ recipientId }).sort({ createdAt: -1 }).limit(30).toArray(),
      collection.countDocuments({ recipientId, readAt: null }),
    ]);
    res.status(200).json({
      unreadCount,
      notifications: notifications.map((notification) => ({
        ...notification,
        _id: String(notification._id),
        requestId: String(notification.requestId),
        courseId: String(notification.courseId),
      })),
    });
  } catch (error) {
    console.error("Get notifications error:", error);
    res.status(500).json({ message: "Failed to fetch notifications." });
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

module.exports = { getNotifications, markNotificationRead };
