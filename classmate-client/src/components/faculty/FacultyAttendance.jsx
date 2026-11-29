
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  Clock,
  MapPin,
  Users,
  Search,
  RefreshCw,
  Save,
  CheckCircle2,
  XCircle,
  Clock3,
  ClipboardCheck,
  AlertCircle,
  BookOpen,
} from "lucide-react";
import Swal from "sweetalert2";

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001"
).replace(/\/$/, "");

const STATUS_OPTIONS = [
  { value: "present", label: "Present" },
  { value: "absent", label: "Absent" },
  { value: "late", label: "Late" },
];

function getArray(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.schedules)) return data.schedules;
  if (Array.isArray(data?.data)) return data.data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
}

function getStudentId(student) {
  return String(student?._id || student?.id || student?.studentId || "");
}

function getAttendanceMap(attendance) {
  const map = {};

  if (Array.isArray(attendance)) {
    attendance.forEach((record) => {
      const id = String(
        record?.studentId?._id ||
        record?.studentId ||
        record?.student?._id ||
        record?.student?._id ||
        ""
      );

      if (id && record?.status) {
        map[id] = record.status;
      }
    });
  } else if (attendance && typeof attendance === "object") {
    Object.entries(attendance).forEach(([id, value]) => {
      map[id] =
        typeof value === "string"
          ? value
          : value?.status || "unmarked";
    });
  }

  return map;
}

function formatDate(date) {
  if (!date) return "Date not set";

  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return date;

  return parsed.toLocaleDateString("en-BD", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function getCourseName(schedule) {
  return (
    schedule?.courseCode ||
    schedule?.course?.courseCode ||
    schedule?.courseName ||
    schedule?.courseTitle ||
    schedule?.course?.courseName ||
    schedule?.course?.title ||
    "Course"
  );
}

function getCourseTitle(schedule) {
  return (
    schedule?.courseTitle ||
    schedule?.course?.courseTitle ||
    schedule?.course?.courseName ||
    schedule?.topic ||
    "Scheduled Class"
  );
}

function StatCard({ title, count, icon: Icon, color, description }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-gray-500">{title}</p>
          <h3 className="mt-2 text-3xl font-bold text-gray-900">{count}</h3>
          <p className="mt-1 text-xs text-gray-400">{description}</p>
        </div>
        <div className={`rounded-xl p-3 ${color}`}>
          <Icon size={22} />
        </div>
      </div>
    </div>
  );
}

export default function FacultyAttendance() {
  const [schedules, setSchedules] = useState([]);
  const [selectedScheduleId, setSelectedScheduleId] = useState("");
  const [students, setStudents] = useState([]);
  const [attendance, setAttendance] = useState({});
  const [searchTerm, setSearchTerm] = useState("");

  const [loadingSchedules, setLoadingSchedules] = useState(true);
  const [loadingAttendance, setLoadingAttendance] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [attendanceExists, setAttendanceExists] = useState(false);

  const selectedSchedule = useMemo(
    () =>
      schedules.find(
        (schedule) =>
          String(schedule._id || schedule.id) === selectedScheduleId
      ),
    [schedules, selectedScheduleId]
  );

  const fetchSchedules = useCallback(async () => {
    setLoadingSchedules(true);
    setError("");

    try {
      const response = await fetch(`${API_URL}/api/class-schedules`, {
        method: "GET",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || "Failed to load class schedules.");
      }

      const scheduleList = getArray(data);
      setSchedules(scheduleList);

      if (scheduleList.length > 0) {
        setSelectedScheduleId((current) => {
          const stillExists = scheduleList.some(
            (item) => String(item._id || item.id) === current
          );

          return stillExists
            ? current
            : String(scheduleList[0]._id || scheduleList[0].id);
        });
      } else {
        setSelectedScheduleId("");
        setStudents([]);
        setAttendance({});
      }
    } catch (err) {
      setError(err.message || "Unable to load class schedules.");
    } finally {
      setLoadingSchedules(false);
    }
  }, []);

  const fetchAttendance = useCallback(async (scheduleId) => {
    if (!scheduleId) return;

    setLoadingAttendance(true);
    setError("");

    try {
      const response = await fetch(
        `${API_URL}/api/attendance/schedule/${scheduleId}`,
        {
          method: "GET",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || "Failed to load student attendance.");
      }

      const studentList = Array.isArray(data.students) ? data.students : [];
      const savedAttendance = getAttendanceMap(data.attendance);

      const nextAttendance = {};

      studentList.forEach((student) => {
        const studentId = getStudentId(student);

        if (!studentId) return;

        nextAttendance[studentId] =
          savedAttendance[studentId] ||
          student.status ||
          "unmarked";
      });

      setStudents(studentList);
      setAttendance(nextAttendance);

      const hasSavedRecords =
        data.session != null ||
        data.attendanceSession != null ||
        data.attendanceExists === true ||
        Object.keys(savedAttendance).length > 0;

      setAttendanceExists(hasSavedRecords);
    } catch (err) {
      setStudents([]);
      setAttendance({});
      setAttendanceExists(false);
      setError(err.message || "Unable to load attendance.");
    } finally {
      setLoadingAttendance(false);
    }
  }, []);

  useEffect(() => {
    fetchSchedules();
  }, [fetchSchedules]);

  useEffect(() => {
    if (selectedScheduleId) {
      fetchAttendance(selectedScheduleId);
    }
  }, [selectedScheduleId, fetchAttendance]);

  const filteredStudents = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    if (!query) return students;

    return students.filter((student) => {
      const name = String(student.name || student.fullName || "").toLowerCase();
      const email = String(student.email || "").toLowerCase();
      const studentCode = String(
        student.studentId || student.studentID || student.roll || ""
      ).toLowerCase();

      return (
        name.includes(query) ||
        email.includes(query) ||
        studentCode.includes(query)
      );
    });
  }, [students, searchTerm]);

  const summary = useMemo(() => {
    const values = Object.values(attendance);

    return {
      total: students.length,
      present: values.filter((status) => status === "present").length,
      absent: values.filter((status) => status === "absent").length,
      late: values.filter((status) => status === "late").length,
      unmarked: values.filter(
        (status) => !["present", "absent", "late"].includes(status)
      ).length,
    };
  }, [students, attendance]);

  const updateStatus = (studentId, status) => {
    setAttendance((previous) => ({
      ...previous,
      [studentId]: status,
    }));
  };

  const markAllPresent = async () => {
    const result = await Swal.fire({
      title: "Mark everyone Present?",
      text: "This will set all enrolled students to Present. You can still change individual statuses afterward.",
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Yes, mark all",
      cancelButtonText: "Cancel",
      confirmButtonColor: "#2563eb",
    });

    if (!result.isConfirmed) return;

    const updated = {};

    students.forEach((student) => {
      const id = getStudentId(student);
      if (id) updated[id] = "present";
    });

    setAttendance(updated);
  };

  const handleSave = async () => {
    if (!selectedScheduleId) {
      Swal.fire("Select a class", "Please select a scheduled class first.", "info");
      return;
    }

    if (students.length === 0) {
      Swal.fire("No students found", "There are no enrolled students in this course.", "info");
      return;
    }

    if (summary.unmarked > 0) {
      Swal.fire({
        title: "Attendance incomplete",
        text: `Please mark all students before saving. ${summary.unmarked} student(s) are still unmarked.`,
        icon: "warning",
        confirmButtonColor: "#2563eb",
      });
      return;
    }

    const records = students.map((student) => ({
      studentId: getStudentId(student),
      status: attendance[getStudentId(student)],
    }));

    if (records.some((record) => !record.studentId)) {
      Swal.fire("Invalid student data", "A student record is missing its ID.", "error");
      return;
    }

    setSaving(true);

    try {
      const response = await fetch(
        `${API_URL}/api/attendance/schedule/${selectedScheduleId}`,
        {
          method: "PUT",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ records }),
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || "Failed to save attendance.");
      }

      setAttendanceExists(true);

      await Swal.fire({
        title: "Attendance saved!",
        text: "Student attendance has been saved successfully.",
        icon: "success",
        confirmButtonColor: "#2563eb",
      });

      await fetchAttendance(selectedScheduleId);
    } catch (err) {
      Swal.fire(
        "Save failed",
        err.message || "Something went wrong while saving attendance.",
        "error"
      );
    } finally {
      setSaving(false);
    }
  };

  if (loadingSchedules) {
    return (
      <div className="flex min-h-[350px] items-center justify-center">
        <div className="text-center">
          <RefreshCw className="mx-auto animate-spin text-blue-600" size={32} />
          <p className="mt-3 text-sm text-gray-500">Loading class schedules...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page heading */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <div className="rounded-xl bg-blue-100 p-2 text-blue-700">
              <ClipboardCheck size={24} />
            </div>
            <h2 className="text-2xl font-bold text-gray-900">
              Attendance Management
            </h2>
          </div>
          <p className="mt-2 text-sm text-gray-500">
            Manage student attendance for your scheduled classes.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchSchedules}
          disabled={loadingSchedules}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>

      {/* Error message */}
      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <AlertCircle size={20} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">Something went wrong</p>
            <p className="mt-1">{error}</p>
          </div>
        </div>
      )}

      {/* No schedule */}
      {schedules.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center">
          <CalendarDays className="mx-auto text-gray-400" size={42} />
          <h3 className="mt-4 text-lg font-semibold text-gray-800">
            No class schedules found
          </h3>
          <p className="mx-auto mt-2 max-w-md text-sm text-gray-500">
            Create a class schedule first. Your scheduled classes will appear
            here so you can take attendance.
          </p>
        </div>
      ) : (
        <>
          {/* Schedule selector */}
          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <label
              htmlFor="attendance-schedule"
              className="mb-2 block text-sm font-semibold text-gray-700"
            >
              Select Scheduled Class
            </label>

            <select
              id="attendance-schedule"
              value={selectedScheduleId}
              onChange={(event) => setSelectedScheduleId(event.target.value)}
              className="w-full rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm text-gray-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            >
              {schedules.map((schedule) => {
                const id = String(schedule._id || schedule.id);

                return (
                  <option key={id} value={id}>
                    {getCourseName(schedule)} — {formatDate(schedule.date)}
                    {schedule.startTime ? ` (${schedule.startTime})` : ""}
                  </option>
                );
              })}
            </select>

            {selectedSchedule && (
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="flex items-center gap-3 rounded-xl bg-gray-50 p-3">
                  <BookOpen className="text-blue-600" size={19} />
                  <div className="min-w-0">
                    <p className="text-xs text-gray-500">Course</p>
                    <p className="truncate text-sm font-semibold text-gray-800">
                      {getCourseName(selectedSchedule)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 rounded-xl bg-gray-50 p-3">
                  <CalendarDays className="text-purple-600" size={19} />
                  <div>
                    <p className="text-xs text-gray-500">Class Date</p>
                    <p className="text-sm font-semibold text-gray-800">
                      {formatDate(selectedSchedule.date)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 rounded-xl bg-gray-50 p-3">
                  <Clock className="text-orange-600" size={19} />
                  <div>
                    <p className="text-xs text-gray-500">Class Time</p>
                    <p className="text-sm font-semibold text-gray-800">
                      {selectedSchedule.startTime || "--:--"} -{" "}
                      {selectedSchedule.endTime || "--:--"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 rounded-xl bg-gray-50 p-3">
                  <MapPin className="text-emerald-600" size={19} />
                  <div>
                    <p className="text-xs text-gray-500">Room</p>
                    <p className="text-sm font-semibold text-gray-800">
                      {selectedSchedule.room || "Not specified"}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Summary cards */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              title="Total Students"
              count={summary.total}
              icon={Users}
              color="bg-blue-100 text-blue-700"
              description="Enrolled students"
            />
            <StatCard
              title="Present"
              count={summary.present}
              icon={CheckCircle2}
              color="bg-emerald-100 text-emerald-700"
              description="Marked present"
            />
            <StatCard
              title="Absent"
              count={summary.absent}
              icon={XCircle}
              color="bg-red-100 text-red-700"
              description="Marked absent"
            />
            <StatCard
              title="Late"
              count={summary.late}
              icon={Clock3}
              color="bg-amber-100 text-amber-700"
              description={`${summary.unmarked} still unmarked`}
            />
          </div>

          {/* Student attendance */}
          <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
            <div className="flex flex-col justify-between gap-4 border-b border-gray-100 p-5 lg:flex-row lg:items-center">
              <div>
                <h3 className="text-lg font-bold text-gray-900">
                  Student Attendance
                </h3>
                <p className="mt-1 text-sm text-gray-500">
                  {getCourseTitle(selectedSchedule)} · {students.length} student(s)
                </p>
                {attendanceExists && (
                  <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 size={13} />
                    Previously saved attendance
                  </span>
                )}
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative">
                  <Search
                    size={17}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                  />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(event) => setSearchTerm(event.target.value)}
                    placeholder="Search students..."
                    className="w-full rounded-xl border border-gray-300 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-500 sm:w-56"
                  />
                </div>

                <button
                  type="button"
                  onClick={markAllPresent}
                  disabled={loadingAttendance || students.length === 0}
                  className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-semibold text-blue-700 transition hover:bg-blue-100 disabled:opacity-50"
                >
                  Mark All Present
                </button>
              </div>
            </div>

            {loadingAttendance ? (
              <div className="flex min-h-[220px] items-center justify-center">
                <div className="text-center">
                  <RefreshCw
                    className="mx-auto animate-spin text-blue-600"
                    size={28}
                  />
                  <p className="mt-3 text-sm text-gray-500">
                    Loading students...
                  </p>
                </div>
              </div>
            ) : students.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <Users className="mx-auto text-gray-400" size={38} />
                <h4 className="mt-3 font-semibold text-gray-800">
                  No enrolled students
                </h4>
                <p className="mt-1 text-sm text-gray-500">
                  No students are currently enrolled in this course.
                </p>
              </div>
            ) : filteredStudents.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-gray-500">
                No students match your search.
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left">
                    <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                      <tr>
                        <th className="px-5 py-4 font-semibold">Student</th>
                        <th className="px-5 py-4 font-semibold">Student ID</th>
                        <th className="px-5 py-4 font-semibold">Email</th>
                        <th className="px-5 py-4 font-semibold">Attendance Status</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-gray-100">
                      {filteredStudents.map((student, index) => {
                        const id = getStudentId(student);
                        const status = attendance[id] || "unmarked";

                        return (
                          <tr
                            key={id || index}
                            className="transition hover:bg-gray-50"
                          >
                            <td className="px-5 py-4">
                              <div className="flex items-center gap-3">
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-bold text-blue-700">
                                  {String(
                                    student.name || student.fullName || "S"
                                  )
                                    .charAt(0)
                                    .toUpperCase()}
                                </div>
                                <div>
                                  <p className="font-semibold text-gray-800">
                                    {student.name ||
                                      student.fullName ||
                                      "Unnamed Student"}
                                  </p>
                                  <p className="text-xs text-gray-400">
                                    Student
                                  </p>
                                </div>
                              </div>
                            </td>

                            <td className="px-5 py-4 text-sm text-gray-600">
                              {student.studentId ||
                                student.studentID ||
                                student.roll ||
                                "—"}
                            </td>

                            <td className="px-5 py-4 text-sm text-gray-600">
                              {student.email || "—"}
                            </td>

                            <td className="px-5 py-4">
                              <select
                                value={status}
                                onChange={(event) =>
                                  updateStatus(id, event.target.value)
                                }
                                className={`min-w-32 rounded-lg border px-3 py-2 text-sm font-semibold outline-none focus:ring-2 ${
                                  status === "present"
                                    ? "border-emerald-200 bg-emerald-50 text-emerald-700 focus:ring-emerald-100"
                                    : status === "absent"
                                      ? "border-red-200 bg-red-50 text-red-700 focus:ring-red-100"
                                      : status === "late"
                                        ? "border-amber-200 bg-amber-50 text-amber-700 focus:ring-amber-100"
                                        : "border-gray-300 bg-gray-50 text-gray-600 focus:ring-gray-100"
                                }`}
                              >
                                <option value="unmarked">Select status</option>
                                {STATUS_OPTIONS.map((option) => (
                                  <option
                                    key={option.value}
                                    value={option.value}
                                  >
                                    {option.label}
                                  </option>
                                ))}
                              </select>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-col justify-between gap-3 border-t border-gray-100 bg-gray-50 px-5 py-4 sm:flex-row sm:items-center">
                  <p className="text-sm text-gray-500">
                    {summary.total - summary.unmarked} of {summary.total}{" "}
                    students marked
                    {summary.unmarked > 0 && (
                      <span className="ml-1 font-semibold text-amber-600">
                        ({summary.unmarked} remaining)
                      </span>
                    )}
                  </p>

                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saving || loadingAttendance || students.length === 0}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {saving ? (
                      <>
                        <RefreshCw size={17} className="animate-spin" />
                        Saving...
                      </>
                    ) : (
                      <>
                        <Save size={17} />
                        {attendanceExists ? "Update Attendance" : "Save Attendance"}
                      </>
                    )}
                  </button>
                </div>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
