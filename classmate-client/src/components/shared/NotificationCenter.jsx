/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, RefreshCw } from "lucide-react";
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/enrollmentStorage";

const formatDate = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleString() : "Recently";
};

export default function NotificationCenter({ onSelect }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadNotifications = useCallback(async (showLoading = true) => {
    try {
      if (showLoading) setLoading(true);
      const data = await getNotifications({ page: 1, limit: 8 });
      setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
      setUnreadCount(Number(data.unreadCount) || 0);
      setError("");
    } catch (requestError) {
      setError(requestError.message || "Could not load notifications.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
    const timer = window.setInterval(() => {
      void loadNotifications(false);
    }, 60_000);
    const handleFocus = () => void loadNotifications(false);
    window.addEventListener("focus", handleFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", handleFocus);
    };
  }, [loadNotifications]);

  const selectNotification = async (notification) => {
    if (!notification.readAt) {
      try {
        await markNotificationRead(notification._id);
        setNotifications((current) => current.map((item) =>
          item._id === notification._id ? { ...item, readAt: new Date().toISOString() } : item,
        ));
        setUnreadCount((count) => Math.max(0, count - 1));
      } catch (requestError) {
        setError(requestError.message || "Could not update notification.");
        return;
      }
    }
    setOpen(false);
    const handled = onSelect?.(notification);
    if (handled !== true && notification.href) {
      router.push(notification.href);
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

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((current) => !current)}
        className="relative rounded-xl p-2 text-slate-500 hover:bg-slate-100"
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
        aria-expanded={open}
      >
        <Bell size={19} />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-blue-600 px-1 text-[9px] font-bold leading-4 text-white">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>
      {open && (
        <section className="absolute right-0 top-full z-[90] mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <h2 className="text-xs font-bold text-slate-900">Notifications</h2>
            <div className="flex items-center gap-1">
              <button
                onClick={markAllRead}
                disabled={!unreadCount}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 disabled:opacity-40"
                aria-label="Mark all notifications as read"
                title="Mark all as read"
              >
                <CheckCheck size={14} />
              </button>
              <button onClick={() => loadNotifications()} aria-label="Refresh notifications" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
                <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
              </button>
            </div>
          </div>
          {error && <p role="alert" className="px-4 py-3 text-xs text-rose-600">{error}</p>}
          {loading ? (
            <p className="px-4 py-8 text-center text-xs text-slate-500">Loading notifications...</p>
          ) : notifications.length ? (
            <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
              {notifications.map((notification) => (
                <li key={notification._id}>
                  <button
                    onClick={() => selectNotification(notification)}
                    className={`w-full px-4 py-3 text-left hover:bg-slate-50 ${notification.readAt ? "" : "bg-blue-50/50"}`}
                  >
                    <span className="flex items-start gap-2">
                      {!notification.readAt && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-600" />}
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-bold text-slate-800">{notification.title}</span>
                        <span className="mt-1 block text-[11px] leading-relaxed text-slate-500">{notification.message}</span>
                        <span className="mt-1.5 block text-[10px] text-slate-400">{formatDate(notification.createdAt)}</span>
                        {!notification.readAt && <span className="mt-1 inline-block text-[10px] font-semibold text-blue-700">Unread</span>}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : !error ? (
            <p className="px-4 py-8 text-center text-xs text-slate-500">You are all caught up.</p>
          ) : null}
          <div className="border-t border-slate-100 px-4 py-3 text-center">
            <Link
              href="/dashboard/notifications"
              onClick={() => setOpen(false)}
              className="text-xs font-semibold text-blue-700 hover:text-blue-800"
            >
              View notification history
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
