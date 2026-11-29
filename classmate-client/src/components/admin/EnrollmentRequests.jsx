/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Clock, RefreshCw, Search, X } from "lucide-react";
import Swal from "sweetalert2";
import {
  getEnrollmentRequests,
  reviewEnrollmentRequest,
} from "@/lib/enrollmentStorage";

const statusStyles = {
  pending: "bg-amber-50 text-amber-700",
  approved: "bg-emerald-50 text-emerald-700",
  rejected: "bg-rose-50 text-rose-700",
};

const dateLabel = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleString() : "—";
};

export default function EnrollmentRequests({ requestId, onRequestOpened }) {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("pending");
  const [search, setSearch] = useState("");
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [reviewNote, setReviewNote] = useState("");
  const [reviewing, setReviewing] = useState(false);

  const loadRequests = useCallback(async () => {
    try {
      setLoading(true);
      const data = await getEnrollmentRequests();
      if (!Array.isArray(data)) throw new Error("Unexpected enrollment requests response.");
      setRequests(data);
      setError("");
    } catch (requestError) {
      setError(requestError.message || "Failed to load enrollment requests.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  useEffect(() => {
    if (requestId && requests.length) {
      const found = requests.find((request) => request._id === requestId);
      if (found) {
        setSelectedRequest(found);
        setReviewNote(found.reviewNote || "");
        onRequestOpened?.();
      }
    }
  }, [onRequestOpened, requestId, requests]);

  const filteredRequests = useMemo(() => {
    const query = search.trim().toLowerCase();
    return requests.filter((request) =>
      (statusFilter === "all" || request.status === statusFilter) &&
      (!query || [
        request.student?.name,
        request.student?.studentId,
        request.student?.email,
        request.course?.courseCode,
        request.course?.title,
      ].some((value) => String(value || "").toLowerCase().includes(query))),
    );
  }, [requests, search, statusFilter]);

  const openRequest = (request) => {
    setSelectedRequest(request);
    setReviewNote(request.reviewNote || "");
  };

  const review = async (status) => {
    if (!selectedRequest || reviewing) return;
    try {
      setReviewing(true);
      setError("");
      await reviewEnrollmentRequest(selectedRequest._id, status, reviewNote);
      setSelectedRequest(null);
      await loadRequests();
      await Swal.fire({
        icon: "success",
        title: status === "approved" ? "Request approved" : "Request rejected",
        confirmButtonColor: "#2563eb",
      });
    } catch (requestError) {
      setError(requestError.message || "Could not review this request.");
    } finally {
      setReviewing(false);
    }
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div><h2 className="text-lg font-bold text-slate-900">Enrollment Requests</h2><p className="mt-1 text-xs text-slate-500">Review student requests and manage course enrollment.</p></div>
        <button onClick={loadRequests} disabled={loading} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 disabled:opacity-50"><RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh</button>
      </div>
      {error && <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700"><span>{error}</span><button onClick={() => setError("")} aria-label="Dismiss error"><X size={15} /></button></div>}
      <div className="grid gap-3 md:grid-cols-[1fr_auto]">
        <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5"><Search size={16} className="text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search student or course..." className="w-full bg-transparent text-xs outline-none" /></label>
        <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs"><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="all">All statuses</option></select>
      </div>
      {loading ? (
        <div className="space-y-3"><div className="h-24 animate-pulse rounded-2xl bg-slate-200" /><div className="h-24 animate-pulse rounded-2xl bg-slate-200" /></div>
      ) : filteredRequests.length ? (
        <>
          <div className="space-y-3 md:hidden">
            {filteredRequests.map((request) => (
              <button key={request._id} onClick={() => openRequest(request)} className="w-full rounded-2xl border border-slate-200 bg-white p-4 text-left">
                <div className="flex justify-between gap-3"><span className="text-xs font-bold text-slate-900">{request.student?.name || "Student unavailable"}</span><span className={`h-fit rounded-full px-2 py-1 text-[10px] font-bold capitalize ${statusStyles[request.status]}`}>{request.status}</span></div>
                <p className="mt-2 text-xs font-semibold text-blue-700">{request.course?.courseCode} · {request.course?.title}</p><p className="mt-2 text-[11px] text-slate-500">{request.student?.studentId || "No student ID"} · {request.student?.email}</p><p className="mt-1 text-[10px] text-slate-400">{dateLabel(request.requestedAt)}</p>
              </button>
            ))}
          </div>
          <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white md:block">
            <table className="w-full min-w-[780px] text-left">
              <thead className="border-b border-slate-100 text-[10px] uppercase tracking-wider text-slate-400"><tr><th className="px-5 py-4">Student</th><th className="px-5 py-4">Student ID / Email</th><th className="px-5 py-4">Course</th><th className="px-5 py-4">Requested</th><th className="px-5 py-4">Status</th><th className="px-5 py-4">Review</th></tr></thead>
              <tbody>
                {filteredRequests.map((request) => (
                  <tr key={request._id} className="border-b border-slate-50 last:border-0">
                    <td className="px-5 py-4 text-xs font-semibold text-slate-800">{request.student?.name || "Student unavailable"}</td>
                    <td className="px-5 py-4 text-xs text-slate-500"><span className="block">{request.student?.studentId || "—"}</span><span className="block text-[10px]">{request.student?.email}</span></td>
                    <td className="px-5 py-4"><span className="block text-xs font-bold text-blue-700">{request.course?.courseCode}</span><span className="block text-[11px] text-slate-500">{request.course?.title}</span></td>
                    <td className="px-5 py-4 text-xs text-slate-500">{dateLabel(request.requestedAt)}</td>
                    <td className="px-5 py-4"><span className={`rounded-full px-2 py-1 text-[10px] font-bold capitalize ${statusStyles[request.status]}`}>{request.status}</span></td>
                    <td className="px-5 py-4"><button onClick={() => openRequest(request)} className="rounded-lg bg-blue-50 px-3 py-2 text-[10px] font-bold text-blue-700 hover:bg-blue-100">Review details</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center"><Clock size={28} className="mx-auto text-slate-300" /><p className="mt-3 text-sm font-bold text-slate-700">No matching requests</p><p className="mt-1 text-xs text-slate-500">{statusFilter === "pending" ? "There are no pending enrollment requests." : "Try another status or search term."}</p></div>
      )}

      {selectedRequest && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4">
          <section className="my-auto max-h-[92vh] w-full max-w-2xl space-y-5 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7">
            <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold text-blue-700">{selectedRequest.course?.courseCode}</p><h3 className="mt-1 text-lg font-bold text-slate-900">Enrollment request</h3></div><button onClick={() => setSelectedRequest(null)} aria-label="Close request details" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button></div>
            <div className="grid gap-4 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-2">
              <div><p className="text-slate-400">Student</p><p className="mt-1 font-bold text-slate-800">{selectedRequest.student?.name}</p></div>
              <div><p className="text-slate-400">Student ID</p><p className="mt-1 font-semibold text-slate-700">{selectedRequest.student?.studentId || "—"}</p></div>
              <div><p className="text-slate-400">Email</p><p className="mt-1 break-all font-semibold text-slate-700">{selectedRequest.student?.email}</p></div>
              <div><p className="text-slate-400">Requested at</p><p className="mt-1 font-semibold text-slate-700">{dateLabel(selectedRequest.requestedAt)}</p></div>
              <div><p className="text-slate-400">Course</p><p className="mt-1 font-semibold text-slate-700">{selectedRequest.course?.courseCode} · {selectedRequest.course?.title}</p></div>
              <div><p className="text-slate-400">Department / Term</p><p className="mt-1 font-semibold text-slate-700">{selectedRequest.course?.department} · {selectedRequest.course?.semester} · {selectedRequest.course?.academicYear}</p></div>
              <div><p className="text-slate-400">Faculty</p><p className="mt-1 font-semibold text-slate-700">{selectedRequest.course?.faculty?.name || "Not assigned"}</p></div>
              <div><p className="text-slate-400">Status</p><p className="mt-1 font-semibold capitalize text-slate-700">{selectedRequest.status}</p></div>
            </div>
            {selectedRequest.status === "pending" ? (
              <>
                <label className="block text-xs font-semibold text-slate-700">Optional review note<textarea value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} maxLength={1000} rows={3} className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 px-3 py-2.5 font-normal outline-none focus:border-blue-500" /></label>
                <div className="flex flex-col-reverse justify-end gap-2 border-t border-slate-100 pt-4 sm:flex-row">
                  <button onClick={() => setSelectedRequest(null)} disabled={reviewing} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600">Cancel</button>
                  <button onClick={() => review("rejected")} disabled={reviewing} className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-200 px-4 py-2.5 text-xs font-bold text-rose-700 disabled:opacity-50">{reviewing ? <RefreshCw size={14} className="animate-spin" /> : <X size={14} />} Reject</button>
                  <button onClick={() => review("approved")} disabled={reviewing} className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{reviewing ? <RefreshCw size={14} className="animate-spin" /> : <Check size={14} />} Approve and enroll</button>
                </div>
              </>
            ) : (
              <div className="border-t border-slate-100 pt-4"><p className="text-xs font-bold capitalize text-slate-700">{selectedRequest.status} · {dateLabel(selectedRequest.reviewedAt)}</p>{selectedRequest.reviewNote && <p className="mt-2 whitespace-pre-wrap text-xs text-slate-500">{selectedRequest.reviewNote}</p>}</div>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
