
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const session = require("express-session");
const MongoStore = require("connect-mongo");

const { getDB } = require("./config/db");
const { initializeDatabase } = require("./config/initializeDatabase");

// Routes
const presentationRoutes = require("./routes/presentationRoutes");
const assignmentRoutes = require("./routes/assignmentRoutes");
const authRoutes = require("./routes/authRoutes");
const announcementRoutes = require("./routes/announcementRoutes");
const courseNoteRoutes = require("./routes/courseNoteRoutes");
const adminRoutes = require("./routes/adminRoutes");
const courseRoutes = require("./routes/courseRoutes");
const enrollmentRequestRoutes = require("./routes/enrollmentRequestRoutes");
const notificationRoutes = require("./routes/notificationRoutes");
const classScheduleRoutes = require("./routes/classScheduleRoutes");
const attendanceRoutes = require("./routes/attendanceRoutes");
const gradebookRoutes = require("./routes/gradebookRoutes");
const questionRoutes = require("./routes/questionRoutes");
const quizPaperRoutes = require("./routes/quizPaperRoutes");
const aiRoutes = require("./routes/aiRoutes");

const app = express();

// Production configuration
if (process.env.NODE_ENV === "production") {
  if (!process.env.SESSION_SECRET) {
    throw new Error("SESSION_SECRET is required in production.");
  }

  app.set("trust proxy", 1);
}

// CORS configuration
const allowedOrigins = [
  "https://classmate-client.vercel.app",
  process.env.CLIENT_URL,
].filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(null, false);
    },
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
    credentials: true,
  }),
);

// Body parser
app.use(express.json());

// Connect and initialize indexes once before sessions or API handlers access MongoDB.
app.use(async (req, res, next) => {
  try {
    await initializeDatabase();
    next();
  } catch (error) {
    console.error("Database initialization failed:", error.message);
    res.status(503).json({ message: "Service temporarily unavailable." });
  }
});

// Session configuration
app.use(
  session({
    name: "classmate.sid",
    secret:
      process.env.SESSION_SECRET ||
      "classmate-development-session-secret",
    resave: false,
    saveUninitialized: false,
    store: MongoStore.MongoStore.create({
      mongoUrl: process.env.MONGODB_URI,
      dbName: process.env.DB_NAME,
      collectionName: "sessions",
      ttl: 60 * 60 * 24 * 7,
    }),
    cookie: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite:
        process.env.NODE_ENV === "production" ? "none" : "lax",
      maxAge: 1000 * 60 * 60 * 24 * 7,
    },
  }),
);

// Request origin protection
app.use((req, res, next) => {
  if (!["POST", "PUT", "DELETE", "PATCH"].includes(req.method)) {
    return next();
  }

  const origin = req.get("origin");

  if (!origin) {
    return next();
  }

  if (allowedOrigins.includes(origin)) {
    return next();
  }

  return res.status(403).json({
    message: "Request origin is not allowed.",
  });
});

// API Routes
app.use("/api/assignments", assignmentRoutes);
app.use("/api/presentations", presentationRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/announcements", announcementRoutes);
app.use("/api/course-notes", courseNoteRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/courses", courseRoutes);
app.use("/api/enrollment-requests", enrollmentRequestRoutes);
app.use("/api/notifications", notificationRoutes);

// Faculty Class Schedule API
app.use("/api/class-schedules", classScheduleRoutes);

// Faculty Attendance API
app.use("/api/attendance", attendanceRoutes);
app.use("/api/gradebook", gradebookRoutes);
app.use("/api/questions", questionRoutes);
app.use("/api/quiz-papers", quizPaperRoutes);
app.use("/api/ai", aiRoutes);

// Health check
app.get("/", (req, res) => {
  res.send("Express server is running!");
});

// Database test
app.get("/test-db", async (req, res) => {
  try {
    const db = getDB();

    await db.command({ ping: 1 });

    return res.json({
      message: "MongoDB is working!",
    });
  } catch (error) {
    console.error("Database test failed:", error.message);

    return res.status(500).json({
      message: "Database test failed",
    });
  }
});

module.exports = app;
