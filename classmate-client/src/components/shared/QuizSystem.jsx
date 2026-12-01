/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  ClipboardCheck,
  FileText,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  X,
} from "lucide-react";
import Swal from "sweetalert2";
import { getCourses } from "@/lib/courseStorage";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001";
const EMPTY_FORM = {
  title: "",
  description: "",
  instructions: "",
  courseId: "",
  durationMinutes: "30",
  startsAt: "",
  endsAt: "",
  maximumAttempts: "1",
  status: "Draft",
  questions: [],
};
const TYPE_LABELS = {
  mcq: "Multiple choice",
  true_false: "True / False",
  short_answer: "Short answer",
};

const request = async (path, options = {}) => {
  const response = await fetch(`${API_URL}/api/quizzes${path}`, {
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
  if (!response.ok) throw new Error(data.message || "Quiz request failed.");
  return data;
};

const localDateTime = (date) => {
  if (!date) return "";
  const value = new Date(date);
  if (Number.isNaN(value.getTime())) return "";
  return new Date(value.getTime() - value.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

const formatDate = (date) => date
  ? new Date(date).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
  : "Not set";

const formatClock = (seconds) => {
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  const remainder = Math.max(0, seconds) % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
};

export default function QuizSystem({ role }) {
  const isStudent = role === "student";
  const [quizzes, setQuizzes] = useState([]);
  const [courses, setCourses] = useState([]);
  const [bankQuestions, setBankQuestions] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState("");
  const [activeAttempt, setActiveAttempt] = useState(null);
  const [activeQuestion, setActiveQuestion] = useState(0);
  const [selectedAttempt, setSelectedAttempt] = useState(null);
  const [gradeInputs, setGradeInputs] = useState({});
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [savingAnswer, setSavingAnswer] = useState(false);
  const [submittingUi, setSubmittingUi] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [tab, setTab] = useState("available");
  const timers = useRef({});
  const pendingSaves = useRef({});
  const submitting = useRef(false);

  const activeCourses = useMemo(
    () => courses.filter((course) => course.status === "active"),
    [courses],
  );
  const selectedQuestionMarks = form.questions.reduce((sum, question) => sum + Number(question.marks || 0), 0);

  const loadQuizzes = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const data = await request("");
      if (!Array.isArray(data)) throw new Error("Unexpected quiz response.");
      setQuizzes(data);
      setCurrentTime(Date.now());
    } catch (loadError) {
      setError(loadError.message || "Failed to load quizzes.");
      setQuizzes([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAttempts = useCallback(async () => {
    try {
      const data = await request("/attempts/mine");
      setAttempts(Array.isArray(data) ? data : []);
    } catch (loadError) {
      setError(loadError.message || "Failed to load attempt history.");
    }
  }, []);

  useEffect(() => {
    void loadQuizzes();
    if (isStudent) void loadAttempts();
    else {
      getCourses()
        .then((data) => {
          if (!Array.isArray(data)) throw new Error("Unexpected courses response.");
          setCourses(data);
        })
        .catch((loadError) => setError(loadError.message || "Failed to load courses."));
    }
  }, [isStudent, loadAttempts, loadQuizzes]);

  useEffect(() => {
    if (!activeAttempt || activeAttempt.status !== "in_progress") return undefined;
    const updateClock = () => {
      const seconds = Math.max(0, Math.ceil((new Date(activeAttempt.deadlineAt).getTime() - Date.now()) / 1000));
      setRemainingSeconds(seconds);
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, [activeAttempt]);

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const openCreate = () => {
    setEditingId("");
    setForm({ ...EMPTY_FORM, courseId: activeCourses[0]?._id || "" });
    setBankQuestions([]);
    setFormError("");
    setFormOpen(true);
  };

  const loadBankQuestions = async (courseId) => {
    if (!courseId) {
      setBankQuestions([]);
      return;
    }
    try {
      const query = new URLSearchParams({ courseId, limit: "100" });
      const response = await fetch(`${API_URL}/api/questions?${query}`, { credentials: "include" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Failed to load Question Bank.");
      setBankQuestions(Array.isArray(data.questions) ? data.questions : []);
    } catch (loadError) {
      setFormError(loadError.message || "Failed to load questions for this course.");
    }
  };

  const openEdit = async (quiz) => {
    setEditingId(quiz.id);
    setForm({
      title: quiz.title,
      description: quiz.description || "",
      instructions: quiz.instructions || "",
      courseId: quiz.courseId,
      durationMinutes: String(quiz.durationMinutes),
      startsAt: localDateTime(quiz.startsAt),
      endsAt: localDateTime(quiz.endsAt),
      maximumAttempts: String(quiz.maximumAttempts),
      status: quiz.status,
      questions: quiz.questions.map((question) => ({
        questionId: question.questionId,
        marks: String(question.marks),
      })),
    });
    setFormError("");
    setFormOpen(true);
    await loadBankQuestions(quiz.courseId);
  };

  const submitForm = async (event) => {
    event.preventDefault();
    setFormError("");
    const questions = form.questions.map((question) => ({
      questionId: question.questionId,
      marks: Number(question.marks),
    }));
    try {
      setSaving(true);
      const payload = {
        ...form,
        durationMinutes: Number(form.durationMinutes),
        maximumAttempts: Number(form.maximumAttempts),
        startsAt: new Date(form.startsAt).toISOString(),
        endsAt: new Date(form.endsAt).toISOString(),
        questions,
        totalMarks: selectedQuestionMarks,
      };
      await request(editingId ? `/${editingId}` : "", {
        method: editingId ? "PUT" : "POST",
        body: JSON.stringify(payload),
      });
      setFormOpen(false);
      setSuccess(editingId ? "Quiz updated." : "Quiz created as a draft.");
      await loadQuizzes();
    } catch (saveError) {
      setFormError(saveError.message || "Failed to save quiz.");
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (quiz, status) => {
    try {
      await request(`/${quiz.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setSuccess(`Quiz ${status.toLowerCase()}.`);
      await loadQuizzes();
    } catch (actionError) {
      setError(actionError.message || "Could not change quiz status.");
    }
  };

  const removeQuiz = async (quiz) => {
    const confirmation = await Swal.fire({
      icon: "warning",
      title: "Delete this quiz?",
      text: "Quizzes with attempts cannot be deleted.",
      showCancelButton: true,
      confirmButtonText: "Delete",
      confirmButtonColor: "#dc2626",
    });
    if (!confirmation.isConfirmed) return;
    try {
      await request(`/${quiz.id}`, { method: "DELETE" });
      setSuccess("Quiz deleted.");
      await loadQuizzes();
    } catch (actionError) {
      setError(actionError.message || "Could not delete quiz.");
    }
  };

  const loadAttempt = async (id) => {
    try {
      const data = await request(`/attempts/${id}`);
      if (data.status === "in_progress") {
        setActiveAttempt(data);
        setActiveQuestion(0);
        setTab("available");
      } else {
        setSelectedAttempt(data);
      }
    } catch (loadError) {
      setError(loadError.message || "Could not load this attempt.");
    }
  };

  const startQuiz = async (quiz) => {
    const confirmation = await Swal.fire({
      icon: "question",
      title: quiz.title,
      text: [
        quiz.description,
        quiz.instructions ? `Instructions: ${quiz.instructions}` : "",
        `${quiz.durationMinutes} minutes · ${quiz.totalMarks} marks · ${quiz.maximumAttempts} maximum attempts.`,
        `Available until ${formatDate(quiz.endsAt)}.`,
      ].filter(Boolean).join("\n\n"),
      showCancelButton: true,
      confirmButtonText: "Start quiz",
      confirmButtonColor: "#2563eb",
    });
    if (!confirmation.isConfirmed) return;
    try {
      const data = await request(`/${quiz.id}/attempts`, { method: "POST", body: "{}" });
      setActiveAttempt(data.attempt);
      setActiveQuestion(0);
      setSuccess("");
      await loadQuizzes();
      await loadAttempts();
    } catch (startError) {
      setError(startError.message || "Could not start quiz.");
    }
  };

  const activeAttemptId = activeAttempt?.id;
  const saveAnswer = useCallback(async (questionId, answer) => {
    const save = request(`/attempts/${activeAttemptId}/answers`, {
      method: "PUT",
      body: JSON.stringify({ questionId, answer }),
    });
    pendingSaves.current[questionId] = save;
    setSavingAnswer(true);
    try {
      await save;
    } finally {
      if (pendingSaves.current[questionId] === save) delete pendingSaves.current[questionId];
      setSavingAnswer(Object.keys(pendingSaves.current).length > 0);
    }
  }, [activeAttemptId]);

  const answerChanged = (questionId, answer) => {
    setActiveAttempt((current) => current && ({
      ...current,
      questions: current.questions.map((question) => (
        question.questionId === questionId ? { ...question, answer } : question
      )),
    }));
    clearTimeout(timers.current[questionId]);
    timers.current[questionId] = setTimeout(() => {
      void saveAnswer(questionId, answer).catch((saveError) => {
        setError(saveError.message || "Answer could not be saved.");
      });
    }, 450);
  };

  const submitActiveAttempt = useCallback(async (automatic = false) => {
    if (!activeAttempt || submitting.current) return;
    submitting.current = true;
    setSubmittingUi(true);
    try {
      if (!automatic) {
        const questions = activeAttempt.questions;
        Object.values(timers.current).forEach(clearTimeout);
        timers.current = {};
        await Promise.all(questions.map((question) => saveAnswer(question.questionId, question.answer || "")));
      } else {
        Object.values(timers.current).forEach(clearTimeout);
        timers.current = {};
      }
      const data = await request(`/attempts/${activeAttempt.id}/submit`, {
        method: "POST",
        body: "{}",
      });
      setActiveAttempt(data.attempt);
      setSuccess("Your quiz has been submitted.");
      await loadAttempts();
      await loadQuizzes();
    } catch (submitError) {
      setError(submitError.message || "Could not submit quiz.");
    } finally {
      submitting.current = false;
      setSubmittingUi(false);
    }
  }, [activeAttempt, loadAttempts, loadQuizzes, saveAnswer]);

  useEffect(() => {
    if (
      activeAttempt?.status === "in_progress" &&
      remainingSeconds === 0 &&
      new Date(activeAttempt.deadlineAt).getTime() <= Date.now() &&
      !submitting.current
    ) {
      void submitActiveAttempt(true);
    }
  }, [activeAttempt, remainingSeconds, submitActiveAttempt]);

  const confirmSubmit = async () => {
    const confirmation = await Swal.fire({
      icon: "warning",
      title: "Submit quiz?",
      text: "You will not be able to change your answers after submitting.",
      showCancelButton: true,
      confirmButtonText: "Submit",
      confirmButtonColor: "#2563eb",
    });
    if (confirmation.isConfirmed) await submitActiveAttempt(false);
  };

  const loadQuizSubmissions = async (quiz) => {
    try {
      const data = await request(`/${quiz.id}/attempts`);
      setAttempts(data);
      setSelectedAttempt({ quizTitle: quiz.title, list: data });
    } catch (loadError) {
      setError(loadError.message || "Could not load quiz submissions.");
    }
  };

  const openSubmission = (attempt) => {
    setGradeInputs(Object.fromEntries((attempt.questions || [])
      .filter((question) => question.questionType === "short_answer" && question.gradingStatus === "pending")
      .map((question) => [question.questionId, {
        marks: "",
        feedback: "",
      }])));
    setSelectedAttempt(attempt);
  };

  const submitGrades = async (attempt) => {
    const grades = Object.entries(gradeInputs).map(([questionId, input]) => ({
      questionId,
      marks: Number(input.marks),
      feedback: input.feedback || "",
    })).filter((grade) => gradeInputs[grade.questionId]?.marks !== "");
    if (!grades.length) {
      setError("Enter marks for at least one pending short answer.");
      return;
    }
    try {
      const data = await request(`/attempts/${attempt.id}/grade`, {
        method: "POST",
        body: JSON.stringify({ grades }),
      });
      setSelectedAttempt(data.attempt);
      setSuccess("Grades saved.");
      if (isStudent) await loadAttempts();
    } catch (gradeError) {
      setError(gradeError.message || "Could not save grades.");
    }
  };

  const toggleQuestion = (question) => {
    setForm((current) => {
      const exists = current.questions.some((item) => item.questionId === question.id);
      return {
        ...current,
        questions: exists
          ? current.questions.filter((item) => item.questionId !== question.id)
          : [...current.questions, { questionId: question.id, marks: "1" }],
      };
    });
  };

  if (activeAttempt?.status === "in_progress") {
    const question = activeAttempt.questions[activeQuestion];
    return (
      <section className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Quiz attempt</h2>
            <p className="mt-1 text-xs text-slate-500">Attempt {activeAttempt.attemptNumber} · {activeAttempt.totalMarks} marks</p>
          </div>
          <div className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold ${remainingSeconds < 60 ? "bg-rose-50 text-rose-700" : "bg-blue-50 text-blue-700"}`}>
            <Clock3 size={17} /> {formatClock(remainingSeconds)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Question {activeQuestion + 1} of {activeAttempt.questions.length}</p>
            <p className="text-xs font-semibold text-slate-500">{question.points} marks · {TYPE_LABELS[question.questionType]}</p>
          </div>
          <h3 className="mt-5 whitespace-pre-wrap text-base font-bold leading-relaxed text-slate-900">{question.questionText}</h3>
          {question.questionType === "short_answer" ? (
            <textarea
              value={question.answer || ""}
              onChange={(event) => answerChanged(question.questionId, event.target.value)}
              maxLength={5000}
              rows={6}
              placeholder="Type your answer..."
              className="mt-5 w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-blue-400"
            />
          ) : (
            <div className="mt-5 space-y-3">
              {question.options.map((option) => (
                <label key={option} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 text-sm ${question.answer === option ? "border-blue-300 bg-blue-50 text-blue-900" : "border-slate-200 text-slate-700"}`}>
                  <input
                    type="radio"
                    name={`question-${question.questionId}`}
                    value={option}
                    checked={question.answer === option}
                    onChange={() => answerChanged(question.questionId, option)}
                  />
                  {option}
                </label>
              ))}
            </div>
          )}
          <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
            <span className="text-[11px] text-slate-400">{savingAnswer ? "Saving answer..." : "Answers save automatically"}</span>
            <div className="flex gap-2">
              <button type="button" disabled={activeQuestion === 0} onClick={() => setActiveQuestion((index) => index - 1)} className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 disabled:opacity-40"><ChevronLeft size={14} /> Previous</button>
              {activeQuestion < activeAttempt.questions.length - 1 ? (
                <button type="button" onClick={() => setActiveQuestion((index) => index + 1)} className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white">Next <ChevronRight size={14} /></button>
              ) : (
                <button type="button" onClick={confirmSubmit} disabled={submittingUi} className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"><Send size={14} /> Submit quiz</button>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {activeAttempt.questions.map((item, index) => (
            <button key={item.questionId} type="button" onClick={() => setActiveQuestion(index)} className={`h-9 w-9 rounded-lg text-xs font-bold ${index === activeQuestion ? "bg-blue-600 text-white" : item.answer ? "bg-emerald-50 text-emerald-700" : "bg-white text-slate-500 ring-1 ring-slate-200"}`}>{index + 1}</button>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{isStudent ? "My quizzes" : "Quiz management"}</h2>
          <p className="mt-1 text-xs text-slate-500">{isStudent ? "Take scheduled quizzes and review your submitted attempts." : "Create course assessments using existing Question Bank entries."}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => { void loadQuizzes(); if (isStudent) void loadAttempts(); }} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-600 disabled:opacity-50"><RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh</button>
          {!isStudent && <button type="button" onClick={openCreate} disabled={!activeCourses.length} className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"><Plus size={15} /> Create quiz</button>}
        </div>
      </div>

      {success && <div role="status" className="flex items-center justify-between rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-700"><span>{success}</span><button type="button" onClick={() => setSuccess("")} aria-label="Dismiss message"><X size={15} /></button></div>}
      {error && <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700"><span>{error}</span><button type="button" onClick={() => setError("")} className="shrink-0 font-bold underline">Dismiss</button></div>}

      {isStudent && <div className="flex gap-2 border-b border-slate-200">
        {[["available", "Available quizzes"], ["history", "Attempt history"]].map(([value, label]) => <button key={value} type="button" onClick={() => setTab(value)} className={`border-b-2 px-3 py-2 text-xs font-bold ${tab === value ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500"}`}>{label}</button>)}
      </div>}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2"><div className="h-40 animate-pulse rounded-2xl bg-slate-200" /><div className="h-40 animate-pulse rounded-2xl bg-slate-200" /></div>
      ) : isStudent && tab === "history" ? (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full min-w-[640px] text-left"><thead className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400"><tr><th className="px-5 py-4">Quiz</th><th className="px-5 py-4">Attempt</th><th className="px-5 py-4">Status</th><th className="px-5 py-4">Result</th><th className="px-5 py-4">Action</th></tr></thead>
            <tbody>{attempts.length ? attempts.map((attempt) => <tr key={attempt.id} className="border-b border-slate-50 last:border-0"><td className="px-5 py-4 text-xs font-bold text-slate-800">{attempt.quizTitle}</td><td className="px-5 py-4 text-xs text-slate-500">#{attempt.attemptNumber}</td><td className="px-5 py-4 text-xs text-slate-500 capitalize">{attempt.status.replace("_", " ")}{attempt.gradingStatus === "pending" && attempt.status === "submitted" ? " · grading pending" : ""}</td><td className="px-5 py-4 text-xs text-slate-600">{attempt.obtainedMarks == null ? "Pending" : `${attempt.obtainedMarks} / ${attempt.totalMarks}`}</td><td className="px-5 py-4"><button type="button" onClick={() => loadAttempt(attempt.id)} className="rounded-lg bg-blue-50 px-3 py-2 text-[10px] font-bold text-blue-700">{attempt.status === "in_progress" ? "Resume" : "View result"}</button></td></tr>) : <tr><td colSpan="5" className="px-5 py-12 text-center text-xs text-slate-400">No quiz attempts yet.</td></tr>}</tbody>
          </table>
        </div>
      ) : isStudent ? (
        quizzes.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{quizzes.map((quiz) => {
          const started = quiz.latestAttempt?.status === "in_progress";
          const startsAt = new Date(quiz.startsAt);
          const endsAt = new Date(quiz.endsAt);
          const available = currentTime >= startsAt.getTime() && currentTime < endsAt.getTime();
          const exhausted = quiz.attemptsUsed >= quiz.maximumAttempts;
          return <article key={quiz.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-start justify-between gap-3"><span className="rounded-md bg-blue-50 px-2 py-1 text-[10px] font-bold text-blue-700">{quiz.courseCode}</span><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${available ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{available ? "Available now" : currentTime < startsAt.getTime() ? "Upcoming" : "Closed"}</span></div>
            <h3 className="mt-4 text-base font-bold text-slate-900">{quiz.title}</h3>
            <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-500">{quiz.description || "No description provided."}</p>
            <div className="mt-4 grid grid-cols-2 gap-2 text-[11px] text-slate-500"><span>{quiz.totalMarks} marks</span><span>{quiz.durationMinutes} minutes</span><span>Attempts: {quiz.attemptsUsed}/{quiz.maximumAttempts}</span><span>Until {formatDate(quiz.endsAt)}</span></div>
            {quiz.latestAttempt?.obtainedMarks != null && <p className="mt-3 text-xs font-semibold text-emerald-700">Latest result: {quiz.latestAttempt.obtainedMarks} / {quiz.totalMarks}</p>}
            <div className="mt-auto pt-5">{started ? <button type="button" onClick={() => loadAttempt(quiz.latestAttempt.id)} className="w-full rounded-xl bg-blue-600 px-3 py-2.5 text-xs font-bold text-white">Resume attempt</button> : <button type="button" onClick={() => startQuiz(quiz)} disabled={!available || exhausted} className="w-full rounded-xl bg-blue-600 px-3 py-2.5 text-xs font-bold text-white disabled:bg-slate-200 disabled:text-slate-500">{exhausted ? "No attempts remaining" : available ? "View instructions & start" : "Not available yet"}</button>}</div>
          </article>;
        })}</div> : <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center"><ClipboardCheck size={28} className="mx-auto text-slate-300" /><p className="mt-3 text-sm font-bold text-slate-700">No quizzes available</p><p className="mt-1 text-xs text-slate-500">Published course quizzes will appear here.</p></div>
      ) : quizzes.length ? (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full min-w-[820px] text-left"><thead className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400"><tr><th className="px-5 py-4">Quiz</th><th className="px-5 py-4">Course</th><th className="px-5 py-4">Schedule</th><th className="px-5 py-4">Marks / Attempts</th><th className="px-5 py-4">Status</th><th className="px-5 py-4">Actions</th></tr></thead>
            <tbody>{quizzes.map((quiz) => <tr key={quiz.id} className="border-b border-slate-50 last:border-0"><td className="px-5 py-4"><p className="text-xs font-bold text-slate-800">{quiz.title}</p><p className="mt-1 text-[10px] text-slate-400">{quiz.questions.length} questions</p></td><td className="px-5 py-4 text-xs text-slate-500">{quiz.courseCode}</td><td className="px-5 py-4 text-[10px] text-slate-500">{formatDate(quiz.startsAt)}<br />to {formatDate(quiz.endsAt)}</td><td className="px-5 py-4 text-xs text-slate-500">{quiz.totalMarks} marks · {quiz.maximumAttempts} attempts</td><td className="px-5 py-4"><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${quiz.status === "Published" ? "bg-emerald-50 text-emerald-700" : quiz.status === "Closed" ? "bg-slate-100 text-slate-500" : "bg-amber-50 text-amber-700"}`}>{quiz.status}</span></td><td className="px-5 py-4"><div className="flex flex-wrap gap-1"><button type="button" onClick={() => loadQuizSubmissions(quiz)} title="View submissions" className="rounded-lg p-2 text-slate-500 hover:bg-blue-50 hover:text-blue-700"><FileText size={15} /></button><button type="button" onClick={() => changeStatus(quiz, quiz.status === "Published" ? "Closed" : "Published")} title={quiz.status === "Published" ? "Close quiz" : "Publish quiz"} className="rounded-lg bg-blue-50 px-2.5 py-1.5 text-[10px] font-bold text-blue-700">{quiz.status === "Published" ? "Close" : "Publish"}</button><button type="button" onClick={() => openEdit(quiz)} title="Edit quiz" className="rounded-lg p-2 text-slate-500 hover:bg-blue-50 hover:text-blue-700"><Pencil size={15} /></button><button type="button" onClick={() => removeQuiz(quiz)} title="Delete quiz" className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button></div></td></tr>)}</tbody>
          </table>
        </div>
      ) : <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center"><ClipboardCheck size={28} className="mx-auto text-slate-300" /><p className="mt-3 text-sm font-bold text-slate-700">No quizzes created</p><p className="mt-1 text-xs text-slate-500">Create a quiz with questions from the Question Bank.</p></div>}

      {formOpen && <div className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4"><form onSubmit={submitForm} className="my-auto max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7">
        <div className="flex items-start justify-between"><div><h3 className="text-lg font-bold text-slate-900">{editingId ? "Edit quiz" : "Create quiz"}</h3><p className="mt-1 text-xs text-slate-500">Choose existing Question Bank questions and assign marks.</p></div><button type="button" onClick={() => setFormOpen(false)} aria-label="Close form" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button></div>
        {formError && <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{formError}</p>}
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Title<input required maxLength={160} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal" /></label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Description<textarea maxLength={3000} rows={2} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal" /></label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Instructions<textarea maxLength={5000} rows={3} value={form.instructions} onChange={(event) => setForm({ ...form, instructions: event.target.value })} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal" /></label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Course<select required disabled={Boolean(editingId)} value={form.courseId} onChange={(event) => { setForm({ ...form, courseId: event.target.value, questions: [] }); void loadBankQuestions(event.target.value); }} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-normal disabled:bg-slate-50"><option value="">Select a course</option>{activeCourses.map((course) => <option key={course._id} value={course._id}>{course.courseCode} - {course.title}</option>)}</select></label>
          <label className="text-xs font-semibold text-slate-600">Duration (minutes)<input required type="number" min="1" max="1440" value={form.durationMinutes} onChange={(event) => setForm({ ...form, durationMinutes: event.target.value })} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal" /></label>
          <label className="text-xs font-semibold text-slate-600">Maximum attempts<input required type="number" min="1" max="20" value={form.maximumAttempts} onChange={(event) => setForm({ ...form, maximumAttempts: event.target.value })} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal" /></label>
          <label className="text-xs font-semibold text-slate-600">Starts at<input required type="datetime-local" value={form.startsAt} onChange={(event) => setForm({ ...form, startsAt: event.target.value })} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal" /></label>
          <label className="text-xs font-semibold text-slate-600">Ends at<input required type="datetime-local" value={form.endsAt} onChange={(event) => setForm({ ...form, endsAt: event.target.value })} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal" /></label>
        </div>
        <div className="mt-5 rounded-xl border border-slate-200">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3"><div><p className="text-xs font-bold text-slate-800">Question Bank</p><p className="mt-1 text-[10px] text-slate-400">Total selected marks: {selectedQuestionMarks}</p></div></div>
          <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto">
            {bankQuestions.map((question) => {
              const selected = form.questions.some((item) => item.questionId === question.id);
              const current = form.questions.find((item) => item.questionId === question.id);
              return <div key={question.id} className="flex items-start gap-3 px-4 py-3">
                <input type="checkbox" checked={selected} onChange={() => toggleQuestion(question)} className="mt-1" />
                <div className="min-w-0 flex-1"><p className="line-clamp-2 text-xs font-semibold text-slate-700">{question.questionText}</p><p className="mt-1 text-[10px] text-slate-400">{TYPE_LABELS[question.questionType]} · {question.topic}</p></div>
                {selected && <label className="shrink-0 text-[10px] font-semibold text-slate-500">Marks<input required type="number" min="0.01" step="0.01" max="10000" value={current.marks} onChange={(event) => setForm((value) => ({ ...value, questions: value.questions.map((item) => item.questionId === question.id ? { ...item, marks: event.target.value } : item) }))} className="mt-1 w-20 rounded-lg border border-slate-200 px-2 py-1.5 text-xs" /></label>}
              </div>;
            })}
            {!bankQuestions.length && <p className="px-4 py-7 text-center text-xs text-slate-400">{form.courseId ? "No Question Bank entries found for this course." : "Select a course to browse questions."}</p>}
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" onClick={() => setFormOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600">Cancel</button><button type="submit" disabled={saving || !form.questions.length} className="rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{saving ? "Saving..." : editingId ? "Save changes" : "Create draft"}</button></div>
      </form></div>}

      {selectedAttempt && <div className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4"><section className="my-auto max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7">
        <div className="flex items-start justify-between gap-3"><div><h3 className="text-lg font-bold text-slate-900">{selectedAttempt.list ? `${selectedAttempt.quizTitle} submissions` : selectedAttempt.quizTitle || (isStudent ? "Quiz result" : `Attempt ${selectedAttempt.attemptNumber}`)}</h3><p className="mt-1 text-xs text-slate-500">{selectedAttempt.list ? `${selectedAttempt.list.length} submission(s)` : `${selectedAttempt.obtainedMarks ?? "Pending"} / ${selectedAttempt.totalMarks} marks · ${selectedAttempt.gradingStatus || "pending"} grading`}</p></div><button type="button" onClick={() => setSelectedAttempt(null)} aria-label="Close result" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button></div>
        {selectedAttempt.list ? <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[560px] text-left"><thead className="border-b border-slate-100 text-[10px] uppercase text-slate-400"><tr><th className="py-3">Student</th><th className="py-3">Attempt</th><th className="py-3">Status</th><th className="py-3">Score</th><th className="py-3">Review</th></tr></thead><tbody>{selectedAttempt.list.map((attempt) => <tr key={attempt.id} className="border-b border-slate-50"><td className="py-3 text-xs font-semibold text-slate-700">{attempt.student.name || attempt.student.email}</td><td className="py-3 text-xs text-slate-500">#{attempt.attemptNumber}</td><td className="py-3 text-xs text-slate-500">{attempt.status}</td><td className="py-3 text-xs text-slate-500">{attempt.obtainedMarks ?? "Pending"} / {attempt.totalMarks}</td><td className="py-3"><button type="button" disabled={attempt.status !== "submitted"} onClick={() => openSubmission(attempt)} className="rounded-lg bg-blue-50 px-3 py-1.5 text-[10px] font-bold text-blue-700 disabled:opacity-40">Review</button></td></tr>)}{!selectedAttempt.list.length && <tr><td colSpan="5" className="py-8 text-center text-xs text-slate-400">No submissions yet.</td></tr>}</tbody></table></div> : <>
          <div className="mt-5 space-y-4">{(selectedAttempt.questions || []).map((question, index) => {
            const gradeInput = gradeInputs[question.questionId];
            const canGrade = !isStudent && question.questionType === "short_answer" && question.gradingStatus === "pending" && selectedAttempt.status === "submitted";
            return <article key={question.questionId} className="rounded-xl border border-slate-200 p-4"><div className="flex items-center justify-between gap-2"><p className="text-[10px] font-bold uppercase text-slate-400">Question {index + 1} · {question.points} marks</p>{question.awardedMarks != null && <span className="text-xs font-bold text-blue-700">{question.awardedMarks}/{question.points}</span>}</div><p className="mt-2 whitespace-pre-wrap text-sm font-semibold text-slate-800">{question.questionText}</p><p className="mt-3 whitespace-pre-wrap text-xs text-slate-600"><strong>Response:</strong> {question.answer || "(No answer)"}</p>{question.correctAnswer !== undefined && <p className="mt-2 text-xs text-emerald-700"><strong>Correct answer:</strong> {question.correctAnswer}</p>}{question.feedback && <p className="mt-2 text-xs text-slate-500"><strong>Feedback:</strong> {question.feedback}</p>}{canGrade && <div className="mt-4 grid gap-3 sm:grid-cols-[120px_1fr]"><label className="text-[10px] font-semibold text-slate-500">Marks (0–{question.points})<input type="number" min="0" max={question.points} step="0.01" value={gradeInput?.marks ?? ""} onChange={(event) => setGradeInputs((value) => ({ ...value, [question.questionId]: { ...value[question.questionId], marks: event.target.value } }))} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 text-xs" /></label><label className="text-[10px] font-semibold text-slate-500">Feedback<input maxLength="2000" value={gradeInput?.feedback ?? ""} onChange={(event) => setGradeInputs((value) => ({ ...value, [question.questionId]: { ...value[question.questionId], feedback: event.target.value } }))} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 text-xs" /></label></div>}</article>;
          })}</div>
          {!isStudent && Object.keys(gradeInputs).length > 0 && <button type="button" onClick={() => submitGrades(selectedAttempt)} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white"><Check size={14} /> Save manual grades</button>}
        </>}
        <div className="mt-5 flex justify-end border-t border-slate-100 pt-4"><button type="button" onClick={() => setSelectedAttempt(null)} className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700">Close</button></div>
      </section></div>}
    </section>
  );
}
