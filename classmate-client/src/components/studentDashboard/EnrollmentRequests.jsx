/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useCallback, useEffect, useState } from "react";
import { ClipboardList, RefreshCw } from "lucide-react";
import { getEnrollmentRequests } from "@/lib/enrollmentStorage";

const styles = {
  pending: "bg-amber-50 text-amber-700",
  approved: "bg-emerald-50 text-emerald-700",
  rejected: "bg-rose-50 text-rose-700",
};

export default function StudentEnrollmentRequests() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadRequests = useCallback(async () => {
    try {
      setLoading(true);
      const data = await getEnrollmentRequests();
      if (!Array.isArray(data)) throw new Error("Unexpected enrollment requests response.");
      setRequests(data);
      setError("");
    } catch (requestError) {
      setError(requestError.message || "Failed to load your enrollment requests.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  const counts = requests.reduce((result, request) => {
    result[request.status] = (result[request.status] || 0) + 1;
    return result;
  }, {});

  return (
    <section className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div><h2 className="text-lg font-bold text-slate-900">Enrollment Requests</h2><p className="mt-1 text-xs text-slate-500">Track requests and read any Admin review notes.</p></div>
        <button onClick={loadRequests} disabled={loading} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 disabled:opacity-50"><RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh</button>
      </div>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}<button onClick={loadRequests} className="ml-3 font-bold underline">Try again</button></div>}
      {!loading && !error && (
        <div className="grid grid-cols-3 gap-3">
          {["pending", "approved", "rejected"].map((status) => (
            <div key={status} className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[10px] font-bold capitalize text-slate-500">{status}</p>
              <p className="mt-1 text-xl font-extrabold text-slate-900">{counts[status] || 0}</p>
            </div>
          ))}
        </div>
      )}
      {loading ? (
        <div className="space-y-3"><div className="h-28 animate-pulse rounded-2xl bg-slate-200" /><div className="h-28 animate-pulse rounded-2xl bg-slate-200" /></div>
      ) : !error && requests.length ? (
        <div className="space-y-3">
          {requests.map((request) => (
            <article key={request._id} className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                <div><p className="text-xs font-bold text-blue-700">{request.course?.courseCode || "Course unavailable"}</p><h3 className="mt-1 text-sm font-bold text-slate-900">{request.course?.title || "Course unavailable"}</h3><p className="mt-1 text-xs text-slate-500">{request.course?.department} · {request.course?.semester} · {request.course?.academicYear}</p></div>
                <span className={`w-fit rounded-full px-3 py-1 text-[10px] font-bold capitalize ${styles[request.status] || "bg-slate-100 text-slate-600"}`}>{request.status}</span>
              </div>
              <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                <span>Requested {new Date(request.requestedAt || request.createdAt).toLocaleDateString()}</span>
                {request.reviewedAt && <span>Reviewed {new Date(request.reviewedAt).toLocaleDateString()}</span>}
                {request.reviewer?.name && <span>By {request.reviewer.name}</span>}
              </div>
              {request.reviewNote && <div className="mt-3 rounded-xl bg-slate-50 p-3"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Admin review note</p><p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-700">{request.reviewNote}</p></div>}
            </article>
          ))}
        </div>
      ) : !error ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center"><ClipboardList size={28} className="mx-auto text-slate-300" /><p className="mt-3 text-sm font-bold text-slate-700">No enrollment requests yet</p><p className="mt-1 text-xs text-slate-500">Your course requests and decisions will appear here.</p></div>
      ) : null}
    </section>
  );
}
