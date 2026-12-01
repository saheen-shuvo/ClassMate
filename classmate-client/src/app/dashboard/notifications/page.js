/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCheck, ChevronLeft, ChevronRight, Bell } from "lucide-react";
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/enrollmentStorage";
import { dashboardForRole, getCurrentUser } from "@/lib/auth";

const PAGE_SIZE = 10;

const formatDate = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleString() : "Recently";
};

export default function NotificationHistoryPage() {
  const router = useRouter();
  const [role, setRole] = useState("");
  const [authLoading, setAuthLoading] = useState(true);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getCurrentUser()
      .then((data) => {
        if (active) setRole(data.user.role);
      })
      .catch(() => {
        if (active) router.replace("/login");
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  const loadPage = useCallback(async (pageNumber) => {
    try {
      setLoading(true);
      setError("");
      const data = await getNotifications({ page: pageNumber, limit: PAGE_SIZE });
      setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
      setUnreadCount(Number(data.unreadCount) || 0);
      setHasMore(Boolean(data.hasMore));
    } catch (requestError) {
      setError(requestError.message || "Could not load notification history.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (role) void loadPage(page);
  }, [role, page, loadPage]);

  const openNotification = async (notification) => {
    try {
      if (!notification.readAt) {
        await markNotificationRead(notification._id);
        const readAt = new Date().toISOString();
        setNotifications((current) => current.map((item) =>
          item._id === notification._id ? { ...item, readAt } : item,
        ));
        setUnreadCount((count) => Math.max(0, count - 1));
      }
      if (notification.href) router.push(notification.href);
    } catch (requestError) {
      setError(requestError.message || "Could not update notification.");
    }
  };

  const markAllRead = async () => {
    try {
      await markAllNotificationsRead();
      const readAt = new Date().toISOString();
      setNotifications((current) => current.map((item) => ({ ...item, readAt })));
      setUnreadCount(0);
      setError("");
    } catch (requestError) {
      setError(requestError.message || "Could not update notifications.");
    }
  };

  if (authLoading) {
    return <main className="mx-auto w-full max-w-4xl p-4 sm:p-8"><p className="text-sm text-slate-500">Loading notifications...</p></main>;
  }

  return (
    <main className="mx-auto w-full max-w-4xl p-4 sm:p-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Notification history</h1>
          <p className="mt-1 text-sm text-slate-500">
            {unreadCount} unread notification{unreadCount === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={markAllRead}
            disabled={!unreadCount}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <CheckCheck size={16} />
            Mark all read
          </button>
          <Link
            href={dashboardForRole(role)}
            className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Dashboard
          </Link>
        </div>
      </header>

      {error && (
        <div role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          {error}
          <button onClick={() => loadPage(page)} className="ml-3 font-semibold">Retry</button>
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {loading ? (
          <p className="p-8 text-center text-sm text-slate-500">Loading notifications...</p>
        ) : notifications.length ? (
          <ul className="divide-y divide-slate-100">
            {notifications.map((notification) => (
              <li key={notification._id}>
                <button
                  type="button"
                  onClick={() => openNotification(notification)}
                  className={`flex w-full items-start gap-3 p-4 text-left hover:bg-slate-50 sm:p-5 ${notification.readAt ? "" : "bg-blue-50/40"}`}
                >
                  <span className={`mt-1 rounded-full p-2 ${notification.readAt ? "bg-slate-100 text-slate-500" : "bg-blue-100 text-blue-700"}`}>
                    <Bell size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">{notification.title}</span>
                      <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${notification.readAt ? "bg-slate-100 text-slate-500" : "bg-blue-100 text-blue-700"}`}>
                        {notification.readAt ? "Read" : "Unread"}
                      </span>
                    </span>
                    <span className="mt-1 block text-sm leading-relaxed text-slate-600">{notification.message}</span>
                    <span className="mt-2 block text-xs text-slate-400">{formatDate(notification.createdAt)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : !error ? (
          <p className="p-10 text-center text-sm text-slate-500">No notifications yet.</p>
        ) : null}
      </section>

      <nav aria-label="Notification pages" className="mt-4 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setPage((current) => Math.max(1, current - 1))}
          disabled={page === 1 || loading}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 disabled:opacity-40"
        >
          <ChevronLeft size={16} />
          Previous
        </button>
        <span className="text-sm text-slate-500">Page {page}</span>
        <button
          type="button"
          onClick={() => setPage((current) => current + 1)}
          disabled={!hasMore || loading}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 disabled:opacity-40"
        >
          Next
          <ChevronRight size={16} />
        </button>
      </nav>
    </main>
  );
}
