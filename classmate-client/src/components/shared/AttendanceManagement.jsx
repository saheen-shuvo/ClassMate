"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  RefreshCw,
  Save,
  Users,
  XCircle,
} from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001";

const localDate = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

const statusClass = {
  present: "bg-green-100 text-green-700 border-green-200",
  absent: "bg-rose-100 text-rose-700 border-rose-200",
  unmarked: "bg-slate-100 text-slate-500 border-slate-200",
};

export default function AttendanceManagement({ role }) {
  const canManage = role === "faculty" || role === "admin";
  const isStudent = role === "student";
  const [courses, setCourses] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [summary, setSummary] = useState({
    totalClasses: 0,
    present: 0,
    absent: 0,
    percentage: 0,
  });
  const [sessionCourseId, setSessionCourseId] = useState("");
  const [sessionDate, setSessionDate] = useState(localDate);
  const [roster, setRoster] = useState([]);
  const [sessionExists, setSessionExists] = useState(false);
  const [loadedRosterKey, setLoadedRosterKey] = useState("");
  const [historyCourseId, setHistoryCourseId] = useState("");
  const [historyDate, setHistoryDate] = useState("");
  const [historyStudentId, setHistoryStudentId] = useState("");
  const [historyFacultyId, setHistoryFacultyId] = useState("");
  const [loading, setLoading] = useState(true);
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
    if (!response.ok) throw new Error(data.message || "Attendance request failed.");
    return data;
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [courseData, attendanceData] = await Promise.all([
        request("/api/attendance/courses"),
        request("/api/attendance/sessions"),
      ]);
      const courseList = Array.isArray(courseData) ? courseData : [];
      setCourses(courseList);
      setSessions(attendanceData.sessions || []);
      setSummary(attendanceData.summary || {
        totalClasses: 0,
        present: 0,
        absent: 0,
        percentage: 0,
      });
      if (canManage && sessionCourseId && sessionDate) {
        const rosterData = await request(
          `/api/attendance/courses/${sessionCourseId}/roster?date=${sessionDate}`,
        );
        setRoster(rosterData.students || []);
        setSessionExists(Boolean(rosterData.sessionId));
        setLoadedRosterKey(`${sessionCourseId}:${sessionDate}`);
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [canManage, request, sessionCourseId, sessionDate]);

  useEffect(() => {
    let active = true;
    Promise.all([
      request("/api/attendance/courses"),
      request("/api/attendance/sessions"),
    ])
      .then(([courseData, attendanceData]) => {
        if (!active) return;
        setCourses(Array.isArray(courseData) ? courseData : []);
        setSessions(attendanceData.sessions || []);
        setSummary(attendanceData.summary || {
          totalClasses: 0,
          present: 0,
          absent: 0,
          percentage: 0,
        });
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [request]);

  const rosterKey = `${sessionCourseId}:${sessionDate}`;
  const loadingRoster = Boolean(
    canManage && sessionCourseId && loadedRosterKey !== rosterKey,
  );
  useEffect(() => {
    if (!canManage || !sessionCourseId || !sessionDate) return;
    let active = true;
    request(`/api/attendance/courses/${sessionCourseId}/roster?date=${sessionDate}`)
      .then((data) => {
        if (!active) return;
        setRoster(data.students || []);
        setSessionExists(Boolean(data.sessionId));
        setLoadedRosterKey(rosterKey);
        setError("");
      })
      .catch((requestError) => {
        if (active) {
          setRoster([]);
          setSessionExists(false);
          setLoadedRosterKey(rosterKey);
          setError(requestError.message);
        }
      });
    return () => {
      active = false;
    };
  }, [canManage, request, rosterKey, sessionCourseId, sessionDate]);

  const facultyOptions = useMemo(() => {
    const facultyById = new Map();
    for (const course of courses) {
      if (course.facultyId) {
        facultyById.set(course.facultyId, course.facultyName || "Faculty");
      }
    }
    return [...facultyById.entries()];
  }, [courses]);

  const studentOptions = useMemo(() => {
    const studentsById = new Map();
    for (const session of sessions) {
      for (const record of session.records || []) {
        studentsById.set(record.studentId, {
          id: record.studentId,
          name: record.name || record.studentNumber || record.studentId,
        });
      }
    }
    return [...studentsById.values()].sort((left, right) =>
      left.name.localeCompare(right.name),
    );
  }, [sessions]);

  const visibleSessions = useMemo(() => sessions.filter((session) =>
    (!historyCourseId || session.courseId === historyCourseId) &&
    (!historyDate || session.date === historyDate) &&
    (!historyStudentId || (session.records || []).some(
      (record) => record.studentId === historyStudentId,
    )) &&
    (!historyFacultyId || session.facultyId === historyFacultyId),
  ), [historyCourseId, historyDate, historyFacultyId, historyStudentId, sessions]);

  const courseSummary = useMemo(() => {
    const selectedSessions = sessions.filter((session) =>
      !historyCourseId || session.courseId === historyCourseId,
    );
    const counts = selectedSessions.reduce((result, session) => {
      for (const record of session.records || []) {
        if (record.status === "present") result.present += 1;
        if (record.status === "absent") result.absent += 1;
      }
      return result;
    }, { present: 0, absent: 0 });
    const total = counts.present + counts.absent;
    return {
      recordedSessions: selectedSessions.length,
      ...counts,
      percentage: total ? Number(((counts.present / total) * 100).toFixed(2)) : 0,
    };
  }, [historyCourseId, sessions]);

  const updateStatus = (studentId, status) => {
    setRoster((current) => current.map((student) =>
      student._id === studentId ? { ...student, status } : student,
    ));
    setSuccess("");
  };

  const saveAttendance = async () => {
    if (!sessionCourseId || !sessionDate || !roster.length) return;
    if (roster.some((student) => !["present", "absent"].includes(student.status))) {
      setError("Mark each enrolled student Present or Absent before saving.");
      return;
    }
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const data = await request(
        `/api/attendance/courses/${sessionCourseId}/sessions/${sessionDate}`,
        {
          method: "PUT",
          body: JSON.stringify({
            records: roster.map(({ _id, status }) => ({ studentId: _id, status })),
          }),
        },
      );
      setSuccess(data.message);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const openSession = (session) => {
    if (!canManage) return;
    setSessionCourseId(session.courseId);
    setSessionDate(session.date);
  };

  const title = role === "student"
    ? "My Attendance"
    : role === "cr"
      ? "Course Attendance"
      : "Attendance Management";

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <ClipboardCheck className="text-blue-600" size={24} />
            <h2 className="text-2xl font-bold text-slate-800">{title}</h2>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {isStudent
              ? "Review your finalized attendance by course."
              : role === "cr"
                ? "Review finalized attendance for your assigned courses."
                : "Record, review, and correct course attendance."}
          </p>
        </div>
        <button
          type="button"
          onClick={refresh}
          disabled={loading}
          className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          Refresh
        </button>
      </header>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <AlertCircle size={18} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-700">
          <CheckCircle2 size={18} />
          {success}
        </div>
      )}

      {canManage && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <h3 className="text-base font-bold text-slate-800">Record a class</h3>
            <p className="mt-1 text-xs text-slate-500">
              Saving a complete roster finalizes the course attendance session for this date.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_220px]">
            <label className="text-xs font-semibold text-slate-600">
              Course
              <select
                value={sessionCourseId}
                onChange={(event) => setSessionCourseId(event.target.value)}
                className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
              >
                <option value="">Select a course</option>
                {courses.map((course) => (
                  <option key={course._id} value={course._id}>
                    {course.courseCode} - {course.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Attendance date
              <input
                type="date"
                value={sessionDate}
                onChange={(event) => setSessionDate(event.target.value)}
                className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
              />
            </label>
          </div>
          {sessionCourseId && (
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-3">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-700">
                  <Users size={16} className="text-blue-600" />
                  Enrolled students
                </div>
                <span className="text-xs text-slate-500">
                  {sessionExists ? "Finalized session — editing" : "New session"}
                </span>
              </div>
              {loadingRoster ? (
                <p className="p-6 text-center text-sm text-slate-500">Loading roster...</p>
              ) : roster.length ? (
                <div className="divide-y divide-slate-100">
                  {roster.map((student, index) => (
                    <div
                      key={student._id}
                      className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="text-sm font-bold text-slate-800">
                          {index + 1}. {student.name || "Student"}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {student.studentId || "Student ID unavailable"}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        {["present", "absent"].map((status) => (
                          <button
                            key={status}
                            type="button"
                            onClick={() => updateStatus(student._id, status)}
                            aria-pressed={student.status === status}
                            className={`rounded-lg border px-3 py-2 text-xs font-bold capitalize ${
                              student.status === status
                                ? statusClass[status]
                                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            {status}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="p-6 text-center text-sm text-slate-500">
                  No enrolled students are available for this course.
                </p>
              )}
              <div className="flex justify-end border-t border-slate-100 bg-slate-50 p-4">
                <button
                  type="button"
                  onClick={saveAttendance}
                  disabled={saving || loadingRoster || !roster.length || roster.some(
                    (student) => !["present", "absent"].includes(student.status),
                  )}
                  className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving ? <RefreshCw size={16} className="animate-spin" /> : <Save size={16} />}
                  {saving ? "Saving..." : sessionExists ? "Update Attendance" : "Finalize Attendance"}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {isStudent && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: "Total Classes", value: summary.totalClasses, icon: CalendarDays },
            { label: "Present", value: summary.present, icon: CheckCircle2 },
            { label: "Absent", value: summary.absent, icon: XCircle },
            { label: "Attendance", value: `${summary.percentage}%`, icon: ClipboardCheck },
          ].map(({ label, value, icon: Icon }) => (
            <div key={label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <Icon size={19} className="mb-3 text-blue-600" />
              <p className="text-2xl font-bold text-slate-800">{value}</p>
              <p className="mt-1 text-xs text-slate-500">{label}</p>
            </div>
          ))}
        </div>
      )}

      {!isStudent && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: "Finalized Sessions", value: courseSummary.recordedSessions, icon: CalendarDays },
            { label: "Present Marks", value: courseSummary.present, icon: CheckCircle2 },
            { label: "Absent Marks", value: courseSummary.absent, icon: XCircle },
            { label: "Attendance Rate", value: `${courseSummary.percentage}%`, icon: ClipboardCheck },
          ].map(({ label, value, icon: Icon }) => (
            <div key={label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <Icon size={19} className="mb-3 text-blue-600" />
              <p className="text-2xl font-bold text-slate-800">{value}</p>
              <p className="mt-1 text-xs text-slate-500">{label}</p>
            </div>
          ))}
        </div>
      )}

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-800">
              {isStudent ? "Attendance history" : "Course attendance history"}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Only finalized attendance sessions are included.
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <select
              value={historyCourseId}
              onChange={(event) => setHistoryCourseId(event.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
              aria-label="Filter by course"
            >
              <option value="">All courses</option>
              {courses.map((course) => (
                <option key={course._id} value={course._id}>
                  {course.courseCode} - {course.title}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={historyDate}
              onChange={(event) => setHistoryDate(event.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
              aria-label="Filter by date"
            />
            {role === "admin" && (
              <>
                <select
                  value={historyStudentId}
                  onChange={(event) => setHistoryStudentId(event.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                  aria-label="Filter by student"
                >
                  <option value="">All students</option>
                  {studentOptions.map((student) => (
                    <option key={student.id} value={student.id}>{student.name}</option>
                  ))}
                </select>
                <select
                  value={historyFacultyId}
                  onChange={(event) => setHistoryFacultyId(event.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                  aria-label="Filter by faculty"
                >
                  <option value="">All faculty</option>
                  {facultyOptions.map(([id, name]) => (
                    <option key={id} value={id}>{name}</option>
                  ))}
                </select>
              </>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading attendance...</div>
        ) : visibleSessions.length ? (
          <div className="space-y-3">
            {visibleSessions.map((session) => {
              const present = session.records.filter((record) => record.status === "present").length;
              const absent = session.records.filter((record) => record.status === "absent").length;
              const total = present + absent;
              const percentage = total ? Math.round((present / total) * 100) : 0;
              return (
                <details key={session._id} className="rounded-xl border border-slate-200">
                  <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3 p-4">
                    <div>
                      <p className="text-sm font-bold text-slate-800">
                        {session.courseCode} - {session.courseTitle}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {session.date}{session.facultyName ? ` · ${session.facultyName}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {isStudent ? (
                        <span className={`rounded-full border px-2.5 py-1 font-bold capitalize ${statusClass[session.records[0]?.status] || statusClass.unmarked}`}>
                          {session.records[0]?.status || "unmarked"}
                        </span>
                      ) : (
                        <>
                          <span className="rounded-full bg-green-50 px-2.5 py-1 font-bold text-green-700">
                            Present {present}
                          </span>
                          <span className="rounded-full bg-rose-50 px-2.5 py-1 font-bold text-rose-700">
                            Absent {absent}
                          </span>
                          <span className="font-bold text-slate-600">{percentage}%</span>
                        </>
                      )}
                    </div>
                  </summary>
                  <div className="border-t border-slate-100 p-4">
                    <div className="grid gap-2 sm:grid-cols-2">
                      {session.records.map((record) => (
                        <div key={record.studentId} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
                          <span className="font-medium text-slate-700">
                            {record.name || record.studentNumber || "Student"}
                          </span>
                          <span className={`rounded-full border px-2 py-1 font-bold capitalize ${statusClass[record.status] || statusClass.unmarked}`}>
                            {record.status}
                          </span>
                        </div>
                      ))}
                    </div>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => openSession(session)}
                        className="mt-3 rounded-lg border border-blue-200 px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50"
                      >
                        Edit this session
                      </button>
                    )}
                  </div>
                </details>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
            {courses.length ? "No finalized attendance sessions match these filters." : "No courses are available for attendance."}
          </div>
        )}
      </section>
    </div>
  );
}
