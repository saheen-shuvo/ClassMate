"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import Swal from "sweetalert2";
import { getCourses } from "@/lib/courseStorage";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001";
const PAGE_SIZE = 25;

const EMPTY_FORM = {
  questionText: "",
  questionType: "mcq",
  options: "",
  correctAnswer: "",
  explanation: "",
  difficulty: "medium",
  topic: "",
  courseId: "",
};

const TYPE_LABELS = {
  mcq: "Multiple choice",
  true_false: "True / False",
  short_answer: "Short answer",
};

const request = async (path, options = {}) => {
  const response = await fetch(`${API_URL}/api/questions${path}`, {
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
  if (!response.ok) throw new Error(data.message || "Question Bank request failed.");
  return data;
};

export default function QuestionBank({ role }) {
  const isStudent = role === "student";
  const [courses, setCourses] = useState([]);
  const [courseError, setCourseError] = useState("");
  const [questions, setQuestions] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [difficultyFilter, setDifficultyFilter] = useState("");
  const [topicFilter, setTopicFilter] = useState("");
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [selectedQuestion, setSelectedQuestion] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [success, setSuccess] = useState("");

  const activeCourses = useMemo(
    () => courses.filter((course) => course.status === "active"),
    [courses],
  );

  const loadCourses = useCallback(async () => {
    try {
      const data = await getCourses();
      if (!Array.isArray(data)) throw new Error("Unexpected courses response.");
      setCourses(data);
      setCourseError("");
    } catch (requestError) {
      setCourses([]);
      setCourseError(requestError.message || "Failed to load courses.");
    }
  }, []);

  const loadQuestions = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const query = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_SIZE),
      });
      if (search.trim()) query.set("search", search.trim());
      if (courseFilter) query.set("courseId", courseFilter);
      if (typeFilter) query.set("questionType", typeFilter);
      if (difficultyFilter) query.set("difficulty", difficultyFilter);
      if (topicFilter.trim()) query.set("topic", topicFilter.trim());

      const data = await request(`?${query}`);
      if (!Array.isArray(data.questions) || !data.pagination) {
        throw new Error("Unexpected Question Bank response.");
      }
      if (page > Math.max(1, data.pagination.pages || 1)) {
        setPage(Math.max(1, data.pagination.pages || 1));
        return;
      }
      setQuestions(data.questions);
      setPagination(data.pagination);
    } catch (requestError) {
      setError(requestError.message || "Failed to load questions.");
      setQuestions([]);
    } finally {
      setLoading(false);
    }
  }, [courseFilter, difficultyFilter, page, search, topicFilter, typeFilter]);

  useEffect(() => {
    void Promise.resolve().then(loadCourses);
  }, [loadCourses]);

  useEffect(() => {
    void Promise.resolve().then(loadQuestions);
  }, [loadQuestions]);

  const changeFilter = (setter) => (event) => {
    setter(event.target.value);
    setPage(1);
  };

  const openCreate = () => {
    setEditingId("");
    const selectedCourseIsActive = activeCourses.some((course) => course._id === courseFilter);
    setForm({
      ...EMPTY_FORM,
      courseId: (selectedCourseIsActive ? courseFilter : "") || activeCourses[0]?._id || "",
    });
    setFormError("");
    setFormOpen(true);
  };

  const openEdit = (question) => {
    setEditingId(question.id);
    setForm({
      questionText: question.questionText,
      questionType: question.questionType,
      options: (question.options || []).join("\n"),
      correctAnswer: question.correctAnswer || "",
      explanation: question.explanation || "",
      difficulty: question.difficulty,
      topic: question.topic,
      courseId: question.courseId,
    });
    setSelectedQuestion(null);
    setFormError("");
    setFormOpen(true);
  };

  const showDetails = async (question) => {
    try {
      setSelectedQuestion(null);
      setDetailLoading(true);
      const detail = await request(`/${encodeURIComponent(question.id)}`);
      setSelectedQuestion(detail);
    } catch (requestError) {
      setError(requestError.message || "Failed to load question details.");
    } finally {
      setDetailLoading(false);
    }
  };

  const saveQuestion = async (event) => {
    event.preventDefault();
    const options = form.questionType === "mcq"
      ? form.options.split("\n").map((option) => option.trim()).filter(Boolean)
      : [];
    try {
      setSaving(true);
      setFormError("");
      const payload = {
        ...form,
        options,
        questionText: form.questionText.trim(),
        topic: form.topic.trim(),
        explanation: form.explanation.trim(),
      };
      const isEditing = Boolean(editingId);
      await request(isEditing ? `/${encodeURIComponent(editingId)}` : "", {
        method: isEditing ? "PUT" : "POST",
        body: JSON.stringify(payload),
      });
      setFormOpen(false);
      setSuccess(isEditing ? "Question updated successfully." : "Question created successfully.");
      setPage(1);
      await loadQuestions();
    } catch (requestError) {
      setFormError(requestError.message || "Failed to save question.");
    } finally {
      setSaving(false);
    }
  };

  const deleteQuestion = async (question) => {
    const result = await Swal.fire({
      icon: "warning",
      title: "Delete question?",
      text: "This question will be permanently deleted.",
      showCancelButton: true,
      confirmButtonText: "Delete",
      cancelButtonText: "Cancel",
      confirmButtonColor: "#dc2626",
      reverseButtons: true,
    });
    if (!result.isConfirmed) return;

    try {
      await request(`/${encodeURIComponent(question.id)}`, { method: "DELETE" });
      setSelectedQuestion(null);
      setSuccess("Question deleted successfully.");
      await loadQuestions();
    } catch (requestError) {
      setError(requestError.message || "Failed to delete question.");
    }
  };

  const formOptions = form.questionType === "mcq"
    ? form.options.split("\n").map((option) => option.trim()).filter(Boolean)
    : [];
  const maxPages = Math.max(1, pagination.pages || 1);

  return (
    <section className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Question Bank</h2>
          <p className="mt-1 text-xs text-slate-500">
            {isStudent ? "Practice questions from your enrolled courses." : "Manage course questions and study resources."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => { void loadQuestions(); void loadCourses(); }}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-600 disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
          {!isStudent && (
            <button
              type="button"
              onClick={openCreate}
              disabled={!activeCourses.length}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Plus size={15} /> Add question
            </button>
          )}
        </div>
      </div>

      {success && (
        <div role="status" className="flex items-center justify-between rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-700">
          <span>{success}</span>
          <button type="button" onClick={() => setSuccess("")} aria-label="Dismiss success message"><X size={15} /></button>
        </div>
      )}
      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
          <span>{error}</span>
          <button type="button" onClick={loadQuestions} className="shrink-0 font-bold underline">Try again</button>
        </div>
      )}
      {courseError && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
          {courseError}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 sm:col-span-2 xl:col-span-1">
          <Search size={16} className="shrink-0 text-slate-400" />
          <input value={search} onChange={changeFilter(setSearch)} placeholder="Search questions..." className="min-w-0 w-full bg-transparent text-xs outline-none" />
        </label>
        <select value={courseFilter} onChange={changeFilter(setCourseFilter)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs">
          <option value="">All courses</option>
          {courses.map((course) => <option key={course._id} value={course._id}>{course.courseCode} - {course.title}</option>)}
        </select>
        <select value={typeFilter} onChange={changeFilter(setTypeFilter)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs">
          <option value="">All question types</option>
          {Object.entries(TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <input value={topicFilter} onChange={changeFilter(setTopicFilter)} placeholder="Filter by topic" className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs outline-none" />
        <select value={difficultyFilter} onChange={changeFilter(setDifficultyFilter)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs">
          <option value="">All difficulties</option>
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </select>
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((item) => <div key={item} className="h-48 animate-pulse rounded-2xl bg-slate-200" />)}
        </div>
      ) : questions.length ? (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {questions.map((question) => (
              <article key={question.id} className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-blue-50 px-2 py-1 text-[10px] font-bold text-blue-700">{question.courseCode || "Course"}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">{TYPE_LABELS[question.questionType]}</span>
                  <span className={`rounded-full px-2 py-1 text-[10px] font-semibold capitalize ${question.difficulty === "easy" ? "bg-emerald-50 text-emerald-700" : question.difficulty === "hard" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700"}`}>{question.difficulty}</span>
                </div>
                <button type="button" onClick={() => showDetails(question)} className="mt-4 text-left text-sm font-bold leading-relaxed text-slate-900 hover:text-blue-700">
                  {question.questionText}
                </button>
                <p className="mt-2 text-xs text-slate-500">{question.topic}</p>
                <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-4 mt-4">
                  <p className="min-w-0 truncate text-[10px] text-slate-400">
                    {question.createdBy?.name ? `By ${question.createdBy.name}` : "Contributor"} · {question.createdAt ? new Date(question.createdAt).toLocaleDateString() : "Date unavailable"}
                  </p>
                  <div className="flex shrink-0 items-center gap-1">
                    <button type="button" onClick={() => showDetails(question)} aria-label="View question details" className="rounded-lg p-2 text-slate-400 hover:bg-blue-50 hover:text-blue-700"><CircleHelp size={15} /></button>
                    {question.canManage && (
                      <>
                        <button type="button" onClick={() => openEdit(question)} aria-label="Edit question" className="rounded-lg p-2 text-slate-400 hover:bg-blue-50 hover:text-blue-700"><BookOpen size={15} /></button>
                        <button type="button" onClick={() => deleteQuestion(question)} aria-label="Delete question" className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button>
                      </>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
          <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 sm:flex-row">
            <p className="text-xs text-slate-500">{pagination.total} question{pagination.total === 1 ? "" : "s"} · Page {page} of {maxPages}</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1 || loading} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 disabled:opacity-40"><ChevronLeft size={14} /> Previous</button>
              <button type="button" onClick={() => setPage((current) => Math.min(maxPages, current + 1))} disabled={page >= maxPages || loading} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 disabled:opacity-40">Next <ChevronRight size={14} /></button>
            </div>
          </div>
        </>
      ) : !error ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <CircleHelp size={28} className="mx-auto text-slate-300" />
          <p className="mt-3 text-sm font-bold text-slate-700">{pagination.total ? "No questions on this page" : "No questions found"}</p>
          <p className="mt-1 text-xs text-slate-500">{pagination.total ? "Go to a previous page." : "Try changing the filters or add a question for an active course."}</p>
        </div>
      ) : null}

      {formOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4">
          <form onSubmit={saveQuestion} className="my-auto max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">{editingId ? "Edit question" : "Add a question"}</h3>
                <p className="mt-1 text-xs text-slate-500">Add a question to one of your active courses.</p>
              </div>
              <button type="button" onClick={() => setFormOpen(false)} aria-label="Close question form" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
            </div>

            {formError && <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{formError}</p>}
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                Question text
                <textarea value={form.questionText} onChange={(event) => setForm({ ...form, questionText: event.target.value })} required maxLength={3000} rows={3} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal" />
              </label>
              <label className="text-xs font-semibold text-slate-600">
                Course
                <select value={form.courseId} onChange={(event) => setForm({ ...form, courseId: event.target.value })} required disabled={Boolean(editingId)} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-normal disabled:bg-slate-50">
                  <option value="">Select a course</option>
                  {activeCourses.map((course) => <option key={course._id} value={course._id}>{course.courseCode} - {course.title}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-600">
                Question type
                <select value={form.questionType} onChange={(event) => setForm({ ...form, questionType: event.target.value, options: "", correctAnswer: "" })} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-normal">
                  {Object.entries(TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-600">
                Difficulty
                <select value={form.difficulty} onChange={(event) => setForm({ ...form, difficulty: event.target.value })} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-normal">
                  <option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-600">
                Topic / category
                <input value={form.topic} onChange={(event) => setForm({ ...form, topic: event.target.value })} required maxLength={120} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal" />
              </label>

              {form.questionType === "mcq" && (
                <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                  Options (one per line; 2–6 options)
                  <textarea value={form.options} onChange={(event) => setForm({ ...form, options: event.target.value })} required rows={4} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal" />
                </label>
              )}
              {form.questionType === "mcq" && (
                <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                  Correct answer
                  <select value={form.correctAnswer} onChange={(event) => setForm({ ...form, correctAnswer: event.target.value })} required className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-normal">
                    <option value="">Select the correct option</option>
                    {formOptions.map((option, index) => <option key={`${option}-${index}`} value={option}>{option}</option>)}
                  </select>
                </label>
              )}
              {form.questionType === "true_false" && (
                <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                  Correct answer
                  <select value={form.correctAnswer} onChange={(event) => setForm({ ...form, correctAnswer: event.target.value })} required className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-normal">
                    <option value="">Select an answer</option><option value="True">True</option><option value="False">False</option>
                  </select>
                </label>
              )}
              {form.questionType === "short_answer" && (
                <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                  Correct answer
                  <textarea value={form.correctAnswer} onChange={(event) => setForm({ ...form, correctAnswer: event.target.value })} required maxLength={1000} rows={2} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal" />
                </label>
              )}
              <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                Explanation <span className="font-normal text-slate-400">(optional)</span>
                <textarea value={form.explanation} onChange={(event) => setForm({ ...form, explanation: event.target.value })} maxLength={2000} rows={3} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal" />
              </label>
            </div>
            <div className="mt-6 flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button type="button" onClick={() => setFormOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600">Cancel</button>
              <button type="submit" disabled={saving} className="rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{saving ? "Saving..." : editingId ? "Save changes" : "Create question"}</button>
            </div>
          </form>
        </div>
      )}

      {(selectedQuestion || detailLoading) && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4">
          <section className="my-auto max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7">
            {detailLoading ? (
              <div className="space-y-4 py-8"><div className="h-5 w-1/3 animate-pulse rounded bg-slate-200" /><div className="h-20 animate-pulse rounded bg-slate-200" /></div>
            ) : selectedQuestion ? (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-wrap gap-2">
                    <span className="rounded-md bg-blue-50 px-2 py-1 text-[10px] font-bold text-blue-700">{selectedQuestion.courseCode}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">{TYPE_LABELS[selectedQuestion.questionType]}</span>
                    <span className="rounded-full bg-amber-50 px-2 py-1 text-[10px] font-semibold capitalize text-amber-700">{selectedQuestion.difficulty}</span>
                  </div>
                  <button type="button" onClick={() => setSelectedQuestion(null)} aria-label="Close question details" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
                </div>
                <h3 className="mt-5 whitespace-pre-wrap text-lg font-bold leading-relaxed text-slate-900">{selectedQuestion.questionText}</h3>
                <p className="mt-2 text-xs text-slate-500">Topic: {selectedQuestion.topic}</p>
                {selectedQuestion.options?.length > 0 && (
                  <ol className="mt-5 space-y-2">
                    {selectedQuestion.options.map((option, index) => <li key={`${option}-${index}`} className="rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-700">{String.fromCharCode(65 + index)}. {option}</li>)}
                  </ol>
                )}
                {!isStudent && selectedQuestion.correctAnswer !== undefined && (
                  <div className="mt-5 rounded-xl border border-emerald-100 bg-emerald-50 p-4">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">Correct answer</p>
                    <p className="mt-1 whitespace-pre-wrap text-sm font-semibold text-emerald-900">{selectedQuestion.correctAnswer}</p>
                  </div>
                )}
                {selectedQuestion.explanation && (
                  <div className="mt-4 rounded-xl bg-slate-50 p-4">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Explanation</p>
                    <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{selectedQuestion.explanation}</p>
                  </div>
                )}
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                  <p className="text-xs text-slate-500">Added by {selectedQuestion.createdBy?.name || "Contributor"}{selectedQuestion.createdBy?.role ? ` · ${selectedQuestion.createdBy.role}` : ""}</p>
                  <div className="flex gap-2">
                    {selectedQuestion.canManage && (
                      <>
                        <button type="button" onClick={() => openEdit(selectedQuestion)} className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600">Edit</button>
                        <button type="button" onClick={() => deleteQuestion(selectedQuestion)} className="inline-flex items-center gap-1 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"><Trash2 size={14} /> Delete</button>
                      </>
                    )}
                    <button type="button" onClick={() => setSelectedQuestion(null)} className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white">Close</button>
                  </div>
                </div>
              </>
            ) : null}
          </section>
        </div>
      )}
    </section>
  );
}
