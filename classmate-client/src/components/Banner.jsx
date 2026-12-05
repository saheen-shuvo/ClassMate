import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Bell,
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  FileText,
  LayoutDashboard,
  Sparkles,
} from "lucide-react";

const previewNavigation = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Courses", icon: BookOpen },
  { label: "Course notes", icon: FileText },
  { label: "Attendance", icon: ClipboardCheck },
];

export default function Banner() {
  return (
    <section
      id="home"
      className="relative isolate overflow-hidden bg-slate-950 text-white"
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(ellipse_at_78%_38%,rgba(37,99,235,0.28),transparent_42%)]"
      />
      <div
        aria-hidden="true"
        className="absolute -left-40 top-40 h-80 w-80 rounded-full bg-indigo-600/10 blur-3xl"
      />

      <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[0.92fr_1.08fr] lg:gap-14 lg:px-10 lg:py-24">
        <div className="max-w-2xl">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3.5 py-2 text-sm font-medium text-blue-100">
            <Sparkles aria-hidden="true" size={16} className="text-amber-300" />
            A connected academic workspace
          </div>

          <h1 className="text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
            One platform.
            <span className="mt-2 block text-blue-300">
              Everything your campus needs.
            </span>
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-slate-300 sm:text-lg sm:leading-8">
            Manage courses, attendance, assignments, academic resources, and
            communication in one connected platform. Make academic life
            simpler with ClassMate.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/register"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-950/30 transition hover:bg-blue-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-300"
            >
              Get Started
              <ArrowRight aria-hidden="true" size={17} />
            </Link>
            <Link
              href="/#features"
              className="inline-flex min-h-12 items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] px-5 py-3 text-sm font-semibold text-white transition hover:border-white/30 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-300"
            >
              Explore Features
            </Link>
          </div>

          <p className="mt-6 text-sm text-slate-400">
            Built for students, class representatives, faculty, and admins.
          </p>
        </div>

        <div
          role="img"
          aria-label="Illustrative preview of a ClassMate student dashboard"
          className="relative mx-auto w-full max-w-2xl"
        >
          <div
            aria-hidden="true"
            className="absolute -inset-4 rounded-[2rem] bg-blue-500/10 blur-2xl"
          />
          <div className="relative rounded-[1.6rem] border border-white/10 bg-white p-2.5 shadow-2xl shadow-black/30 sm:p-3">
            <div className="flex items-center justify-between gap-3 px-2 pb-3 pt-1 sm:px-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <Image
                  src="/logo.png"
                  alt=""
                  width={34}
                  height={34}
                  className="h-8 w-8 shrink-0 object-contain"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    ClassMate
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    Academic workspace
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700 sm:px-3 sm:text-xs">
                Student view
              </span>
            </div>

            <div className="grid min-h-72 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 sm:grid-cols-[9.5rem_minmax(0,1fr)]">
              <aside className="hidden border-r border-slate-200 bg-white p-3 sm:block">
                <p className="mb-3 px-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                  Workspace
                </p>
                <div className="space-y-1">
                  {previewNavigation.map(({ label, icon: Icon }, index) => (
                    <div
                      key={label}
                      className={`flex items-center gap-2 rounded-lg px-2 py-2 text-[11px] font-medium ${
                        index === 0
                          ? "bg-blue-50 text-blue-700"
                          : "text-slate-500"
                      }`}
                    >
                      <Icon aria-hidden="true" size={14} />
                      <span className="truncate">{label}</span>
                    </div>
                  ))}
                </div>
              </aside>

              <div className="min-w-0 p-3.5 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-500">
                      Your academic overview
                    </p>
                    <p className="mt-1 text-base font-semibold text-slate-900 sm:text-lg">
                      Keep learning in view
                    </p>
                  </div>
                  <span className="rounded-lg border border-slate-200 bg-white p-2 text-slate-500">
                    <Bell aria-hidden="true" size={16} />
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3">
                  <div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-3.5">
                    <BookOpen
                      aria-hidden="true"
                      size={17}
                      className="text-blue-600"
                    />
                    <p className="mt-3 text-xs font-semibold text-slate-800 sm:text-sm">
                      Courses
                    </p>
                    <p className="mt-1 text-[11px] leading-4 text-slate-500">
                      Your course spaces
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-3.5">
                    <FileText
                      aria-hidden="true"
                      size={17}
                      className="text-indigo-600"
                    />
                    <p className="mt-3 text-xs font-semibold text-slate-800 sm:text-sm">
                      Course notes
                    </p>
                    <p className="mt-1 text-[11px] leading-4 text-slate-500">
                      Materials for your classes
                    </p>
                  </div>
                </div>

                <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:mt-4 sm:p-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs font-semibold text-slate-800 sm:text-sm">
                      Academic activity
                    </p>
                    <CalendarDays
                      aria-hidden="true"
                      size={16}
                      className="text-slate-400"
                    />
                  </div>
                  <div className="mt-3 space-y-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="h-2 w-2 shrink-0 rounded-full bg-blue-500" />
                      <span className="min-w-0 flex-1 truncate text-[11px] text-slate-600 sm:text-xs">
                        Assignments and course updates
                      </span>
                      <span className="shrink-0 text-[10px] text-slate-400">
                        Workspace
                      </span>
                    </div>
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" />
                      <span className="min-w-0 flex-1 truncate text-[11px] text-slate-600 sm:text-xs">
                        Attendance and announcements
                      </span>
                      <span className="shrink-0 text-[10px] text-slate-400">
                        Courses
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <p className="mt-3 text-center text-xs text-slate-400">
            Illustrative dashboard preview — sample interface, not live data
          </p>
        </div>
      </div>
    </section>
  );
}
