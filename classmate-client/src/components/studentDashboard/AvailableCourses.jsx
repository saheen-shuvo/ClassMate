/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BookOpen, RefreshCw, Search, X } from "lucide-react";
import {
  createEnrollmentRequest,
  getAvailableCourses,
} from "@/lib/enrollmentStorage";

const statusDetails = {
  "not-requested": { label: "Not Requested", style: "bg-slate-100 text-slate-600" },
  pending: { label: "Pending", style: "bg-amber-50 text-amber-700" },
  approved: { label: "Approved", style: "bg-emerald-50 text-emerald-700" },
  rejected: { label: "Rejected", style: "bg-rose-50 text-rose-700" },
  enrolled: { label: "Enrolled", style: "bg-blue-50 text-blue-700" },
};

export default function AvailableCourses() {
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("all");
  const [selectedCourse, setSelectedCourse] = useState(null);
  const [requestingId, setRequestingId] = useState("");
  const [success, setSuccess] = useState("");

  const loadCourses = useCallback(async () => {
    try {
      setLoading(true);
      const data = await getAvailableCourses();
      if (!Array.isArray(data)) throw new Error("Unexpected available courses response.");
      setCourses(data);
      setError("");
    } catch (requestError) {
      setError(requestError.message || "Failed to load available courses.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCourses();
  }, [loadCourses]);

  const departments = useMemo(
    () => [...new Set(courses.map((course) => course.department).filter(Boolean))].sort(),
    [courses],
  );
  const filteredCourses = useMemo(() => {
    const query = search.trim().toLowerCase();
    return courses.filter((course) =>
      (department === "all" || course.department === department) &&
      (!query || [
        course.courseCode,
        course.title,
        course.department,
        course.semester,
        course.academicYear,
        course.faculty?.name,
      ].some((value) => String(value || "").toLowerCase().includes(query))),
    );
  }, [courses, department, search]);

  const submitRequest = async (course) => {
    if (requestingId) return;
    try {
      setRequestingId(course._id);
      setError("");
      await createEnrollmentRequest(course._id);
      setCourses((current) => current.map((item) =>
        item._id === course._id ? { ...item, enrollmentStatus: "pending" } : item,
      ));
      setSelectedCourse((current) =>
        current?._id === course._id ? { ...current, enrollmentStatus: "pending" } : current,
      );
      setSuccess(`Request submitted for ${course.courseCode}.`);
    } catch (requestError) {
      setError(requestError.message || "Failed to submit enrollment request.");
    } finally {
      setRequestingId("");
    }
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Available Courses</h2>
          <p className="mt-1 text-xs text-slate-500">Explore active courses and request enrollment.</p>
        </div>
        <button onClick={loadCourses} disabled={loading} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 disabled:opacity-50">
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
        </button>
      </div>

      {success && (
        <div role="status" className="flex items-center justify-between rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-700">
          {success}
          <button onClick={() => setSuccess("")} aria-label="Dismiss success message"><X size={15} /></button>
        </div>
      )}
      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
          <span>{error}</span><button onClick={loadCourses} className="shrink-0 font-bold underline">Try again</button>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
          <Search size={16} className="text-slate-400" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search course, department, faculty..." className="w-full bg-transparent text-xs outline-none" />
        </label>
        <select value={department} onChange={(event) => setDepartment(event.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs">
          <option value="all">All departments</option>
          {departments.map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((item) => <div key={item} className="h-48 animate-pulse rounded-2xl bg-slate-200" />)}
        </div>
      ) : filteredCourses.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredCourses.map((course) => {
            const state = statusDetails[course.enrollmentStatus || "not-requested"];
            return (
              <article key={course._id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-blue-700">{course.courseCode}</p>
                    <h3 className="mt-1 break-words text-sm font-bold text-slate-900">{course.title}</h3>
                  </div>
                  {state && <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ${state.style}`}>{state.label}</span>}
                </div>
                <p className="mt-3 text-xs text-slate-500">{course.department} · {course.semester} · {course.academicYear}</p>
                <p className="mt-3 text-xs text-slate-500">Faculty: {course.faculty?.name || "Not assigned"}</p>
                <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-4">
                  <span className="text-[11px] text-slate-500">{course.enrollmentCount} enrolled</span>
                  <div className="flex gap-2">
                    <button onClick={() => setSelectedCourse(course)} className="rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-bold text-slate-600 hover:bg-slate-50">Details</button>
                    {(!course.enrollmentStatus || course.enrollmentStatus === "rejected") && <button onClick={() => submitRequest(course)} disabled={requestingId === course._id} className="rounded-lg bg-blue-600 px-3 py-2 text-[10px] font-bold text-white hover:bg-blue-700 disabled:opacity-50">{requestingId === course._id ? "Submitting..." : "Request enrollment"}</button>}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : !error ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <BookOpen size={28} className="mx-auto text-slate-300" />
          <p className="mt-3 text-sm font-bold text-slate-700">{courses.length ? "No matching courses" : "No active courses available"}</p>
          <p className="mt-1 text-xs text-slate-500">{courses.length ? "Adjust your search or department filter." : "Check back when new courses are available."}</p>
        </div>
      ) : null}

      {selectedCourse && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4">
          <section className="my-auto w-full max-w-xl rounded-2xl bg-white p-5 shadow-2xl sm:p-7">
            <div className="flex items-start justify-between gap-3">
              <div><p className="text-xs font-bold text-blue-700">{selectedCourse.courseCode}</p><h3 className="mt-1 text-lg font-bold text-slate-900">{selectedCourse.title}</h3></div>
              <button onClick={() => setSelectedCourse(null)} aria-label="Close course details" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
            </div>
            <dl className="mt-5 grid gap-4 text-xs sm:grid-cols-2">
              <div><dt className="text-slate-400">Department</dt><dd className="mt-1 font-semibold text-slate-700">{selectedCourse.department}</dd></div>
              <div><dt className="text-slate-400">Semester</dt><dd className="mt-1 font-semibold text-slate-700">{selectedCourse.semester}</dd></div>
              <div><dt className="text-slate-400">Academic year</dt><dd className="mt-1 font-semibold text-slate-700">{selectedCourse.academicYear}</dd></div>
              <div><dt className="text-slate-400">Faculty</dt><dd className="mt-1 font-semibold text-slate-700">{selectedCourse.faculty?.name || "Not assigned"}</dd></div>
            </dl>
            {selectedCourse.description && <p className="mt-5 whitespace-pre-wrap text-xs leading-relaxed text-slate-600">{selectedCourse.description}</p>}
            <div className="mt-6 flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button onClick={() => setSelectedCourse(null)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600">Close</button>
              {(!selectedCourse.enrollmentStatus || selectedCourse.enrollmentStatus === "rejected") && <button onClick={() => submitRequest(selectedCourse)} disabled={requestingId === selectedCourse._id} className="rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{requestingId === selectedCourse._id ? "Submitting..." : "Request enrollment"}</button>}
              <span className={`rounded-full px-3 py-2 text-[10px] font-bold ${statusDetails[selectedCourse.enrollmentStatus || "not-requested"].style}`}>{statusDetails[selectedCourse.enrollmentStatus || "not-requested"].label}</span>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
