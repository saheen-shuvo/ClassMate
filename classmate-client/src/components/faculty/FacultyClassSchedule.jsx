
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  Clock,
  MapPin,
  Plus,
  Pencil,
  Trash2,
  RefreshCw,
  BookOpen,
  X,
  GraduationCap,
} from "lucide-react";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001";

const EMPTY_FORM = {
  courseId: "",
  date: "",
  startTime: "",
  endTime: "",
  room: "",
  topic: "",
  classType: "Lecture",
  notes: "",
};

function getLocalDate() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDate(dateString) {
  if (!dateString) return "Date not set";

  return new Date(`${dateString}T00:00:00`).toLocaleDateString(
    "en-US",
    {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    },
  );
}

function formatTime(time) {
  if (!time) return "";
  const [hours, minutes] = time.split(":");
  const date = new Date();
  date.setHours(Number(hours), Number(minutes), 0, 0);

  return date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function FacultyClassSchedule({ courses = [] }) {
  const [schedules, setSchedules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [filterDate, setFilterDate] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);

  const fetchSchedules = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const response = await fetch(`${API_URL}/api/class-schedules`, {
        credentials: "include",
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || "Failed to load class schedules.");
      }

      const items = Array.isArray(data)
        ? data
        : Array.isArray(data.schedules)
          ? data.schedules
          : [];

      setSchedules(items);
    } catch (err) {
      console.error("Fetch class schedules error:", err);
      setError(err.message || "Could not load class schedules.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSchedules();
  }, [fetchSchedules]);

  const sortedSchedules = useMemo(() => {
    return [...schedules]
      .filter((item) => !filterDate || item.date === filterDate)
      .sort((a, b) => {
        const dateCompare = (a.date || "").localeCompare(b.date || "");
        if (dateCompare !== 0) return dateCompare;
        return (a.startTime || "").localeCompare(b.startTime || "");
      });
  }, [schedules, filterDate]);

  const todayCount = schedules.filter(
    (item) => item.date === getLocalDate(),
  ).length;

  const openCreateModal = () => {
    setEditingId(null);
    setError("");
    setSuccess("");
    setForm({
      ...EMPTY_FORM,
      courseId: courses[0]?._id || "",
      date: getLocalDate(),
    });
    setModalOpen(true);
  };

  const openEditModal = (schedule) => {
    setEditingId(schedule._id);
    setError("");
    setSuccess("");
    setForm({
      courseId: schedule.courseId || "",
      date: schedule.date || "",
      startTime: schedule.startTime || "",
      endTime: schedule.endTime || "",
      room: schedule.room || "",
      topic: schedule.topic || "",
      classType: schedule.classType || "Lecture",
      notes: schedule.notes || "",
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    if (saving) return;
    setModalOpen(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
    setError("");
  };

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setSuccess("");

    if (!form.courseId) {
      setError("Please select an assigned course.");
      return;
    }

    if (!form.date || !form.startTime || !form.endTime || !form.room.trim()) {
      setError("Please fill in the required fields.");
      return;
    }

    if (form.startTime >= form.endTime) {
      setError("End time must be later than start time.");
      return;
    }

    const selectedCourse = courses.find(
      (course) => course._id === form.courseId,
    );

    if (!selectedCourse) {
      setError("Selected course is not available in your assigned courses.");
      return;
    }

    const payload = {
      ...form,
      room: form.room.trim(),
      topic: form.topic.trim(),
      notes: form.notes.trim(),
    };

    try {
      setSaving(true);

      const url = editingId
        ? `${API_URL}/api/class-schedules/${editingId}`
        : `${API_URL}/api/class-schedules`;

      const response = await fetch(url, {
        method: editingId ? "PUT" : "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          data.message || "Unable to save the class schedule.",
        );
      }

      setModalOpen(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
      setSuccess(
        editingId
          ? "Class schedule updated successfully."
          : "Class schedule created successfully.",
      );

      await fetchSchedules();
    } catch (err) {
      console.error("Save class schedule error:", err);
      setError(err.message || "Something went wrong.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (schedule) => {
    const confirmed = window.confirm(
      `Delete the schedule for ${schedule.courseCode || "this course"} on ${schedule.date}?`,
    );

    if (!confirmed) return;

    try {
      setError("");
      setSuccess("");

      const response = await fetch(
        `${API_URL}/api/class-schedules/${schedule._id}`,
        {
          method: "DELETE",
          credentials: "include",
        },
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || "Failed to delete schedule.");
      }

      setSuccess("Class schedule deleted successfully.");
      await fetchSchedules();
    } catch (err) {
      console.error("Delete class schedule error:", err);
      setError(err.message || "Could not delete this schedule.");
    }
  };

  return (
    <section className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <CalendarDays size={22} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Class Schedule Management
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Create and manage your assigned course schedules.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={fetchSchedules}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            disabled={courses.length === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus size={15} />
            Add Class Schedule
          </button>
        </div>
      </div>

      {/* Status messages */}
      {error && !modalOpen && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
        >
          {error}
        </div>
      )}

      {success && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-700"
        >
          {success}
        </div>
      )}

      {/* Summary cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500">
              Total Schedules
            </p>
            <CalendarDays size={19} className="text-blue-600" />
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">
            {schedules.length.toString().padStart(2, "0")}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            All scheduled classes
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500">
              Today&apos;s Classes
            </p>
            <Clock size={19} className="text-emerald-600" />
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">
            {todayCount.toString().padStart(2, "0")}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            Classes scheduled for today
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500">
              Assigned Courses
            </p>
            <BookOpen size={19} className="text-violet-600" />
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">
            {courses.length.toString().padStart(2, "0")}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            Available for scheduling
          </p>
        </div>
      </div>

      {/* Schedule list */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center">
          <div>
            <h3 className="font-bold text-slate-900">Your Class Schedules</h3>
            <p className="mt-1 text-xs text-slate-500">
              View, update or remove your scheduled classes.
            </p>
          </div>

          <input
            type="date"
            value={filterDate}
            onChange={(event) => setFilterDate(event.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-600 outline-none focus:border-blue-400"
            aria-label="Filter schedules by date"
          />
        </div>

        {loading ? (
          <div className="space-y-3 p-5">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-24 animate-pulse rounded-xl bg-slate-100"
              />
            ))}
          </div>
        ) : sortedSchedules.length === 0 ? (
          <div className="px-5 py-14 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-500">
              <CalendarDays size={26} />
            </div>
            <h3 className="mt-4 text-sm font-bold text-slate-800">
              No class schedules found
            </h3>
            <p className="mx-auto mt-2 max-w-sm text-xs leading-5 text-slate-500">
              {filterDate
                ? "There are no schedules for the selected date. Try another date or clear the filter."
                : "You have not created any class schedules yet. Add your first class schedule to get started."}
            </p>
            {filterDate && (
              <button
                type="button"
                onClick={() => setFilterDate("")}
                className="mt-4 text-xs font-bold text-blue-600 hover:underline"
              >
                Clear date filter
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {sortedSchedules.map((schedule) => (
              <article
                key={schedule._id}
                className="flex flex-col justify-between gap-4 p-5 transition hover:bg-slate-50/70 sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 gap-4">
                  <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                    <span className="text-[10px] font-bold uppercase">
                      {schedule.date
                        ? new Date(
                            `${schedule.date}T00:00:00`,
                          ).toLocaleDateString("en-US", {
                            month: "short",
                          })
                        : ""}
                    </span>
                    <span className="text-lg font-extrabold leading-5">
                      {schedule.date
                        ? new Date(
                            `${schedule.date}T00:00:00`,
                          ).getDate()
                        : "--"}
                    </span>
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-bold text-slate-900">
                        {schedule.courseCode || "Course"}
                      </h4>
                      <span className="rounded-full bg-blue-50 px-2 py-1 text-[10px] font-bold text-blue-700">
                        {schedule.classType || "Lecture"}
                      </span>
                    </div>

                    <p className="mt-1 text-xs font-medium text-slate-600">
                      {schedule.courseTitle || schedule.topic || "Class session"}
                    </p>

                    {schedule.topic && schedule.courseTitle && (
                      <p className="mt-1 text-xs text-slate-500">
                        Topic: {schedule.topic}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarDays size={13} />
                        {formatDate(schedule.date)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Clock size={13} />
                        {formatTime(schedule.startTime)} – {formatTime(schedule.endTime)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin size={13} />
                        {schedule.room}
                      </span>
                    </div>

                    {schedule.notes && (
                      <p className="mt-2 text-xs text-slate-400">
                        {schedule.notes}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2 sm:justify-end">
                  <button
                    type="button"
                    onClick={() => openEditModal(schedule)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-[11px] font-semibold text-slate-600 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
                  >
                    <Pencil size={13} />
                    Edit
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDelete(schedule)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-100 px-3 py-2 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 size={13} />
                    Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4">
          <section className="my-auto max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-5 py-4 sm:px-7">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingId ? "Update Class Schedule" : "Create Class Schedule"}
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Enter the details of your class session.
                </p>
              </div>

              <button
                type="button"
                onClick={closeModal}
                disabled={saving}
                aria-label="Close modal"
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X size={19} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5 p-5 sm:p-7">
              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
                >
                  {error}
                </div>
              )}

              <div>
                <label className="mb-2 block text-xs font-semibold text-slate-700">
                  Assigned Course <span className="text-rose-500">*</span>
                </label>
                <select
                  name="courseId"
                  value={form.courseId}
                  onChange={handleChange}
                  required
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-blue-400"
                >
                  <option value="">Select a course</option>
                  {courses.map((course) => (
                    <option key={course._id} value={course._id}>
                      {course.courseCode} - {course.title}
                    </option>
                  ))}
                </select>
                {courses.length === 0 && (
                  <p className="mt-2 text-xs text-rose-600">
                    No assigned courses are available. Contact your administrator.
                  </p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-2 block text-xs font-semibold text-slate-700">
                    Class Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    name="date"
                    value={form.date}
                    onChange={handleChange}
                    required
                    className="w-full rounded-xl border border-slate-200 px-3 py-3 text-sm outline-none focus:border-blue-400"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-xs font-semibold text-slate-700">
                    Class Type
                  </label>
                  <select
                    name="classType"
                    value={form.classType}
                    onChange={handleChange}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-blue-400"
                  >
                    <option value="Lecture">Lecture</option>
                    <option value="Lab">Lab</option>
                    <option value="Tutorial">Tutorial</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="mb-2 block text-xs font-semibold text-slate-700">
                    Start Time <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="time"
                    name="startTime"
                    value={form.startTime}
                    onChange={handleChange}
                    required
                    className="w-full rounded-xl border border-slate-200 px-3 py-3 text-sm outline-none focus:border-blue-400"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-xs font-semibold text-slate-700">
                    End Time <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="time"
                    name="endTime"
                    value={form.endTime}
                    onChange={handleChange}
                    required
                    className="w-full rounded-xl border border-slate-200 px-3 py-3 text-sm outline-none focus:border-blue-400"
                  />
                </div>
              </div>

              <div>
                <label className="mb-2 block text-xs font-semibold text-slate-700">
                  Room / Classroom <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  name="room"
                  value={form.room}
                  onChange={handleChange}
                  required
                  maxLength={100}
                  placeholder="e.g. AB-402, Lab 305"
                  className="w-full rounded-xl border border-slate-200 px-3 py-3 text-sm outline-none focus:border-blue-400"
                />
              </div>

              <div>
                <label className="mb-2 block text-xs font-semibold text-slate-700">
                  Class Topic
                </label>
                <input
                  type="text"
                  name="topic"
                  value={form.topic}
                  onChange={handleChange}
                  maxLength={160}
                  placeholder="e.g. Introduction to Machine Learning"
                  className="w-full rounded-xl border border-slate-200 px-3 py-3 text-sm outline-none focus:border-blue-400"
                />
              </div>

              <div>
                <label className="mb-2 block text-xs font-semibold text-slate-700">
                  Additional Notes
                </label>
                <textarea
                  name="notes"
                  value={form.notes}
                  onChange={handleChange}
                  rows={3}
                  maxLength={1000}
                  placeholder="Optional class instructions..."
                  className="w-full resize-y rounded-xl border border-slate-200 px-3 py-3 text-sm outline-none focus:border-blue-400"
                />
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={saving}
                  className="rounded-xl border border-slate-200 px-5 py-3 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={saving || courses.length === 0}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-xs font-bold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving && (
                    <RefreshCw size={14} className="animate-spin" />
                  )}
                  {saving
                    ? "Saving..."
                    : editingId
                      ? "Update Schedule"
                      : "Save Schedule"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}
