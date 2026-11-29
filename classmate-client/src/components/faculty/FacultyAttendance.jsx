
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ClipboardCheck,
  CalendarDays,
  Clock,
  MapPin,
  Users,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Save,
  RefreshCw,
  BookOpen,
} from "lucide-react";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001";

const STATUS_OPTIONS = [
  { value: "present", label: "Present", color: "green" },
  { value: "absent", label: "Absent", color: "red" },
  { value: "late", label: "Late", color: "amber" },
];

export default function FacultyAttendance() {
  const [schedules, setSchedules] = useState([]);
  const [selectedScheduleId, setSelectedScheduleId] = useState("");
  const [students, setStudents] = useState([]);
  const [scheduleInfo, setScheduleInfo] = useState(null);

  const [loadingSchedules, setLoadingSchedules] = useState(true);
  const [loadingAttendance, setLoadingAttendance] = useState(false);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const request = useCallback(async (url, options = {}) => {
    const response = await fetch(`${API_URL}${url}`, {
      ...options,
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...options.headers,
      },
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.message || "Something went wrong.");
    }

    return data;
  }, []);

  // Load faculty schedules
  useEffect(() => {
    let active = true;

    const loadSchedules = async () => {
      setLoadingSchedules(true);
      setError("");

      try {
        const data = await request("/api/class-schedules");

        if (!active) return;

        const list = Array.isArray(data) ? data : data.schedules || [];

        setSchedules(list);
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoadingSchedules(false);
      }
    };

    loadSchedules();

    return () => {
      active = false;
    };
  }, [request]);

  // Load attendance for selected schedule
  useEffect(() => {
    if (!selectedScheduleId) {
      setStudents([]);
      setScheduleInfo(null);
      return;
    }

    let active = true;

    const loadAttendance = async () => {
      setLoadingAttendance(true);
      setError("");
      setSuccess("");

      try {
        const data = await request(
          `/api/attendance/schedule/${selectedScheduleId}`
        );

        if (!active) return;

        setScheduleInfo({
          ...data.schedule,
          ...data.course,
          courseCode:
            data.schedule?.courseCode || data.course?.courseCode,
          courseTitle:
            data.schedule?.courseTitle || data.course?.title,
        });

        setStudents(
          (data.students || []).map((student) => ({
            ...student,
            status: student.status || "unmarked",
          }))
        );
      } catch (err) {
        if (active) {
          setError(err.message);
          setStudents([]);
          setScheduleInfo(null);
        }
      } finally {
        if (active) setLoadingAttendance(false);
      }
    };

    loadAttendance();

    return () => {
      active = false;
    };
  }, [selectedScheduleId, request]);

  const updateStatus = (studentId, status) => {
    setStudents((previous) =>
      previous.map((student) =>
        student._id === studentId
          ? { ...student, status }
          : student
      )
    );

    setSuccess("");
  };

  // Attendance summary
  const summary = useMemo(() => ({
    total: students.length,
    present: students.filter((s) => s.status === "present").length,
    absent: students.filter((s) => s.status === "absent").length,
    late: students.filter((s) => s.status === "late").length,
    unmarked: students.filter(
      (s) => !["present", "absent", "late"].includes(s.status)
    ).length,
  }), [students]);

  const saveAttendance = async () => {
    if (!selectedScheduleId || students.length === 0) return;

    if (summary.unmarked > 0) {
      setError(
        `Please mark attendance for all students. ${summary.unmarked} student(s) are still unmarked.`
      );
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const records = students.map((student) => ({
        studentId: student._id,
        status: student.status,
      }));

      const data = await request(
        `/api/attendance/schedule/${selectedScheduleId}`,
        {
          method: "PUT",
          body: JSON.stringify({ records }),
        }
      );

      setSuccess(data.message || "Attendance saved successfully!");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const reloadAttendance = () => {
    if (selectedScheduleId) {
      setSelectedScheduleId("");
      setTimeout(() => setSelectedScheduleId(selectedScheduleId), 0);
    }
  };

  const getStatusStyle = (status) => {
    switch (status) {
      case "present":
        return "bg-green-100 text-green-700 border-green-200";
      case "absent":
        return "bg-red-100 text-red-700 border-red-200";
      case "late":
        return "bg-amber-100 text-amber-700 border-amber-200";
      default:
        return "bg-slate-100 text-slate-600 border-slate-200";
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <ClipboardCheck className="text-blue-600" size={25} />
            <h2 className="text-2xl font-bold text-slate-800">
              Attendance Management
            </h2>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Manage and track attendance for your scheduled classes.
          </p>
        </div>

        <button
          onClick={reloadAttendance}
          disabled={!selectedScheduleId || loadingAttendance}
          className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>

      {/* Schedule selector */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <label className="mb-2 block text-sm font-bold text-slate-700">
          Select Class Schedule
        </label>

        {loadingSchedules ? (
          <p className="text-sm text-slate-500">
            Loading your schedules...
          </p>
        ) : schedules.length === 0 ? (
          <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-700">
            No class schedules found. Please create a class schedule first.
          </div>
        ) : (
          <select
            value={selectedScheduleId}
            onChange={(e) => setSelectedScheduleId(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          >
            <option value="">Choose a class schedule</option>

            {schedules.map((schedule) => (
              <option key={schedule._id} value={schedule._id}>
                {schedule.courseCode || "Course"} - {schedule.date} (
                {schedule.startTime} - {schedule.endTime})
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Error / Success */}
      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <AlertCircle size={18} className="mt-0.5 shrink-0" />
          {error}
        </div>
      )}

      {success && (
        <div className="flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-700">
          <CheckCircle2 size={18} />
          {success}
        </div>
      )}

      {/* Schedule information */}
      {scheduleInfo && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center gap-2">
            <BookOpen size={20} className="text-blue-600" />
            <h3 className="text-lg font-bold text-slate-800">
              {scheduleInfo.courseCode} - {scheduleInfo.courseTitle}
            </h3>
          </div>

          <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
            <div className="flex items-center gap-2 text-slate-600">
              <CalendarDays size={17} className="text-blue-500" />
              {scheduleInfo.date}
            </div>

            <div className="flex items-center gap-2 text-slate-600">
              <Clock size={17} className="text-blue-500" />
              {scheduleInfo.startTime} - {scheduleInfo.endTime}
            </div>

            <div className="flex items-center gap-2 text-slate-600">
              <MapPin size={17} className="text-blue-500" />
              {scheduleInfo.room}
            </div>
          </div>

          {scheduleInfo.topic && (
            <p className="mt-3 text-sm text-slate-500">
              Topic: {scheduleInfo.topic}
            </p>
          )}
        </div>
      )}

      {/* Attendance content */}
      {loadingAttendance ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <RefreshCw
            className="mx-auto animate-spin text-blue-600"
            size={28}
          />
          <p className="mt-3 text-sm text-slate-500">
            Loading student attendance...
          </p>
        </div>
      ) : selectedScheduleId && scheduleInfo ? (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {[
              {
                label: "Total Students",
                value: summary.total,
                icon: Users,
                style: "bg-blue-50 text-blue-700",
              },
              {
                label: "Present",
                value: summary.present,
                icon: CheckCircle2,
                style: "bg-green-50 text-green-700",
              },
              {
                label: "Absent",
                value: summary.absent,
                icon: XCircle,
                style: "bg-red-50 text-red-700",
              },
              {
                label: "Late",
                value: summary.late,
                icon: Clock,
                style: "bg-amber-50 text-amber-700",
              },
              {
                label: "Unmarked",
                value: summary.unmarked,
                icon: AlertCircle,
                style: "bg-slate-100 text-slate-700",
              },
            ].map((item) => {
              const Icon = item.icon;

              return (
                <div
                  key={item.label}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div
                    className={`mb-3 flex h-9 w-9 items-center justify-center rounded-xl ${item.style}`}
                  >
                    <Icon size={19} />
                  </div>
                  <p className="text-2xl font-bold text-slate-800">
                    {item.value}
                  </p>
                  <p className="mt-1 text-xs font-medium text-slate-500">
                    {item.label}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Student list */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-col gap-2 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-800">
                  Student Attendance
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Select a status for every enrolled student.
                </p>
              </div>

              <span className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700">
                {summary.total} Students
              </span>
            </div>

            {students.length === 0 ? (
              <div className="p-10 text-center">
                <Users
                  size={36}
                  className="mx-auto text-slate-300"
                />
                <h4 className="mt-3 font-bold text-slate-700">
                  No students enrolled
                </h4>
                <p className="mt-1 text-sm text-slate-500">
                  This course currently has no enrolled students.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {students.map((student, index) => (
                  <div
                    key={student._id}
                    className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-50 text-sm font-bold text-blue-700">
                        {index + 1}
                      </div>

                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-800">
                          {student.name || "Unnamed Student"}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {student.studentId || student.email || "No student ID"}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {STATUS_OPTIONS.map((option) => {
                        const selected =
                          student.status === option.value;

                        const activeStyles = {
                          green: "bg-green-600 text-white border-green-600",
                          red: "bg-red-600 text-white border-red-600",
                          amber: "bg-amber-500 text-white border-amber-500",
                        };

                        return (
                          <button
                            key={option.value}
                            type="button"
                            onClick={() =>
                              updateStatus(student._id, option.value)
                            }
                            aria-pressed={selected}
                            className={`rounded-lg border px-3 py-2 text-xs font-bold transition ${
                              selected
                                ? activeStyles[option.color]
                                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            {option.label}
                          </button>
                        );
                      })}

                      <span
                        className={`rounded-lg border px-2.5 py-2 text-xs font-bold capitalize ${getStatusStyle(student.status)}`}
                      >
                        {student.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Save footer */}
            <div className="flex flex-col gap-3 border-t border-slate-100 bg-slate-50 p-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate-500">
                {summary.unmarked > 0
                  ? `${summary.unmarked} student(s) still need attendance marking.`
                  : "All students have been marked."}
              </p>

              <button
                onClick={saveAttendance}
                disabled={
                  saving ||
                  loadingAttendance ||
                  students.length === 0 ||
                  summary.unmarked > 0
                }
                className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? (
                  <RefreshCw size={17} className="animate-spin" />
                ) : (
                  <Save size={17} />
                )}

                {saving ? "Saving..." : "Save Attendance"}
              </button>
            </div>
          </div>
        </>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <ClipboardCheck
            size={42}
            className="mx-auto text-slate-300"
          />
          <h3 className="mt-3 font-bold text-slate-700">
            Select a Class Schedule
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Choose a schedule above to view students and manage attendance.
          </p>
        </div>
      )}
    </div>
  );
}
