import Image from "next/image";
import Link from "next/link";
import { FiArrowUpRight } from "react-icons/fi";
import logo from "../../../public/logo.png";

export default function Footer() {
  const currentYear = new Date().getFullYear();

  const exploreLinks = [
    { label: "Overview", href: "/#about" },
    { label: "Features", href: "/#features" },
    { label: "How It Works", href: "/#how-it-works" },
    { label: "FAQ", href: "/#faq" },
  ];

  const accountLinks = [
    { label: "Login", href: "/login" },
    { label: "Create an account", href: "/register" },
  ];

  return (
    <footer
      aria-label="Site footer"
      className="border-t border-slate-200 bg-slate-50 text-slate-600"
    >
      <div className="mx-auto max-w-7xl px-5 pb-6 pt-14 sm:px-8 lg:px-10">
        <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-3 lg:gap-12">
          <div>
            <Link
              href="/"
              aria-label="ClassMate home"
              className="flex items-center gap-2"
            >
              <Image
                src={logo}
                alt=""
                width={36}
                height={29}
              />
              <span className="text-xl font-bold tracking-tight text-slate-900">
                Class<span className="text-indigo-600">Mate</span>
              </span>
            </Link>

            <p className="mt-5 max-w-xs text-sm leading-7 text-slate-500">
              A connected academic workspace for courses, resources, and
              university learning communities.
            </p>

            <Link
              href="/register"
              className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-indigo-600 transition hover:text-indigo-800 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600"
            >
              Get Started
              <FiArrowUpRight aria-hidden="true" size={16} />
            </Link>
          </div>

          <nav aria-label="Footer navigation">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
              Explore
            </h2>
            <ul className="mt-5 space-y-3">
              {exploreLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm transition-colors hover:text-indigo-600 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
              Account
            </h2>
            <ul className="mt-5 space-y-3">
              {accountLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm transition-colors hover:text-indigo-600 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-slate-200 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-center text-sm text-slate-500 sm:text-left">
            © {currentYear} ClassMate. All rights reserved.
          </p>
          <p className="text-center text-sm text-slate-500 sm:text-right">
            Academic tools for every role.
          </p>
        </div>
        <p className="mt-3 text-center text-sm text-slate-500">
          Developed by{" "}
          <a
            href="https://www.saheenalamshuvo.me"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-indigo-600 transition hover:text-indigo-800 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600"
          >
            Saheen Alam Shuvo
          </a>
        </p>
      </div>
    </footer>
  );
}
