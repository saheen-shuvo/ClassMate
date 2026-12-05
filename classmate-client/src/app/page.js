import Banner from "@/components/Banner";
import Footer from "@/components/shared/Footer";
import Navbar from "@/components/shared/Navbar";
import Link from "next/link";
import {
  ArrowRight,
  Bell,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  FileText,
  GraduationCap,
  Layers,
  Presentation,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";

export const metadata = {
  title: "ClassMate | One connected academic workspace",
  description:
    "Manage courses, attendance, assignments, academic resources, and communication in one connected ClassMate workspace.",
};

const features = [
  {
    title: "Course Management",
    description:
      "Keep course spaces organized, with tools and access based on each person's academic role.",
    icon: BookOpen,
    tone: "bg-blue-50 text-blue-700",
  },
  {
    title: "Attendance Management",
    description:
      "Record course attendance and let students review their attendance information.",
    icon: ClipboardCheck,
    tone: "bg-violet-50 text-violet-700",
  },
  {
    title: "Assignments",
    description:
      "Manage course assignments and keep academic work organized in one place.",
    icon: ClipboardList,
    tone: "bg-amber-50 text-amber-700",
  },
  {
    title: "Announcements",
    description:
      "Share course updates with the students and staff connected to each course.",
    icon: Bell,
    tone: "bg-emerald-50 text-emerald-700",
  },
  {
    title: "Course Notes & PDF Library",
    description:
      "Upload and access notes and academic PDFs within the relevant course space.",
    icon: FileText,
    tone: "bg-indigo-50 text-indigo-700",
  },
  {
    title: "Quiz Paper Archive",
    description:
      "Browse approved quiz papers to support course revision and preparation.",
    icon: FileText,
    tone: "bg-rose-50 text-rose-700",
  },
  {
    title: "Academic Calendar",
    description:
      "Keep academic dates and course activities visible in the in-app calendar.",
    icon: CalendarDays,
    tone: "bg-sky-50 text-sky-700",
  },
  {
    title: "Presentation Management",
    description:
      "Organize presentation topics and manage student selections for course activities.",
    icon: Presentation,
    tone: "bg-orange-50 text-orange-700",
  },
  {
    title: "Enrollment Requests",
    description:
      "Let students request course access and give admins a place to review requests.",
    icon: Users,
    tone: "bg-cyan-50 text-cyan-700",
  },
  {
    title: "Notification Center",
    description:
      "Keep track of academic updates and see when notifications are unread.",
    icon: Bell,
    tone: "bg-fuchsia-50 text-fuchsia-700",
  },
  {
    title: "Gradebook",
    description:
      "Support course mark management and student access to their available results.",
    icon: GraduationCap,
    tone: "bg-lime-50 text-lime-700",
  },
];

const roles = [
  {
    title: "Student",
    description:
      "Access enrolled courses, attendance, assignments, and course resources, with AI study assistance when the provider is available.",
    icon: GraduationCap,
    tone: "bg-blue-50 text-blue-700",
  },
  {
    title: "Class Representative",
    description:
      "Support assigned course activities and share relevant academic updates and resources.",
    icon: Users,
    tone: "bg-violet-50 text-violet-700",
  },
  {
    title: "Faculty",
    description:
      "Manage assigned courses, attendance, assignments, and academic materials.",
    icon: BookOpen,
    tone: "bg-emerald-50 text-emerald-700",
  },
  {
    title: "Admin",
    description:
      "Oversee users, courses, enrollment requests, and academic platform operations.",
    icon: ShieldCheck,
    tone: "bg-amber-50 text-amber-700",
  },
];

const benefits = [
  {
    title: "Academic information in one place",
    description:
      "Courses, learning materials, assignments, and updates are gathered in a shared platform.",
    icon: Layers,
  },
  {
    title: "Easier course collaboration",
    description:
      "Students, class representatives, and faculty can work with the same course context.",
    icon: Users,
  },
  {
    title: "Course resources are easier to find",
    description:
      "Keep notes and approved quiz papers connected to the courses they support.",
    icon: BookOpen,
  },
  {
    title: "Clearer attendance access",
    description:
      "Course attendance information is available to the roles that need to manage or review it.",
    icon: ClipboardCheck,
  },
  {
    title: "AI-assisted learning",
    description:
      "Use the academic assistant for explanations and study support when provider access is available.",
    icon: Sparkles,
  },
  {
    title: "Role-based access",
    description:
      "Course access and academic tools are scoped to a user's role and course permissions.",
    icon: ShieldCheck,
  },
];

const faqs = [
  {
    question: "What is ClassMate?",
    answer:
      "ClassMate is an academic workspace for managing course information, attendance, assignments, learning resources, and communication.",
  },
  {
    question: "Who can use ClassMate?",
    answer:
      "The platform supports students, class representatives, faculty, and administrators, with tools appropriate to each role.",
  },
  {
    question: "How does course enrollment work?",
    answer:
      "Students can submit course enrollment requests. Administrators review requests, and course access follows the resulting enrollment and role permissions.",
  },
  {
    question: "Can students access course materials?",
    answer:
      "Students can access materials associated with courses they are enrolled in. Quiz papers are subject to approval, and private question-bank answer keys are not student resources.",
  },
  {
    question: "What does the AI Assistant do?",
    answer:
      "It can help with academic questions and explanations, and can use course notes or approved quiz papers the signed-in user is authorized to access. Faculty can also use it for study-material summaries and practice-question preparation.",
  },
  {
    question: "Are live AI responses currently available?",
    answer:
      "The assistant is implemented, but the currently configured Gemini project has returned a billing-access error. Live responses require Gemini provider access to be enabled for that project.",
  },
  {
    question: "Is ClassMate mobile-friendly?",
    answer:
      "The public site and academic workspace use responsive layouts designed to adapt to mobile, tablet, and desktop screens.",
  },
];

const steps = [
  {
    number: "01",
    title: "Create your account",
    description:
      "Use Get Started to register for a student account. Faculty, CR, and admin access is managed through the platform's role-based accounts.",
  },
  {
    number: "02",
    title: "Open your academic workspace",
    description:
      "Sign in to find the courses and tools available to you based on your role and course access.",
  },
  {
    number: "03",
    title: "Manage and follow your work",
    description:
      "Use course resources, attendance, assignments, announcements, and other academic tools in your workspace.",
  },
];

export default function HomePage() {
  return (
    <>
      <Navbar />
      <main className="overflow-hidden bg-white">
        <Banner />

        <section
          id="about"
          className="scroll-mt-24 px-5 py-20 sm:px-8 sm:py-24 lg:px-10"
        >
          <div className="mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.16em] text-blue-700">
                Platform overview
              </p>
              <h2 className="mt-4 max-w-xl text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
                Academic life, connected across every role.
              </h2>
              <p className="mt-5 max-w-xl text-base leading-7 text-slate-600">
                ClassMate brings students, class representatives, faculty, and
                administrators into a shared academic platform. Each person
                sees course information and tools according to their role and
                access.
              </p>
              <Link
                href="/#features"
                className="mt-7 inline-flex items-center gap-2 text-sm font-semibold text-blue-700 transition hover:text-blue-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600"
              >
                Explore the platform
                <ArrowRight aria-hidden="true" size={17} />
              </Link>
            </div>

            <div className="rounded-3xl border border-slate-200 bg-slate-50 p-5 sm:p-8">
              <div className="flex items-start gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-blue-700 shadow-sm ring-1 ring-slate-200">
                  <Layers aria-hidden="true" size={21} />
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-slate-900">
                    One academic context
                  </h3>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    Course materials, academic communication, and day-to-day
                    tools stay connected to the courses they belong to.
                  </p>
                </div>
              </div>
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                {[
                  ["Course spaces", "Organized around course access"],
                  ["Shared resources", "Notes and approved papers"],
                  ["Academic updates", "Announcements and notifications"],
                  ["Role-aware tools", "Access follows permissions"],
                ].map(([title, detail]) => (
                  <div
                    key={title}
                    className="rounded-2xl border border-slate-200/80 bg-white p-4"
                  >
                    <p className="text-sm font-semibold text-slate-800">
                      {title}
                    </p>
                    <p className="mt-1 text-xs leading-5 text-slate-500">
                      {detail}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section
          id="features"
          className="scroll-mt-24 bg-slate-50 px-5 py-20 sm:px-8 sm:py-24 lg:px-10"
        >
          <div className="mx-auto max-w-7xl">
            <div className="mx-auto mb-12 max-w-2xl text-center">
              <p className="text-sm font-semibold uppercase tracking-[0.16em] text-blue-700">
                The ClassMate workspace
              </p>
              <h2 className="mt-4 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
                The tools behind everyday academic work
              </h2>
              <p className="mt-4 text-base leading-7 text-slate-600">
                Practical features for courses, resources, and academic
                coordination—without losing sight of who needs access.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {features.map(({ title, description, icon: Icon, tone }) => (
                <article
                  key={title}
                  className="group rounded-2xl border border-slate-200 bg-white p-5 transition duration-200 hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-lg hover:shadow-slate-900/5 sm:p-6"
                >
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-xl ${tone} transition group-hover:scale-105`}
                  >
                    <Icon aria-hidden="true" size={21} />
                  </div>
                  <h3 className="mt-5 text-base font-semibold text-slate-900">
                    {title}
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    {description}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section
          id="ai-learning"
          className="scroll-mt-24 bg-slate-950 px-5 py-20 text-white sm:px-8 sm:py-24 lg:px-10"
        >
          <div className="mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-[1fr_0.9fr] lg:gap-20">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-blue-300/20 bg-blue-300/10 px-3 py-1.5 text-xs font-semibold text-blue-200">
                <Sparkles aria-hidden="true" size={15} />
                AI Academic Assistant
              </div>
              <h2 className="mt-5 max-w-xl text-3xl font-semibold tracking-tight sm:text-4xl">
                Study support grounded in your academic context.
              </h2>
              <p className="mt-5 max-w-2xl text-base leading-7 text-slate-300">
                Ask academic questions, work through difficult concepts, or
                prepare for quizzes. When relevant materials are available, the
                assistant can use course notes and approved quiz papers that
                you are authorized to access; it can also help with general
                academic questions.
              </p>
              <p className="mt-4 max-w-2xl text-sm leading-6 text-slate-400">
                Faculty can use it to summarize academic materials and prepare
                practice questions. Answers should distinguish authorized
                ClassMate sources from general knowledge.
              </p>
              <div
                role="note"
                className="mt-6 rounded-xl border border-amber-300/20 bg-amber-300/10 px-4 py-3 text-sm leading-6 text-amber-100"
              >
                The assistant is implemented, but this deployment&apos;s
                configured Gemini project currently needs provider billing
                access enabled for live responses.
              </div>
            </div>

            <div
              role="img"
              aria-label="Illustrative chat preview showing a student asking for help with course notes"
              className="rounded-3xl border border-white/10 bg-white/[0.06] p-4 shadow-2xl shadow-black/20 sm:p-6"
            >
              <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/15 text-blue-200">
                    <Sparkles aria-hidden="true" size={20} />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white">
                      ClassMate Assistant
                    </p>
                    <p className="text-xs text-slate-400">
                      Illustrative chat preview
                    </p>
                  </div>
                </div>
                <span className="rounded-full border border-amber-200/20 bg-amber-200/10 px-2.5 py-1 text-[11px] font-medium text-amber-100">
                  Provider access required
                </span>
              </div>

              <div className="space-y-4 py-5">
                <div className="ml-auto max-w-[88%] rounded-2xl rounded-br-md bg-blue-600 px-4 py-3 text-sm leading-6 text-white">
                  Can you help me review a concept from my course notes?
                </div>
                <div className="max-w-[94%] rounded-2xl rounded-bl-md border border-white/10 bg-white/[0.08] px-4 py-3 text-sm leading-6 text-slate-200">
                  I can explain a topic step by step and, when available, use
                  course materials you are authorized to access.
                  <div className="mt-3 flex items-center gap-2 border-t border-white/10 pt-3 text-xs text-slate-400">
                    <BookOpen aria-hidden="true" size={14} />
                    Authorized course sources when relevant
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-900/70 px-4 py-3 text-xs text-slate-400">
                <span>Ask about a course topic...</span>
                <span className="rounded-lg bg-blue-600 p-2 text-white">
                  <ArrowRight aria-hidden="true" size={15} />
                </span>
              </div>
              <p className="mt-3 text-center text-xs text-slate-500">
                Sample interface only — not a live conversation
              </p>
            </div>
          </div>
        </section>

        <section
          id="roles"
          className="scroll-mt-24 px-5 py-20 sm:px-8 sm:py-24 lg:px-10"
        >
          <div className="mx-auto max-w-7xl">
            <div className="mx-auto mb-12 max-w-2xl text-center">
              <p className="text-sm font-semibold uppercase tracking-[0.16em] text-blue-700">
                Built for every academic role
              </p>
              <h2 className="mt-4 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
                One platform, role-appropriate tools
              </h2>
              <p className="mt-4 text-base leading-7 text-slate-600">
                ClassMate keeps academic workflows connected while respecting
                course and role permissions.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {roles.map(({ title, description, icon: Icon, tone }) => (
                <article
                  key={title}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-900/[0.02] sm:p-6"
                >
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-xl ${tone}`}
                  >
                    <Icon aria-hidden="true" size={21} />
                  </div>
                  <h3 className="mt-5 text-base font-semibold text-slate-900">
                    {title}
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    {description}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section
          id="how-it-works"
          className="scroll-mt-24 bg-blue-50/70 px-5 py-20 sm:px-8 sm:py-24 lg:px-10"
        >
          <div className="mx-auto max-w-7xl">
            <div className="mx-auto mb-12 max-w-2xl text-center">
              <p className="text-sm font-semibold uppercase tracking-[0.16em] text-blue-700">
                How it works
              </p>
              <h2 className="mt-4 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
                A clear path to your academic workspace
              </h2>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              {steps.map((step) => (
                <article
                  key={step.number}
                  className="rounded-2xl border border-blue-100 bg-white p-6 sm:p-7"
                >
                  <p className="text-sm font-bold tracking-wider text-blue-700">
                    {step.number}
                  </p>
                  <h3 className="mt-4 text-lg font-semibold text-slate-900">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    {step.description}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section
          id="why-classmate"
          className="scroll-mt-24 px-5 py-20 sm:px-8 sm:py-24 lg:px-10"
        >
          <div className="mx-auto max-w-7xl">
            <div className="mx-auto mb-12 max-w-2xl text-center">
              <p className="text-sm font-semibold uppercase tracking-[0.16em] text-blue-700">
                Why ClassMate
              </p>
              <h2 className="mt-4 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
                Designed around practical academic needs
              </h2>
            </div>
            <div className="grid gap-x-8 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
              {benefits.map(({ title, description, icon: Icon }) => (
                <div key={title} className="flex items-start gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                    <Icon aria-hidden="true" size={19} />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      {title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-6 text-slate-600">
                      {description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section
          id="faq"
          className="scroll-mt-24 bg-slate-50 px-5 py-20 sm:px-8 sm:py-24 lg:px-10"
        >
          <div className="mx-auto max-w-3xl">
            <div className="mb-10 text-center">
              <p className="text-sm font-semibold uppercase tracking-[0.16em] text-blue-700">
                FAQ
              </p>
              <h2 className="mt-4 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
                Useful things to know
              </h2>
            </div>
            <div className="space-y-3">
              {faqs.map(({ question, answer }) => (
                <details
                  key={question}
                  className="group rounded-2xl border border-slate-200 bg-white px-5 py-1"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-left text-sm font-semibold text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 [&::-webkit-details-marker]:hidden">
                    {question}
                    <ChevronDown
                      aria-hidden="true"
                      size={18}
                      className="shrink-0 text-slate-500 transition-transform group-open:rotate-180"
                    />
                  </summary>
                  <p className="max-w-2xl pb-5 pr-8 text-sm leading-6 text-slate-600">
                    {answer}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="px-5 py-16 sm:px-8 sm:py-20 lg:px-10">
          <div className="relative mx-auto max-w-7xl overflow-hidden rounded-3xl bg-blue-700 px-6 py-12 text-center sm:px-12 sm:py-16">
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(255,255,255,0.2),transparent_55%)]"
            />
            <div className="relative mx-auto max-w-2xl">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 text-white">
                <CheckCircle2 aria-hidden="true" size={24} />
              </div>
              <h2 className="mt-5 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                Make your academic life simpler.
              </h2>
              <p className="mx-auto mt-4 max-w-xl text-sm leading-7 text-blue-100 sm:text-base">
                Bring your courses, resources, and academic activities together
                with ClassMate.
              </p>
              <Link
                href="/register"
                className="mt-8 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-blue-800 shadow-sm transition hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Get Started
                <ArrowRight aria-hidden="true" size={17} />
              </Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
