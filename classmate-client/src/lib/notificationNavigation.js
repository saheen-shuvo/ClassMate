const NOTIFICATION_TABS = {
  enrollment_request_submitted: "enrollment-requests",
  enrollment_request_reviewed: "enrollment-requests",
  announcement_created: "announcements",
  assignment_created: "assignments",
  course_note_uploaded: "notes",
  quiz_paper_approved: "quizzes",
  quiz_paper_rejected: "quizzes",
  attendance_finalized: "attendance",
  results_published: "gradebook",
};

export const notificationTabForType = (type) => NOTIFICATION_TABS[type] || null;
