const { createHash, randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");
const { createNotifications } = require("../utils/notifications");
const { UPLOAD_DIRECTORY } = require("../middleware/quizPaperUpload");
const {
  canReadLinkedCourse,
  courseIdsForUser,
  getLinkedCourse,
} = require("../utils/courseAccess");
const { indexQuizPaper, removeDocumentChunks } = require("../utils/aiKnowledge");

const UPLOADS = "quizPaperUploads";
const CREDITS = "contributorCredits";
const OBJECT_ID_PATTERN = /^[0-9a-f]{24}$/i;
const ALLOWED_STATUSES = ["pending", "approved", "rejected"];
const BASE_CREDIT_POINTS = 20;
const COURSE_FIRST_BONUS_POINTS = 10;

const validId = (value) => typeof value === "string" && OBJECT_ID_PATTERN.test(value);
const toObjectId = (value) => new ObjectId(String(value));

const ensureQuizPaperIndexes = async () => {
  const db = getDB();
  await Promise.all([
    db.collection(UPLOADS).createIndex({ courseId: 1, semesterKey: 1, status: 1, createdAt: -1 }),
    db.collection(UPLOADS).createIndex({ "uploadedBy._id": 1, status: 1, createdAt: -1 }),
    db.collection(UPLOADS).createIndex(
      { courseId: 1, semesterKey: 1, fileHash: 1 },
      {
        unique: true,
        partialFilterExpression: { status: { $in: ["pending", "approved"] } },
      },
    ),
    db.collection(CREDITS).createIndex({ uploadId: 1, awardType: 1 }, { unique: true }),
    db.collection(CREDITS).createIndex(
      { courseId: 1, semesterKey: 1 },
      { unique: true, partialFilterExpression: { awardType: "course_semester_first" } },
    ),
    db.collection(CREDITS).createIndex({ userId: 1, createdAt: -1 }),
  ]);
};

const validatePaperMetadata = (body = {}) => {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Paper details must be an object." };
  }
  const courseId = typeof body.courseId === "string" && validId(body.courseId)
    ? new ObjectId(body.courseId)
    : null;
  const semester = typeof body.semester === "string" ? body.semester.trim() : "";
  const facultyName = typeof body.facultyName === "string" ? body.facultyName.trim() : "";
  const quizTitle = body.quizTitle === undefined || body.quizTitle === ""
    ? ""
    : typeof body.quizTitle === "string"
      ? body.quizTitle.trim()
      : null;
  const academicYear = typeof body.academicYear === "string" ? body.academicYear.trim() : "";

  if (!courseId) return { error: "Select a valid course." };
  if (!semester || semester.length > 100) return { error: "Semester is required and must be 100 characters or fewer." };
  if (!facultyName || facultyName.length > 160) return { error: "Faculty name is required and must be 160 characters or fewer." };
  if (quizTitle === null || quizTitle.length > 160) return { error: "Quiz title must be text no longer than 160 characters." };
  if (!academicYear || academicYear.length > 40) return { error: "Academic year is required and must be 40 characters or fewer." };

  const semesterKey = semester.toLocaleLowerCase().replace(/\s+/g, " ");
  return { details: { courseId, semester, semesterKey, facultyName, quizTitle, academicYear } };
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const sanitizeFileName = (name) =>
  path.basename(String(name || "").replaceAll("\\", "/"))
    .replace(/[\u0000-\u001f\u007f]/g, "_")
    .slice(0, 255) || "quiz-paper.pdf";

const validStoredFilePath = (paper) => {
  if (typeof paper.storedFileName !== "string" || !/^[0-9a-f-]{36}\.pdf$/i.test(paper.storedFileName)) {
    return null;
  }
  const filePath = path.resolve(UPLOAD_DIRECTORY, paper.storedFileName);
  return path.dirname(filePath) === UPLOAD_DIRECTORY ? filePath : null;
};

const removeUploadedFile = async (file) => {
  if (!file?.path) return;
  try {
    await fs.unlink(file.path);
  } catch (error) {
    if (error.code !== "ENOENT") console.error("Remove failed quiz paper upload error:", error);
  }
};

const hasPdfSignature = async (filePath) => {
  const handle = await fs.open(filePath, "r");
  try {
    const header = Buffer.alloc(5);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    if (bytesRead !== 5 || header.toString("ascii") !== "%PDF-") return false;
    const { size } = await handle.stat();
    if (size < 10) return false;
    const tail = Buffer.alloc(Math.min(size, 2048));
    const { bytesRead: tailBytes } = await handle.read(tail, 0, tail.length, size - tail.length);
    return tailBytes > 0 && tail.toString("ascii", 0, tailBytes).includes("%%EOF");
  } finally {
    await handle.close();
  }
};

const serializePaper = (paper) => ({
  id: String(paper._id),
  courseId: String(paper.courseId),
  courseCode: paper.courseCode || "",
  courseTitle: paper.courseTitle || "",
  semester: paper.semester,
  facultyName: paper.facultyName,
  quizTitle: paper.quizTitle || "",
  academicYear: paper.academicYear,
  originalFileName: paper.originalFileName,
  fileSize: paper.fileSize,
  mimeType: paper.mimeType,
  downloadCount: paper.downloadCount || 0,
  status: paper.status,
  rejectionReason: paper.rejectionReason || "",
  uploadedBy: paper.uploadedBy
    ? {
        id: String(paper.uploadedBy._id),
        name: paper.uploadedBy.name || "",
        role: paper.uploadedBy.role || "",
      }
    : null,
  createdAt: paper.createdAt,
  updatedAt: paper.updatedAt,
  fileUrl: `/api/quiz-papers/${paper._id}/file`,
  downloadUrl: `/api/quiz-papers/${paper._id}/download`,
});

const getPaperAccess = async (db, paper, user) => {
  if (user.role === "admin") return true;
  if (String(paper.uploadedBy?._id) === String(user._id)) return paper.status !== "removed";
  if (paper.status !== "approved") return false;
  const course = await getLinkedCourse(db, paper.courseId);
  return canReadLinkedCourse(course, user);
};

const getQuizPapers = async (req, res) => {
  try {
    const db = getDB();
    const user = req.user;
    const clauses = [{ status: { $ne: "removed" } }];

    if (user.role !== "admin") {
      const courseIds = await courseIdsForUser(db, user);
      clauses.push({
        $or: [
          { courseId: { $in: courseIds || [] }, status: "approved" },
          { "uploadedBy._id": toObjectId(user._id) },
        ],
      });
    }
    if (req.query.courseId !== undefined) {
      if (!validId(req.query.courseId)) return res.status(400).json({ message: "Invalid course ID." });
      const course = await getLinkedCourse(db, req.query.courseId);
      if (!course) return res.status(404).json({ message: "Course not found." });
      if (user.role !== "admin" && !canReadLinkedCourse(course, user)) {
        return res.status(403).json({ message: "You are not a member of this course." });
      }
      clauses.push({ courseId: toObjectId(req.query.courseId) });
    }
    if (req.query.semester !== undefined) {
      if (typeof req.query.semester !== "string" || req.query.semester.trim().length > 100) {
        return res.status(400).json({ message: "Invalid semester filter." });
      }
      clauses.push({ semesterKey: req.query.semester.trim().toLocaleLowerCase().replace(/\s+/g, " ") });
    }
    if (req.query.status !== undefined) {
      if (!ALLOWED_STATUSES.includes(req.query.status)) return res.status(400).json({ message: "Invalid upload status filter." });
      clauses.push({ status: req.query.status });
    }
    if (req.query.search !== undefined) {
      if (typeof req.query.search !== "string" || req.query.search.trim().length > 120) {
        return res.status(400).json({ message: "Search must be 120 characters or fewer." });
      }
      const search = new RegExp(escapeRegex(req.query.search.trim()), "i");
      clauses.push({
        $or: [
          { courseCode: search },
          { courseTitle: search },
          { facultyName: search },
          { semester: search },
          { quizTitle: search },
          { academicYear: search },
        ],
      });
    }
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 30);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      return res.status(400).json({ message: "Page must be positive and limit must be between 1 and 100." });
    }

    const filter = clauses.length === 1 ? clauses[0] : { $and: clauses };
    const [papers, total] = await Promise.all([
      db.collection(UPLOADS).find(filter).sort({ createdAt: -1 })
        .skip((page - 1) * limit).limit(limit).toArray(),
      db.collection(UPLOADS).countDocuments(filter),
    ]);
    return res.status(200).json({
      papers: papers.map(serializePaper),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("Get quiz papers error:", error);
    return res.status(500).json({ message: "Failed to fetch quiz papers." });
  }
};

const createQuizPaper = async (req, res) => {
  if (!req.file) return res.status(400).json({ message: "A PDF file is required." });
  const parsed = validatePaperMetadata(req.body);
  if (parsed.error) {
    await removeUploadedFile(req.file);
    return res.status(400).json({ message: parsed.error });
  }

  let inserted = false;
  try {
    const db = getDB();
    const course = await getLinkedCourse(db, parsed.details.courseId);
    if (!course) {
      await removeUploadedFile(req.file);
      return res.status(404).json({ message: "Course not found." });
    }
    if (!canReadLinkedCourse(course, req.user)) {
      await removeUploadedFile(req.file);
      return res.status(403).json({ message: "You are not authorized to upload for this course." });
    }
    if (!(await hasPdfSignature(req.file.path))) {
      await removeUploadedFile(req.file);
      return res.status(400).json({ message: "The uploaded file is not a valid PDF." });
    }

    const fileBuffer = await fs.readFile(req.file.path);
    const fileHash = createHash("sha256").update(fileBuffer).digest("hex");
    const now = new Date();
    const paper = {
      ...parsed.details,
      courseCode: course.courseCode || "",
      courseTitle: course.title || "",
      originalFileName: sanitizeFileName(req.file.originalname),
      storedFileName: req.file.filename,
      fileSize: req.file.size,
      mimeType: "application/pdf",
      fileHash,
      downloadCount: 0,
      status: "pending",
      creditState: "none",
      uploadedBy: {
        _id: toObjectId(req.user._id),
        name: req.user.name || "",
        role: req.user.role,
      },
      createdAt: now,
      updatedAt: now,
    };
    const result = await db.collection(UPLOADS).insertOne(paper);
    inserted = true;
    return res.status(201).json({
      message: "Quiz paper uploaded and submitted for approval.",
      paper: serializePaper({ ...paper, _id: result.insertedId }),
    });
  } catch (error) {
    if (!inserted) await removeUploadedFile(req.file);
    if (error.code === 11000) return res.status(409).json({ message: "This PDF has already been uploaded for this course and semester." });
    console.error("Create quiz paper error:", error);
    return res.status(500).json({ message: "Failed to save quiz paper." });
  }
};

const insertCreditOnce = async (db, credit) => {
  try {
    await db.collection(CREDITS).insertOne(credit);
    return true;
  } catch (error) {
    if (error.code === 11000) return false;
    throw error;
  }
};

const awardCreditsForUpload = async (uploadId) => {
  const db = getDB();
  const uploads = db.collection(UPLOADS);
  const operationId = randomUUID();
  const now = new Date();
  const staleBefore = new Date(now.getTime() - 60000);
  const claim = await uploads.updateOne(
    {
      _id: uploadId,
      status: "approved",
      $or: [
        { creditState: "pending" },
        { creditState: "awarding", creditOperationAt: { $lte: staleBefore } },
      ],
    },
    { $set: { creditState: "awarding", creditOperationId: operationId, creditOperationAt: now } },
  );
  if (!claim.modifiedCount) return false;

  const paper = await uploads.findOne({ _id: uploadId, status: "approved", creditOperationId: operationId });
  if (!paper) return false;
  const userId = toObjectId(paper.uploadedBy._id);
  const common = {
    uploadId,
    userId,
    courseId: paper.courseId,
    semester: paper.semester,
    semesterKey: paper.semesterKey,
    userNameSnapshot: paper.uploadedBy.name || "",
    userRoleSnapshot: paper.uploadedBy.role || "",
    createdAt: now,
  };
  await insertCreditOnce(db, {
    ...common,
    points: BASE_CREDIT_POINTS,
    awardType: "approved_upload",
    description: "Approved quiz paper upload",
  });
  await insertCreditOnce(db, {
    ...common,
    points: COURSE_FIRST_BONUS_POINTS,
    awardType: "course_semester_first",
    description: "First approved contribution for this course and semester",
  });
  await uploads.updateOne(
    { _id: uploadId, status: "approved", creditState: "awarding", creditOperationId: operationId },
    {
      $set: { creditState: "awarded", creditAwardedAt: now },
      $unset: { creditOperationId: "", creditOperationAt: "" },
    },
  );
  return true;
};

const reverseCreditsForRemovedUpload = async (paper) => {
  const db = getDB();
  const credits = await db.collection(CREDITS).find({
    uploadId: paper._id,
    points: { $gt: 0 },
  }).toArray();
  for (const source of credits) {
    await insertCreditOnce(db, {
      uploadId: paper._id,
      userId: source.userId,
      courseId: source.courseId,
      semester: source.semester,
      semesterKey: source.semesterKey,
      userNameSnapshot: source.userNameSnapshot,
      userRoleSnapshot: source.userRoleSnapshot,
      points: -source.points,
      awardType: `reversal:${source._id}`,
      description: `Reversal of ${source.awardType} award`,
      sourceCreditId: source._id,
      createdAt: new Date(),
    });
  }
  await db.collection(UPLOADS).updateOne(
    { _id: paper._id, status: "removed", creditState: "reversing" },
    { $set: { creditState: "reversed", creditsReversedAt: new Date() } },
  );
};

const cleanupRemovedPaperFile = async (paper) => {
  const filePath = validStoredFilePath(paper);
  if (filePath) {
    try {
      await fs.unlink(filePath);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  await getDB().collection(UPLOADS).updateOne(
    { _id: paper._id, status: "removed", fileRemovedAt: { $exists: false } },
    { $set: { fileRemovedAt: new Date() } },
  );
};

const reconcilePaperCredits = async () => {
  const db = getDB();
  const now = new Date();
  const staleBefore = new Date(now.getTime() - 60000);
  const pending = await db.collection(UPLOADS).find({
    $or: [
      { status: "approved", creditState: "pending" },
      { status: "approved", creditState: "awarding", creditOperationAt: { $lte: staleBefore } },
      { status: "removed", fileRemovedAt: { $exists: false } },
    ],
  }).limit(100).toArray();
  for (const paper of pending) {
    if (paper.status === "approved") await awardCreditsForUpload(paper._id);
    else {
      if (paper.creditState === "reversing") await reverseCreditsForRemovedUpload(paper);
      await cleanupRemovedPaperFile(paper);
    }
  }
};

const startQuizPaperCreditWorker = (intervalMs = 30000) => {
  const run = () => {
    void reconcilePaperCredits().catch((error) => {
      console.error("Reconcile quiz paper credits error:", error);
    });
  };
  const timer = setInterval(run, intervalMs);
  timer.unref();
  run();
  return timer;
};

const moderateQuizPaper = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: "Invalid quiz paper ID." });
  const status = req.body?.status;
  const rejectionReason = req.body?.rejectionReason === undefined ? "" : req.body.rejectionReason;
  if (!["approved", "rejected"].includes(status)) return res.status(400).json({ message: "Status must be approved or rejected." });
  if (typeof rejectionReason !== "string" || rejectionReason.trim().length > 1000) {
    return res.status(400).json({ message: "Rejection reason must be text no longer than 1000 characters." });
  }

  try {
    const db = getDB();
    const paperId = toObjectId(req.params.id);
    const pendingPaper = await db.collection(UPLOADS).findOne(
      { _id: paperId, status: "pending" },
      { projection: { uploadedBy: 1 } },
    );
    if (!pendingPaper) return res.status(404).json({ message: "Pending quiz paper not found." });
    const now = new Date();
    const update = {
      status,
      rejectionReason: status === "rejected" ? rejectionReason.trim() : "",
      reviewedBy: toObjectId(req.user._id),
      reviewedAt: now,
      updatedAt: now,
      creditState: status === "approved" ? "pending" : "none",
    };
    const result = await db.collection(UPLOADS).updateOne(
      { _id: paperId, status: "pending" },
      { $set: update },
    );
    if (!result.modifiedCount) return res.status(404).json({ message: "Pending quiz paper not found." });
    let aiIndexingFailed = false;
    if (status === "approved") {
      try {
        const reviewedPaper = await db.collection(UPLOADS).findOne({ _id: paperId });
        aiIndexingFailed = !(await indexQuizPaper(db, reviewedPaper));
      } catch (error) {
        console.error("Index moderated quiz paper for AI error:", error.message);
        aiIndexingFailed = true;
      }
    }
    let notificationFailed = false;
    try {
      await createNotifications(db, {
        recipientIds: [pendingPaper.uploadedBy?._id],
        type: `quiz_paper_${status}`,
        eventId: paperId,
        title: `Quiz paper ${status}`,
        message: status === "approved"
          ? "Your quiz paper upload was approved and is now available in the library."
          : "Your quiz paper upload was rejected. Review its status in your Quiz Bank uploads.",
        tab: "quizzes",
        createdAt: now,
      });
    } catch (error) {
      console.error("Create quiz paper moderation notification error:", error);
      notificationFailed = true;
    }
    if (status === "approved") {
      try {
        await awardCreditsForUpload(toObjectId(req.params.id));
      } catch (error) {
        console.error("Award quiz paper credits error:", error);
        return res.status(500).json({ message: "Paper approved, but credit processing is pending and will be retried." });
      }
    }
    return res.status(200).json({
      message: notificationFailed
        ? `Quiz paper ${status}, but the uploader could not be notified.${aiIndexingFailed ? " Its PDF could not be indexed for the AI assistant." : ""}`
        : `Quiz paper ${status}.${aiIndexingFailed ? " Its PDF could not be indexed for the AI assistant." : ""}`,
      notificationFailed,
      aiIndexingFailed,
    });
  } catch (error) {
    console.error("Moderate quiz paper error:", error);
    return res.status(500).json({ message: "Failed to review quiz paper." });
  }
};

const getLeaderboard = async (req, res) => {
  const period = req.query.period || "overall";
  if (!["overall", "monthly"].includes(period)) {
    return res.status(400).json({ message: "Period must be overall or monthly." });
  }
  try {
    const db = getDB();
    const firstOfMonth = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
    const buildRows = async (monthly) => {
      const match = monthly ? { createdAt: { $gte: firstOfMonth } } : {};
      return db.collection(CREDITS).aggregate([
        { $match: match },
        {
          $group: {
            _id: "$userId",
            points: { $sum: "$points" },
            name: { $max: "$userNameSnapshot" },
            role: { $max: "$userRoleSnapshot" },
          },
        },
        { $match: { points: { $gt: 0 } } },
        { $sort: { points: -1, _id: 1 } },
      ]).toArray();
    };
    const [ranked, monthlyRanked, approvedCounts] = await Promise.all([
      buildRows(period === "monthly"),
      period === "monthly" ? Promise.resolve(null) : buildRows(true),
      db.collection(UPLOADS).aggregate([
        { $match: { status: "approved" } },
        { $group: { _id: "$uploadedBy._id", count: { $sum: 1 } } },
      ]).toArray(),
    ]);
    const countByUser = new Map(approvedCounts.map((item) => [String(item._id), item.count]));
    const monthlyTopId = period === "monthly"
      ? String(ranked[0]?._id || "")
      : String(monthlyRanked?.[0]?._id || "");
    const leaderboard = ranked.map((person, index) => {
      const approvedUploadCount = countByUser.get(String(person._id)) || 0;
      const badges = [];
      if (approvedUploadCount >= 1) badges.push("First Contributor");
      if (approvedUploadCount >= 5) badges.push("Knowledge Sharer");
      if (approvedUploadCount >= 15) badges.push("Academic Hero");
      if (String(person._id) === monthlyTopId) badges.push("Top Contributor");
      return {
        rank: index + 1,
        userId: String(person._id),
        name: person.name || "Contributor",
        role: person.role || "",
        points: person.points,
        approvedUploadCount,
        badges,
      };
    });
    return res.status(200).json({ period, leaderboard });
  } catch (error) {
    console.error("Get quiz paper leaderboard error:", error);
    return res.status(500).json({ message: "Failed to fetch contributor leaderboard." });
  }
};

const getFile = async (req, res, download = false) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: "Invalid quiz paper ID." });
  try {
    const db = getDB();
    const id = toObjectId(req.params.id);
    const paper = await db.collection(UPLOADS).findOne({ _id: id });
    if (!paper || paper.status === "removed") return res.status(404).json({ message: "Quiz paper not found." });
    if (!(await getPaperAccess(db, paper, req.user))) {
      return res.status(403).json({ message: "You do not have access to this quiz paper." });
    }
    const filePath = validStoredFilePath(paper);
    if (!filePath) return res.status(404).json({ message: "Quiz paper PDF not found." });
    try {
      await fs.access(filePath);
    } catch (error) {
      if (error.code === "ENOENT") return res.status(404).json({ message: "Quiz paper PDF not found." });
      throw error;
    }
    if (download) {
      await db.collection(UPLOADS).updateOne(
        { _id: id, status: paper.status },
        { $inc: { downloadCount: 1 } },
      );
    }
    const safeName = sanitizeFileName(paper.originalFileName);
    const fallbackName = safeName.replace(/[^\x20-\x7e]|["\\;]/g, "_");
    const encodedName = encodeURIComponent(safeName).replace(
      /['()*]/g,
      (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
    );
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Security-Policy", "sandbox");
    res.setHeader(
      "Content-Disposition",
      `${download ? "attachment" : "inline"}; filename="${fallbackName}"; filename*=UTF-8''${encodedName}`,
    );
    return res.sendFile(filePath, (error) => {
      if (!error || res.headersSent) return;
      if (error.code === "ENOENT") return res.status(404).json({ message: "Quiz paper PDF not found." });
      console.error("Serve quiz paper PDF error:", error);
      return res.status(500).json({ message: "Failed to open quiz paper PDF." });
    });
  } catch (error) {
    console.error("Get quiz paper PDF error:", error);
    return res.status(500).json({ message: "Failed to open quiz paper PDF." });
  }
};

const serveQuizPaperPreview = (req, res) => getFile(req, res, false);
const downloadQuizPaper = (req, res) => getFile(req, res, true);

const deleteQuizPaper = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: "Invalid quiz paper ID." });
  try {
    const db = getDB();
    const id = toObjectId(req.params.id);
    const paper = await db.collection(UPLOADS).findOne({ _id: id });
    if (!paper || paper.status === "removed") return res.status(404).json({ message: "Quiz paper not found." });
    const isAdmin = req.user.role === "admin";
    const isOwner = String(paper.uploadedBy?._id) === String(req.user._id);
    if (!isAdmin && (!isOwner || !["pending", "rejected"].includes(paper.status))) {
      return res.status(403).json({ message: "You may delete only your own pending or rejected uploads." });
    }
    if (paper.creditState === "awarding") {
      return res.status(409).json({ message: "Credit processing is underway. Retry removal after it finishes." });
    }
    await removeDocumentChunks(db, "quizPaper", paper._id);
    const creditState = paper.status === "approved" && paper.creditState === "awarded"
      ? "reversing"
      : "none";
    const result = await db.collection(UPLOADS).updateOne(
      { _id: id, status: paper.status, creditState: { $ne: "awarding" } },
      { $set: { status: "removed", creditState, removedAt: new Date(), updatedAt: new Date() } },
    );
    if (!result.modifiedCount) return res.status(409).json({ message: "Quiz paper changed while it was being removed." });
    const removed = { ...paper, status: "removed", creditState };
    if (creditState === "reversing") await reverseCreditsForRemovedUpload(removed);
    await cleanupRemovedPaperFile(removed);
    return res.status(200).json({ message: "Quiz paper removed." });
  } catch (error) {
    console.error("Delete quiz paper error:", error);
    return res.status(500).json({ message: "Quiz paper was removed from the library, but cleanup did not finish." });
  }
};

module.exports = {
  awardCreditsForUpload,
  createQuizPaper,
  deleteQuizPaper,
  downloadQuizPaper,
  ensureQuizPaperIndexes,
  getLeaderboard,
  getQuizPapers,
  hasPdfSignature,
  moderateQuizPaper,
  reconcilePaperCredits,
  serveQuizPaperPreview,
  startQuizPaperCreditWorker,
  validatePaperMetadata,
  validStoredFilePath,
};
