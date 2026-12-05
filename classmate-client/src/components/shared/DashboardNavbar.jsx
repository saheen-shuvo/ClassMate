"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ChevronDown,
  LogOut,
  Menu,
  Sparkles,
  UserRound,
} from "lucide-react";
import ProfileAvatar from "@/components/shared/ProfileAvatar";

const ROLE_LABELS = {
  admin: "Administrator",
  faculty: "Faculty",
  cr: "Class Representative",
  student: "Student",
};

export default function DashboardNavbar({
  role,
  name,
  email = "",
  title,
  description,
  periodLabel,
  activePage,
  showProfile = false,
  onNavigate,
  onLogout,
  onOpenSidebar,
  notificationControl,
  quickAction,
}) {
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef(null);
  const displayName = name || ROLE_LABELS[role] || "ClassMate member";
  const roleLabel = ROLE_LABELS[role] || "Member";

  useEffect(() => {
    const handlePointerDown = (event) => {
      if (!profileMenuRef.current?.contains(event.target)) {
        setProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setProfileMenuOpen(false);
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const navigate = (page) => {
    setProfileMenuOpen(false);
    onNavigate(page);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 shadow-sm shadow-slate-900/[0.03] backdrop-blur-xl">
      <div className="flex min-h-[72px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setProfileMenuOpen(false);
              onOpenSidebar();
            }}
            className="rounded-xl p-2 text-slate-600 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 lg:hidden"
            aria-label="Open navigation menu"
          >
            <Menu size={20} />
          </button>

          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 lg:hidden"
            aria-label="ClassMate home"
          >
            <Image src="/logo.png" alt="" width={30} height={30} />
            <span className="hidden text-sm font-extrabold tracking-tight text-slate-900 sm:inline">
              Class<span className="text-blue-600">Mate</span>
            </span>
          </Link>

          <div className="min-w-0">
            <h1 className="truncate text-sm font-bold text-slate-900 sm:text-base lg:text-lg">
              {title}
            </h1>
            {description && (
              <p className="hidden truncate text-xs text-slate-400 sm:block">
                {description}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          {periodLabel && (
            <div className="hidden items-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600 xl:flex">
              {periodLabel}
            </div>
          )}

          <button
            type="button"
            onClick={() => navigate("ai-assistant")}
            aria-current={activePage === "ai-assistant" ? "page" : undefined}
            className={`inline-flex h-10 items-center justify-center gap-2 rounded-xl px-2.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 sm:px-3 ${
              activePage === "ai-assistant"
                ? "bg-blue-50 text-blue-700"
                : "text-slate-600 hover:bg-slate-100 hover:text-blue-700"
            }`}
          >
            <Sparkles size={17} />
            <span className="hidden sm:inline">AI Assistant</span>
          </button>

          {notificationControl}
          {quickAction}

          <div className="relative" ref={profileMenuRef}>
            <button
              type="button"
              onClick={() => setProfileMenuOpen((open) => !open)}
              aria-expanded={profileMenuOpen}
              aria-haspopup="menu"
              aria-label={`Open ${displayName}'s profile menu`}
              className="flex min-h-10 items-center gap-2 rounded-xl border border-transparent py-1 pl-1 pr-1.5 transition hover:border-slate-200 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 sm:pl-1.5 sm:pr-2.5"
            >
              <ProfileAvatar role={role} size={34} />
              <span className="hidden max-w-36 text-left md:block">
                <span className="block truncate text-xs font-semibold text-slate-800">
                  {displayName}
                </span>
                <span className="block truncate text-[10px] text-slate-500">
                  {roleLabel}
                </span>
              </span>
              <ChevronDown
                size={15}
                className={`hidden text-slate-400 transition sm:block ${
                  profileMenuOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {profileMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-xl shadow-slate-900/10"
              >
                <div className="border-b border-slate-100 px-3 py-3">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {displayName}
                  </p>
                  {email && (
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {email}
                    </p>
                  )}
                  <span className="mt-2 inline-flex rounded-full bg-blue-50 px-2.5 py-1 text-[10px] font-semibold text-blue-700">
                    {roleLabel}
                  </span>
                </div>

                {showProfile && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => navigate("profile")}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-600"
                  >
                    <UserRound size={17} className="text-slate-400" />
                    My Profile
                  </button>
                )}

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    onLogout();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-rose-600 transition hover:bg-rose-50 focus-visible:outline-2 focus-visible:outline-rose-600"
                >
                  <LogOut size={17} />
                  Log out
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
