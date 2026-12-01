"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Trophy,
  Upload,
  X,
} from "lucide-react";
import Swal from "sweetalert2";
import { getCurrentUser } from "@/lib/auth";
import { getCourses } from "@/lib/courseStorage";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001";
const MAX_FILE_SIZE = 15 * 1024 * 1024;
const INITIAL_FORM = {
  courseId: "",
  semester: "",
  facultyName: "",
  quizTitle: "",
  academicYear: "",
};

const request = async (path, options = {}) => {
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  const response = await fetch(`${API_URL}/api/quiz-papers${path}`, {
    ...options,
    credentials: "include",
    headers: {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...options.headers,
    },
  });
  let data = {};
  try {
    data = await response.json();
  } catch {}
  if (!response.ok) throw new Error(data.message || "Quiz Bank request failed.");
  return data;
};

const formatDate = (date) => {
  if (!date) return "Date unavailable";
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime())
    ? "Date unavailable"
    : parsed.toLocaleDateString([], { year: "numeric", month: "short", day: "numeric" });
};

const formatSize = (size) => Number(size) < 1024 * 1024
  ? `${Math.max(1, Math.round(Number(size) / 1024))} KB`
  : `${(Number(size) / (1024 * 1024)).toFixed(1)} MB`;

const statusClass = {
  approved: "bg-emerald-50 text-emerald-700",
  pending: "bg-amber-50 text-amber-700",
  rejected: "bg-rose-50 text-rose-700",
};

export default function QuizPapersLibrary({ role }) {
  const isAdmin = role === "admin";
  const [papers, setPapers] = useState([]);
  const [currentUserId, setCurrentUserId] = useState("");
  const [courses, setCourses] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [period, setPeriod] = useState("overall");
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("");
  const [semesterFilter, setSemesterFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [courseError, setCourseError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(INITIAL_FORM);
  const [selectedFile, setSelectedFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [previewPaper, setPreviewPaper] = useState(null);

  const activeCourses = useMemo(
    () => courses.filter((course) => course.status === "active"),
    [courses],
  );
  const filterCourses = isAdmin ? courses : activeCourses;

  const loadPapers = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const query = new URLSearchParams({ page: String(page), limit: "30" });
      if (search.trim()) query.set("search", search.trim());
      if (courseFilter) query.set("courseId", courseFilter);
      if (semesterFilter.trim()) query.set("semester", semesterFilter.trim());
      if (statusFilter) query.set("status", statusFilter);
      const data = await request(`?${query}`);
      if (!Array.isArray(data.papers) || !data.pagination) {
        throw new Error("Unexpected Quiz Bank response.");
      }
      setPapers(data.papers);
      setPagination(data.pagination);
    } catch (loadError) {
      setError(loadError.message || "Failed to load quiz papers.");
      setPapers([]);
    } finally {
      setLoading(false);
    }
  }, [courseFilter, page, search, semesterFilter, statusFilter]);

  const loadLeaderboard = useCallback(async () => {
    try {
      const data = await request(`/leaderboard?period=${period}`);
      setLeaderboard(Array.isArray(data.leaderboard) ? data.leaderboard : []);
    } catch (loadError) {
      setError(loadError.message || "Failed to load contributor leaderboard.");
      setLeaderboard([]);
    }
  }, [period]);

  const loadCourses = useCallback(async () => {
    try {
      const data = await getCourses();
      if (!Array.isArray(data)) throw new Error("Unexpected courses response.");
      setCourses(data);
      setCourseError("");
    } catch (loadError) {
      setCourseError(loadError.message || "Failed to load courses.");
      setCourses([]);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadPapers);
  }, [loadPapers]);

  useEffect(() => {
    void Promise.resolve().then(loadLeaderboard);
  }, [loadLeaderboard]);

  useEffect(() => {
    void Promise.resolve().then(loadCourses);
  }, [loadCourses]);

  useEffect(() => {
    getCurrentUser()
      .then((data) => setCurrentUserId(String(data.user?._id || "")))
      .catch((loadError) => setError(loadError.message || "Failed to verify your account."));
  }, []);

  const changeFilter = (setter) => (event) => {
    setter(event.target.value);
    setPage(1);
  };

  const openUploadForm = () => {
    setForm({ ...INITIAL_FORM, courseId: activeCourses[0]?._id || "" });
    setSelectedFile(null);
    setFormError("");
    setFormOpen(true);
  };

  const onFileChange = (event) => {
    const file = event.target.files?.[0] || null;
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (!file.name.toLowerCase().endsWith(".pdf") || (file.type && file.type !== "application/pdf")) {
      event.target.value = "";
      setSelectedFile(null);
      setFormError("Select a PDF file.");
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      event.target.value = "";
      setSelectedFile(null);
      setFormError("PDF files must be 15 MB or smaller.");
      return;
    }
    setFormError("");
    setSelectedFile(file);
  };

  const uploadPaper = async (event) => {
    event.preventDefault();
    if (saving) return;
    if (!selectedFile) {
      setFormError("Choose a PDF file to upload.");
      return;
    }
    const formData = new FormData();
    Object.entries(form).forEach(([key, value]) => formData.append(key, value));
    formData.append("file", selectedFile);
    try {
      setSaving(true);
      setFormError("");
      const result = await request("", { method: "POST", body: formData });
      setFormOpen(false);
      setNotice(result.message || "Quiz paper submitted for approval.");
      setPage(1);
      await loadPapers();
    } catch (uploadError) {
      setFormError(uploadError.message || "Failed to upload quiz paper.");
    } finally {
      setSaving(false);
    }
  };

  const reviewPaper = async (paper, status) => {
    let rejectionReason = "";
    if (status === "rejected") {
      const result = await Swal.fire({
        title: "Reject this upload?",
        input: "textarea",
        inputLabel: "Optional reason",
        inputAttributes: { maxlength: 1000 },
        showCancelButton: true,
        confirmButtonText: "Reject upload",
        confirmButtonColor: "#dc2626",
      });
      if (!result.isConfirmed) return;
      rejectionReason = result.value || "";
    } else {
      const result = await Swal.fire({
        icon: "question",
        title: "Approve this quiz paper?",
        text: "Approval awards contributor points.",
        showCancelButton: true,
        confirmButtonText: "Approve",
        confirmButtonColor: "#059669",
      });
      if (!result.isConfirmed) return;
    }
    try {
      const result = await request(`/${paper.id}/moderation`, {
        method: "PATCH",
        body: JSON.stringify({ status, rejectionReason }),
      });
      setNotice(result.message);
      await Promise.all([loadPapers(), loadLeaderboard()]);
    } catch (reviewError) {
      setError(reviewError.message || "Failed to review upload.");
    }
  };

  const removePaper = async (paper) => {
    const result = await Swal.fire({
      icon: "warning",
      title: "Remove this PDF?",
      text: isAdmin
        ? "This removes the paper from the archive and reverses any points it earned."
        : "You can remove your own pending or rejected upload.",
      showCancelButton: true,
      confirmButtonText: "Remove",
      confirmButtonColor: "#dc2626",
    });
    if (!result.isConfirmed) return;
    try {
      const response = await request(`/${paper.id}`, { method: "DELETE" });
      setNotice(response.message);
      await Promise.all([loadPapers(), loadLeaderboard()]);
    } catch (removeError) {
      setError(removeError.message || "Failed to remove quiz paper.");
    }
  };

  const filteredPapers = papers;
  const maxPages = Math.max(1, pagination.pages || 1);
  const previewUrl = previewPaper
    ? `${API_URL}/api/quiz-papers/${encodeURIComponent(previewPaper.id)}/file`
    : "";

  return (
    <section className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Community Quiz Bank</h2>
          <p className="mt-1 text-xs text-slate-500">Share and discover previous quiz papers for your courses.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { void loadPapers(); void loadLeaderboard(); }} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-600 disabled:opacity-50">
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
          <button type="button" onClick={openUploadForm} disabled={!activeCourses.length} className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">
            <Plus size={15} /> Upload PDF
          </button>
        </div>
      </div>

      {notice && <div role="status" className="flex items-center justify-between rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-700"><span>{notice}</span><button type="button" onClick={() => setNotice("")} aria-label="Dismiss notice"><X size={15} /></button></div>}
      {error && <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700"><span>{error}</span><button type="button" onClick={() => setError("")} className="font-bold underline">Dismiss</button></div>}
      {courseError && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{courseError}</div>}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 md:col-span-2 xl:col-span-1">
          <Search size={16} className="shrink-0 text-slate-400" />
          <input value={search} onChange={changeFilter(setSearch)} placeholder="Search course, faculty, title..." className="min-w-0 w-full bg-transparent text-xs outline-none" />
        </label>
        <select value={courseFilter} onChange={changeFilter(setCourseFilter)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs">
          <option value="">All courses</option>
          {filterCourses.map((course) => <option key={course._id} value={course._id}>{course.courseCode} - {course.title}</option>)}
        </select>
        <input value={semesterFilter} onChange={changeFilter(setSemesterFilter)} placeholder="Filter by semester" maxLength={100} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs outline-none" />
        <select value={statusFilter} onChange={changeFilter(setStatusFilter)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs">
          <option value="">Approved and my uploads</option>
          <option value="approved">Approved</option>
          <option value="pending">Pending</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[1, 2, 3].map((item) => <div key={item} className="h-56 animate-pulse rounded-2xl bg-slate-200" />)}</div>
      ) : filteredPapers.length ? (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredPapers.map((paper) => {
              const isOwner = paper.uploadedBy?.id === currentUserId;
              const canDelete = isAdmin || (isOwner && ["pending", "rejected"].includes(paper.status));
              return (
                <article key={paper.id} className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-5">
                  <div className="flex items-start justify-between gap-3">
                    <span className="rounded-md bg-blue-50 px-2 py-1 text-[10px] font-bold text-blue-700">{paper.courseCode || "Course"}</span>
                    <span className={`rounded-full px-2 py-1 text-[10px] font-bold capitalize ${statusClass[paper.status] || "bg-slate-100 text-slate-600"}`}>{paper.status}</span>
                  </div>
                  <h3 className="mt-4 line-clamp-2 text-sm font-bold text-slate-900">{paper.quizTitle || paper.originalFileName}</h3>
                  <p className="mt-1 text-xs text-slate-500">{paper.courseTitle}</p>
                  <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 text-[10px] text-slate-500">
                    <div><dt className="font-bold text-slate-400">Semester</dt><dd className="mt-0.5">{paper.semester}</dd></div>
                    <div><dt className="font-bold text-slate-400">Academic year</dt><dd className="mt-0.5">{paper.academicYear}</dd></div>
                    <div><dt className="font-bold text-slate-400">Faculty</dt><dd className="mt-0.5 truncate">{paper.facultyName}</dd></div>
                    <div><dt className="font-bold text-slate-400">Uploaded by</dt><dd className="mt-0.5 truncate">{paper.uploadedBy?.name || "Contributor"} · {paper.uploadedBy?.role || ""}</dd></div>
                  </dl>
                  <p className="mt-3 text-[10px] text-slate-400">{formatDate(paper.createdAt)} · {formatSize(paper.fileSize)} · {paper.downloadCount} download{paper.downloadCount === 1 ? "" : "s"}</p>
                  {paper.status === "rejected" && paper.rejectionReason && <p className="mt-3 rounded-lg bg-rose-50 p-2 text-[10px] text-rose-700">Reason: {paper.rejectionReason}</p>}
                  <div className="mt-auto flex flex-wrap gap-2 border-t border-slate-100 pt-4 mt-4">
                    <button type="button" onClick={() => setPreviewPaper(paper)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-bold text-slate-600"><ExternalLink size={13} /> Preview</button>
                    <a href={`${API_URL}/api/quiz-papers/${encodeURIComponent(paper.id)}/download`} className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-3 py-2 text-[10px] font-bold text-blue-700"><Download size={13} /> Download</a>
                    {isAdmin && paper.status === "pending" && <button type="button" onClick={() => reviewPaper(paper, "approved")} className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-3 py-2 text-[10px] font-bold text-emerald-700"><ShieldCheck size={13} /> Approve</button>}
                    {isAdmin && paper.status === "pending" && <button type="button" onClick={() => reviewPaper(paper, "rejected")} className="rounded-lg bg-rose-50 px-3 py-2 text-[10px] font-bold text-rose-700">Reject</button>}
                    {canDelete && <button type="button" onClick={() => removePaper(paper)} aria-label="Delete PDF" className="ml-auto rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={14} /></button>}
                  </div>
                </article>
              );
            })}
          </div>
          <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 sm:flex-row">
            <p className="text-xs text-slate-500">{pagination.total} paper{pagination.total === 1 ? "" : "s"} · Page {page} of {maxPages}</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1 || loading} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 disabled:opacity-40"><ChevronLeft size={14} /> Previous</button>
              <button type="button" onClick={() => setPage((value) => Math.min(maxPages, value + 1))} disabled={page >= maxPages || loading} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 disabled:opacity-40">Next <ChevronRight size={14} /></button>
            </div>
          </div>
        </>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <FileText size={28} className="mx-auto text-slate-300" />
          <p className="mt-3 text-sm font-bold text-slate-700">{error ? "Quiz papers could not be loaded" : "No quiz papers found"}</p>
          <p className="mt-1 text-xs text-slate-500">{error ? "Check your connection and try again." : "Upload a previous quiz PDF or adjust the search filters."}</p>
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600"><Trophy size={18} /></span><div><h3 className="text-sm font-bold text-slate-900">Contributor leaderboard</h3><p className="mt-1 text-[10px] text-slate-500">Points are awarded only after admin approval.</p></div></div>
          <select value={period} onChange={(event) => setPeriod(event.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"><option value="overall">Overall</option><option value="monthly">This month</option></select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left"><thead className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400"><tr><th className="px-5 py-3">Rank</th><th className="px-5 py-3">Contributor</th><th className="px-5 py-3">Approved uploads</th><th className="px-5 py-3">Points</th><th className="px-5 py-3">Badges</th></tr></thead>
            <tbody>{leaderboard.map((person) => <tr key={person.userId} className="border-b border-slate-50 last:border-0"><td className="px-5 py-3 text-xs font-bold text-slate-500">#{person.rank}</td><td className="px-5 py-3"><p className="text-xs font-bold text-slate-800">{person.name}</p><p className="mt-0.5 text-[10px] capitalize text-slate-400">{person.role}</p></td><td className="px-5 py-3 text-xs text-slate-600">{person.approvedUploadCount}</td><td className="px-5 py-3 text-xs font-bold text-blue-700">{person.points}</td><td className="px-5 py-3"><div className="flex flex-wrap gap-1">{person.badges.map((badge) => <span key={badge} className="rounded-full bg-amber-50 px-2 py-1 text-[9px] font-bold text-amber-700">{badge}</span>)}{!person.badges.length && <span className="text-[10px] text-slate-300">—</span>}</div></td></tr>)}
              {!leaderboard.length && <tr><td colSpan="5" className="px-5 py-8 text-center text-xs text-slate-400">No approved contributions yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {formOpen && <div className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4">
        <form onSubmit={uploadPaper} className="my-auto max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7">
          <div className="flex items-start justify-between gap-3"><div><h3 className="text-lg font-bold text-slate-900">Upload a previous quiz</h3><p className="mt-1 text-xs text-slate-500">Your PDF will be visible after admin approval.</p></div><button type="button" onClick={() => setFormOpen(false)} aria-label="Close upload form" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button></div>
          {formError && <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{formError}</p>}
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Course<select required value={form.courseId} onChange={(event) => setForm({ ...form, courseId: event.target.value })} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-normal"><option value="">Select a course</option>{activeCourses.map((course) => <option key={course._id} value={course._id}>{course.courseCode} - {course.title}</option>)}</select></label>
            <label className="text-xs font-semibold text-slate-600">Semester<input required maxLength={100} value={form.semester} onChange={(event) => setForm({ ...form, semester: event.target.value })} placeholder="Fall 2025" className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal" /></label>
            <label className="text-xs font-semibold text-slate-600">Academic year<input required maxLength={40} value={form.academicYear} onChange={(event) => setForm({ ...form, academicYear: event.target.value })} placeholder="2025–2026" className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal" /></label>
            <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Faculty name<input required maxLength={160} value={form.facultyName} onChange={(event) => setForm({ ...form, facultyName: event.target.value })} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal" /></label>
            <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Quiz title <span className="font-normal text-slate-400">(optional)</span><input maxLength={160} value={form.quizTitle} onChange={(event) => setForm({ ...form, quizTitle: event.target.value })} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal" /></label>
            <label className="text-xs font-semibold text-slate-600 sm:col-span-2">PDF file<input required type="file" accept=".pdf,application/pdf" onChange={onFileChange} className="mt-2 block w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-normal file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:text-xs file:font-bold file:text-blue-700" /><span className="mt-1 block text-[10px] font-normal text-slate-400">PDF only, maximum 15 MB{selectedFile ? ` · ${selectedFile.name} (${formatSize(selectedFile.size)})` : ""}</span></label>
          </div>
          <div className="mt-6 flex justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" onClick={() => setFormOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600">Cancel</button><button type="submit" disabled={saving || !activeCourses.length} className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"><Upload size={14} /> {saving ? "Uploading..." : "Submit for approval"}</button></div>
        </form>
      </div>}

      {previewPaper && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-3 sm:p-6">
        <section className="flex h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3"><div className="min-w-0"><h3 className="truncate text-sm font-bold text-slate-900">{previewPaper.quizTitle || previewPaper.originalFileName}</h3><p className="mt-0.5 text-[10px] text-slate-500">{previewPaper.courseCode} · {previewPaper.semester}</p></div><button type="button" onClick={() => setPreviewPaper(null)} aria-label="Close preview" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button></div>
          <iframe title={`Preview: ${previewPaper.originalFileName}`} src={previewUrl} className="min-h-0 flex-1 bg-slate-100" />
        </section>
      </div>}
    </section>
  );
}
