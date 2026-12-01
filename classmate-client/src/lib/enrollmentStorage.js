const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001";

const request = async (path, options = {}) => {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });
  let data = {};
  try {
    data = await response.json();
  } catch {}
  if (!response.ok) throw new Error(data.message || "Request failed.");
  return data;
};

export const getAvailableCourses = () =>
  request("/api/enrollment-requests/available-courses");

export const getEnrollmentRequests = () =>
  request("/api/enrollment-requests");

export const getEnrollmentRequest = (id) =>
  request(`/api/enrollment-requests/${encodeURIComponent(id)}`);

export const createEnrollmentRequest = (courseId) =>
  request("/api/enrollment-requests", {
    method: "POST",
    body: JSON.stringify({ courseId }),
  });

export const reviewEnrollmentRequest = (id, status, reviewNote) =>
  request(`/api/enrollment-requests/${encodeURIComponent(id)}/review`, {
    method: "PATCH",
    body: JSON.stringify({ status, reviewNote }),
  });

export const getNotifications = ({ page, limit } = {}) => {
  const query = new URLSearchParams();
  if (page !== undefined) query.set("page", String(page));
  if (limit !== undefined) query.set("limit", String(limit));
  return request(`/api/notifications${query.size ? `?${query}` : ""}`);
};

export const markNotificationRead = (id) =>
  request(`/api/notifications/${encodeURIComponent(id)}/read`, {
    method: "PATCH",
    body: "{}",
  });

export const markAllNotificationsRead = () =>
  request("/api/notifications/read-all", {
    method: "PATCH",
    body: "{}",
  });
