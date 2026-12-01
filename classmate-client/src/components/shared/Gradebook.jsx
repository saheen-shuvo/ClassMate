"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Eye,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Send,
  Unlock,
} from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001";
const CATEGORIES = ["Quiz", "Assignment", "Midterm", "Final"];

const localDate = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

const emptyForm = () => ({
  title: "",
  category: "Quiz",
  maxMarks: "20",
  assessmentDate: localDate(),
});

const formatDate = (date) => {
  if (!date) return "—";
  const parsed = new Date(`${date}T00:00:00`);
  return Number.isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleDateString([], { year: "numeric", month: "short", day: "numeric" });
};

const percent = (mark, maximum) =>
  Number.isFinite(mark) && maximum > 0
    ? Number(((mark / maximum) * 100).toFixed(2))
    : null;

export default function Gradebook({ role }) {
  const canManage = role === "faculty" || role === "admin";
  const isAdmin = role === "admin";
  const isStudent = role === "student";
  const [courses, setCourses] = useState([]);
  const [assessments, setAssessments] = useState([]);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [selectedAssessmentId, setSelectedAssessmentId] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [facultyFilter, setFacultyFilter] = useState("");
  const [studentFilter, setStudentFilter] = useState("");
  const [students, setStudents] = useState([]);
  const [studentsCourseId, setStudentsCourseId] = useState("");
  const [studentResultFilter, setStudentResultFilter] = useState("");
  const [markRows, setMarkRows] = useState([]);
  const [resultRows, setResultRows] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingAssessmentId, setEditingAssessmentId] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [savingMarks, setSavingMarks] = useState(false);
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
    if (!response.ok) throw new Error(data.message || "Gradebook request failed.");
    return data;
  }, []);

  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (selectedCourseId) params.set("courseId", selectedCourseId);
    if (categoryFilter) params.set("category", categoryFilter);
    if (isAdmin && facultyFilter) params.set("facultyId", facultyFilter);
    if (isAdmin && studentFilter) params.set("studentId", studentFilter);
    return params.toString();
  }, [categoryFilter, facultyFilter, isAdmin, selectedCourseId, studentFilter]);

  const loadAssessments = useCallback(async () => {
    setError("");
    try {
      const suffix = query ? `?${query}` : "";
      const data = await request(`/api/gradebook/assessments${suffix}`);
      const list = Array.isArray(data) ? data : [];
      setAssessments(list);
    } catch (requestError) {
      setError(requestError.message);
      setAssessments([]);
    } finally {
      setLoading(false);
    }
  }, [query, request]);

  useEffect(() => {
    let active = true;
    request("/api/gradebook/courses")
      .then((data) => {
        if (!active) return;
        const availableCourses = Array.isArray(data) ? data : [];
        setCourses(availableCourses);
        if (role === "faculty" && availableCourses.length) {
          setSelectedCourseId(availableCourses[0]._id);
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => {
      active = false;
    };
  }, [request, role]);

  useEffect(() => {
    void Promise.resolve().then(loadAssessments);
  }, [loadAssessments]);

  useEffect(() => {
    if (!canManage || !selectedCourseId) return;
    let active = true;
    request(`/api/gradebook/courses/${selectedCourseId}/students`)
      .then((data) => {
        if (active) {
          setStudents(Array.isArray(data) ? data : []);
          setStudentsCourseId(selectedCourseId);
        }
      })
      .catch((requestError) => {
        if (active) {
          setStudents([]);
          setStudentsCourseId(selectedCourseId);
          setError(requestError.message);
        }
      });
    return () => {
      active = false;
    };
  }, [canManage, request, selectedCourseId]);

  const selectedAssessment = assessments.find(
    (assessment) => assessment._id === selectedAssessmentId,
  ) || null;

  const loadDetails = useCallback(async (assessment) => {
    if (!assessment) {
      setMarkRows([]);
      setResultRows([]);
      return;
    }
    setLoadingDetails(true);
    setError("");
    try {
      const data = await request(`/api/gradebook/assessments/${assessment._id}/marks`);
      if (canManage) {
        const roster = await request(
          `/api/gradebook/courses/${assessment.courseId}/students`,
        );
        const marksByStudent = new Map(
          (data.marks || []).map((mark) => [mark.studentId, mark]),
        );
        setMarkRows(roster.map((student) => {
          const mark = marksByStudent.get(student._id);
          return {
            studentId: student._id,
            studentName: student.name,
            studentNumber: student.studentId,
            obtainedMarks: mark?.obtainedMarks == null ? "" : String(mark.obtainedMarks),
          };
        }));
      } else {
        setResultRows(data.marks || []);
      }
    } catch (requestError) {
      setError(requestError.message);
      setMarkRows([]);
      setResultRows([]);
    } finally {
      setLoadingDetails(false);
    }
  }, [canManage, request]);

  useEffect(() => {
    void Promise.resolve().then(() => loadDetails(selectedAssessment));
  }, [loadDetails, selectedAssessment]);

  const startNewAssessment = () => {
    setEditingAssessmentId("");
    setForm(emptyForm());
    setSuccess("");
  };

  const editAssessment = () => {
    if (!selectedAssessment) return;
    setEditingAssessmentId(selectedAssessment._id);
    setForm({
      title: selectedAssessment.title,
      category: selectedAssessment.category,
      maxMarks: String(selectedAssessment.maxMarks),
      assessmentDate: selectedAssessment.assessmentDate,
    });
    setSuccess("");
  };

  const submitAssessment = async (event) => {
    event.preventDefault();
    if (!selectedCourseId && !editingAssessmentId) {
      setError("Select a course first.");
      return;
    }
    setSubmitting(true);
    setError("");
    setSuccess("");
    try {
      const editing = Boolean(editingAssessmentId);
      const data = await request(
        editing
          ? `/api/gradebook/assessments/${editingAssessmentId}`
          : "/api/gradebook/assessments",
        {
          method: editing ? "PUT" : "POST",
          body: JSON.stringify({
            ...form,
            maxMarks: Number(form.maxMarks),
            ...(editing ? {} : { courseId: selectedCourseId }),
          }),
        },
      );
      setSuccess(data.message);
      setEditingAssessmentId("");
      setForm(emptyForm());
      await loadAssessments();
      setSelectedAssessmentId(data.assessment._id);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };

  const updateMark = (studentId, value) => {
    setMarkRows((current) => current.map((row) =>
      row.studentId === studentId ? { ...row, obtainedMarks: value } : row,
    ));
    setSuccess("");
  };

  const saveMarks = async () => {
    if (!selectedAssessment) return;
    setSavingMarks(true);
    setError("");
    setSuccess("");
    try {
      const data = await request(
        `/api/gradebook/assessments/${selectedAssessment._id}/marks`,
        {
          method: "PUT",
          body: JSON.stringify({
            revision: selectedAssessment.revision,
            marks: markRows.map((row) => ({
              studentId: row.studentId,
              obtainedMarks: row.obtainedMarks.trim() === ""
                ? null
                : Number(row.obtainedMarks),
            })),
          }),
        },
      );
      setAssessments((current) => current.map((item) =>
        item._id === data.assessment._id ? data.assessment : item,
      ));
      setSuccess(data.message);
      await loadAssessments();
      await loadDetails(data.assessment);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingMarks(false);
    }
  };

  const publish = async () => {
    if (!selectedAssessment) return;
    setSubmitting(true);
    setError("");
    setSuccess("");
    try {
      const data = await request(
        `/api/gradebook/assessments/${selectedAssessment._id}/publish`,
        { method: "POST", body: "{}" },
      );
      setAssessments((current) => current.map((item) =>
        item._id === data.assessment._id ? data.assessment : item,
      ));
      setSuccess(data.message);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };

  const reopen = async () => {
    if (!selectedAssessment) return;
    setSubmitting(true);
    setError("");
    setSuccess("");
    try {
      const data = await request(
        `/api/gradebook/assessments/${selectedAssessment._id}/reopen`,
        { method: "POST", body: "{}" },
      );
      setAssessments((current) => current.map((item) =>
        item._id === data.assessment._id ? data.assessment : item,
      ));
      setSuccess(data.message);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };

  const studentTotals = assessments.reduce((totals, assessment) => {
    if (Number.isFinite(assessment.myMark)) {
      totals.obtained += assessment.myMark;
      totals.possible += assessment.maxMarks;
    }
    return totals;
  }, { obtained: 0, possible: 0 });
  const studentPercentage = studentTotals.possible
    ? Number(((studentTotals.obtained / studentTotals.possible) * 100).toFixed(2))
    : 0;

  const filteredResultRows = studentResultFilter
    ? resultRows.filter((row) => row.studentId === studentResultFilter)
    : resultRows;
  const filteredMarkRows = studentResultFilter
    ? markRows.filter((row) => row.studentId === studentResultFilter)
    : markRows;
  const loadingStudents = Boolean(
    canManage && selectedCourseId && studentsCourseId !== selectedCourseId,
  );

  const courseFacultyOptions = useMemo(() => {
    const facultyById = new Map();
    courses.forEach((course) => {
      if (course.facultyId) facultyById.set(course.facultyId, course.facultyName || "Faculty");
    });
    return [...facultyById.entries()];
  }, [courses]);
  const availableStudents = studentsCourseId === selectedCourseId ? students : [];

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <BookOpen className="text-blue-600" size={24} />
            <h2 className="text-2xl font-bold text-slate-800">Gradebook</h2>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {isStudent
              ? "View your published assessment results."
              : role === "cr"
                ? "Review published results for your assigned courses."
                : "Manage assessment categories, marks, and publication."}
          </p>
        </div>
        <button
          type="button"
          onClick={loadAssessments}
          disabled={loading}
          className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          Refresh
        </button>
      </header>

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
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

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-semibold text-slate-600">
            Course
            <select
              value={selectedCourseId}
              onChange={(event) => {
                setSelectedCourseId(event.target.value);
                setStudentFilter("");
                setSelectedAssessmentId("");
              }}
              className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
            >
              {(isAdmin || role === "cr" || isStudent) && <option value="">All courses</option>}
              {courses.map((course) => (
                <option key={course._id} value={course._id}>
                  {course.courseCode} - {course.title}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">
            Assessment category
            <select
              value={categoryFilter}
              onChange={(event) => {
                setCategoryFilter(event.target.value);
                setSelectedAssessmentId("");
              }}
              className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
            >
              <option value="">All categories</option>
              {CATEGORIES.map((category) => <option key={category}>{category}</option>)}
            </select>
          </label>
          {isAdmin && (
            <>
              <label className="text-xs font-semibold text-slate-600">
                Faculty
                <select
                  value={facultyFilter}
                  onChange={(event) => {
                    setFacultyFilter(event.target.value);
                    setSelectedAssessmentId("");
                  }}
                  className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
                >
                  <option value="">All faculty</option>
                  {courseFacultyOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-600">
                Student
                <select
                  value={studentFilter}
                  onChange={(event) => {
                    setStudentFilter(event.target.value);
                    setSelectedAssessmentId("");
                  }}
                  disabled={!selectedCourseId || !availableStudents.length}
                  className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm disabled:bg-slate-50"
                >
                  <option value="">{selectedCourseId ? "All students" : "Select a course first"}</option>
                  {availableStudents.map((student) => (
                    <option key={student._id} value={student._id}>
                      {student.name}{student.studentId ? ` (${student.studentId})` : ""}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
        </div>
      </section>

      {canManage && (
        <form onSubmit={submitAssessment} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-800">
                {editingAssessmentId ? "Edit draft assessment" : "Create assessment"}
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                New assessments start as unpublished drafts.
              </p>
            </div>
            {editingAssessmentId && (
              <button type="button" onClick={startNewAssessment} className="text-xs font-bold text-slate-500 hover:text-slate-800">
                Cancel edit
              </button>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <label className="text-xs font-semibold text-slate-600">
              Assessment title
              <input
                value={form.title}
                onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
                maxLength={120}
                required
                placeholder="e.g. Chapter 1 Quiz"
                className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
              />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Category
              <select
                value={form.category}
                onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))}
                className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
              >
                {CATEGORIES.map((category) => <option key={category}>{category}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Maximum marks
              <input
                type="number"
                min="0.01"
                max="10000"
                step="any"
                value={form.maxMarks}
                onChange={(event) => setForm((current) => ({ ...current, maxMarks: event.target.value }))}
                required
                className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
              />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Assessment date
              <input
                type="date"
                value={form.assessmentDate}
                onChange={(event) => setForm((current) => ({ ...current, assessmentDate: event.target.value }))}
                required
                className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            {!selectedCourseId && <p className="text-xs text-amber-700">Select a course before creating an assessment.</p>}
            <button
              type="submit"
              disabled={submitting || (!selectedCourseId && !editingAssessmentId)}
              className="ml-auto inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {editingAssessmentId ? <Pencil size={15} /> : <Plus size={15} />}
              {submitting ? "Saving..." : editingAssessmentId ? "Save assessment" : "Create draft"}
            </button>
          </div>
        </form>
      )}

      {canManage && selectedCourseId && !selectedAssessment && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-800">Enrolled students</h3>
              <p className="mt-1 text-xs text-slate-500">Course roster used for assessment marks.</p>
            </div>
            <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">
              {availableStudents.length} students
            </span>
          </div>
          {loadingStudents ? (
            <p className="text-sm text-slate-500">Loading course roster...</p>
          ) : availableStudents.length ? (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {availableStudents.map((student) => (
                <div key={student._id} className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                  <p className="font-semibold text-slate-800">{student.name || "Student"}</p>
                  <p className="mt-1 text-slate-500">{student.studentId || "Student ID unavailable"}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500">No enrolled students found for this course.</p>
          )}
        </section>
      )}

      {isStudent && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            { label: "Total obtained", value: studentTotals.obtained, icon: Award },
            { label: "Total possible", value: studentTotals.possible, icon: ClipboardList },
            { label: "Overall percentage", value: `${studentPercentage}%`, icon: Eye },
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
        <div>
          <h3 className="text-base font-bold text-slate-800">
            {isStudent ? "Published results" : "Assessments"}
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            {isStudent
              ? "Draft and unpublished results are not shown."
              : role === "cr"
                ? "Only published results are available to CRs."
                : "Select an assessment to review or manage its marks."}
          </p>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading Gradebook...</div>
        ) : assessments.length ? (
          <div className="space-y-3">
            {assessments.map((assessment) => {
              const isSelected = selectedAssessmentId === assessment._id;
              return (
                <button
                  type="button"
                  key={assessment._id}
                  onClick={() => {
                    setSelectedAssessmentId(assessment._id);
                    setStudentResultFilter("");
                    setEditingAssessmentId("");
                  }}
                  className={`w-full rounded-xl border p-4 text-left transition ${
                    isSelected ? "border-blue-300 bg-blue-50/50" : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-800">{assessment.title}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        {assessment.courseCode} · {assessment.courseTitle} · {assessment.category} · {formatDate(assessment.assessmentDate)}
                      </p>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                      assessment.status === "published"
                        ? "bg-green-100 text-green-700"
                        : "bg-amber-100 text-amber-700"
                    }`}>
                      {assessment.status === "published" ? "Published" : "Draft"}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                    <span>Maximum: {assessment.maxMarks}</span>
                    {isStudent ? (
                      <>
                        <span>Obtained: {Number.isFinite(assessment.myMark) ? assessment.myMark : "—"}</span>
                        <span>Percentage: {percent(assessment.myMark, assessment.maxMarks) ?? "—"}{Number.isFinite(assessment.myMark) ? "%" : ""}</span>
                      </>
                    ) : (
                      <>
                        <span>Marked: {assessment.summary?.markedStudents || 0}</span>
                        {assessment.summary?.averageMarks != null && <span>Class average: {assessment.summary.averageMarks}</span>}
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
            No assessments match the selected filters.
          </div>
        )}
      </section>

      {selectedAssessment && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-slate-800">{selectedAssessment.title}</h3>
                <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                  selectedAssessment.status === "published"
                    ? "bg-green-100 text-green-700"
                    : "bg-amber-100 text-amber-700"
                }`}>
                  {selectedAssessment.status === "published" ? "Published" : "Draft"}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {selectedAssessment.courseCode} · {selectedAssessment.category} · {formatDate(selectedAssessment.assessmentDate)} · Max {selectedAssessment.maxMarks}
              </p>
            </div>
            {canManage && (
              <div className="flex flex-wrap gap-2">
                {selectedAssessment.status === "draft" ? (
                  <>
                    <button
                      type="button"
                      onClick={editAssessment}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      <Pencil size={14} /> Edit details
                    </button>
                    <button
                      type="button"
                      onClick={publish}
                      disabled={submitting || loadingDetails || markRows.length === 0 || markRows.some((row) => row.obtainedMarks.trim() === "")}
                      className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-3 py-2 text-xs font-bold text-white hover:bg-green-700 disabled:opacity-50"
                    >
                      <Send size={14} /> Publish results
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={reopen}
                    disabled={submitting}
                    className="inline-flex items-center gap-2 rounded-lg border border-amber-200 px-3 py-2 text-xs font-bold text-amber-700 hover:bg-amber-50 disabled:opacity-50"
                  >
                    <Unlock size={14} /> Reopen for edits
                  </button>
                )}
              </div>
            )}
          </div>

          {loadingDetails ? (
            <div className="p-8 text-center text-sm text-slate-500">Loading assessment results...</div>
          ) : canManage ? (
            <div className="space-y-3">
              <label className="block max-w-xs text-xs font-semibold text-slate-600">
                Filter marks by student
                <select
                  value={studentResultFilter}
                  onChange={(event) => setStudentResultFilter(event.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"
                >
                  <option value="">All students</option>
                  {markRows.map((row) => (
                    <option key={row.studentId} value={row.studentId}>
                      {row.studentName || row.studentNumber || row.studentId}
                    </option>
                  ))}
                </select>
              </label>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[620px] text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Student</th>
                    <th className="px-4 py-3 font-semibold">Student ID</th>
                    <th className="px-4 py-3 font-semibold">Obtained / {selectedAssessment.maxMarks}</th>
                    <th className="px-4 py-3 font-semibold">Percentage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMarkRows.map((row) => {
                    const obtained = row.obtainedMarks === "" ? null : Number(row.obtainedMarks);
                    return (
                      <tr key={row.studentId}>
                        <td className="px-4 py-3 font-medium text-slate-800">{row.studentName || "Student"}</td>
                        <td className="px-4 py-3 text-slate-500">{row.studentNumber || "—"}</td>
                        <td className="px-4 py-3">
                          {selectedAssessment.status === "draft" ? (
                            <input
                              type="number"
                              min="0"
                              max={selectedAssessment.maxMarks}
                              step="any"
                              value={row.obtainedMarks}
                              onChange={(event) => updateMark(row.studentId, event.target.value)}
                              aria-label={`Marks for ${row.studentName || "student"}`}
                              className="w-28 rounded-lg border border-slate-200 px-2.5 py-2 text-sm"
                            />
                          ) : (
                            <span className="font-semibold">{row.obtainedMarks || "—"}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {percent(obtained, selectedAssessment.maxMarks) ?? "—"}
                          {percent(obtained, selectedAssessment.maxMarks) != null ? "%" : ""}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {filteredMarkRows.length === 0 && (
                <p className="p-6 text-center text-sm text-slate-500">No enrolled students found for this course.</p>
              )}
              {selectedAssessment.status === "draft" && (
                <div className="flex justify-end border-t border-slate-100 bg-slate-50 p-4">
                  <button
                    type="button"
                    onClick={saveMarks}
                    disabled={savingMarks || markRows.some((row) =>
                      row.obtainedMarks !== "" &&
                      (!Number.isFinite(Number(row.obtainedMarks)) ||
                        Number(row.obtainedMarks) < 0 ||
                        Number(row.obtainedMarks) > selectedAssessment.maxMarks),
                    )}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    {savingMarks ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
                    {savingMarks ? "Saving..." : "Save draft marks"}
                  </button>
                </div>
              )}
              </div>
            </div>
          ) : role === "cr" ? (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl bg-slate-50 p-4"><p className="text-xl font-bold text-slate-800">{resultRows.length}</p><p className="text-xs text-slate-500">Published marks</p></div>
                <div className="rounded-xl bg-slate-50 p-4"><p className="text-xl font-bold text-slate-800">{selectedAssessment.summary?.averageMarks ?? "—"}</p><p className="text-xs text-slate-500">Class average</p></div>
                <div className="rounded-xl bg-slate-50 p-4"><p className="text-xl font-bold text-slate-800">{selectedAssessment.maxMarks}</p><p className="text-xs text-slate-500">Maximum marks</p></div>
              </div>
              <ResultTable rows={resultRows} maxMarks={selectedAssessment.maxMarks} />
            </div>
          ) : isStudent ? (
            <div className="rounded-xl bg-blue-50 p-4 text-sm text-blue-800">
              Your published result: <strong>{Number.isFinite(selectedAssessment.myMark) ? selectedAssessment.myMark : "Not recorded"}</strong>
              {" "}of {selectedAssessment.maxMarks} marks
              {Number.isFinite(selectedAssessment.myMark) && ` (${percent(selectedAssessment.myMark, selectedAssessment.maxMarks)}%)`}.
            </div>
          ) : (
            <div className="space-y-3">
              <label className="block max-w-xs text-xs font-semibold text-slate-600">
                Filter results by student
                <select
                  value={studentResultFilter}
                  onChange={(event) => setStudentResultFilter(event.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"
                >
                  <option value="">All students</option>
                  {resultRows.map((row) => (
                    <option key={row.studentId} value={row.studentId}>
                      {row.studentName || row.studentNumber || row.studentId}
                    </option>
                  ))}
                </select>
              </label>
              <ResultTable rows={filteredResultRows} maxMarks={selectedAssessment.maxMarks} />
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function ResultTable({ rows, maxMarks }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full min-w-[520px] text-left text-xs">
        <thead className="bg-slate-50 text-slate-500">
          <tr>
            <th className="px-4 py-3 font-semibold">Student</th>
            <th className="px-4 py-3 font-semibold">Student ID</th>
            <th className="px-4 py-3 font-semibold">Obtained / {maxMarks}</th>
            <th className="px-4 py-3 font-semibold">Percentage</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => (
            <tr key={row.studentId}>
              <td className="px-4 py-3 font-medium text-slate-800">{row.studentName || "Student"}</td>
              <td className="px-4 py-3 text-slate-500">{row.studentNumber || "—"}</td>
              <td className="px-4 py-3 text-slate-700">{row.obtainedMarks ?? "—"}</td>
              <td className="px-4 py-3 text-slate-600">
                {percent(row.obtainedMarks, maxMarks) ?? "—"}
                {percent(row.obtainedMarks, maxMarks) != null ? "%" : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className="p-6 text-center text-sm text-slate-500">No marks available.</p>}
    </div>
  );
}
