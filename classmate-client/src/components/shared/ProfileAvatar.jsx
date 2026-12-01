"use client";

import { useState } from "react";
import Image from "next/image";
import { FiUser } from "react-icons/fi";

const STUDENT_AVATAR = "/images/profiles/student.svg";

const ROLE_AVATARS = {
  admin: "/images/profiles/admin.svg",
  faculty: "/images/profiles/faculty.svg",
  cr: "/images/profiles/cr.svg",
  student: STUDENT_AVATAR,
};

const ROLE_LABELS = {
  admin: "Admin",
  faculty: "Faculty",
  cr: "Class Representative",
  student: "Student",
};

const normalizeRole = (role) =>
  typeof role === "string" && Object.hasOwn(ROLE_AVATARS, role.toLowerCase())
    ? role.toLowerCase()
    : "student";

export default function ProfileAvatar({ role, size = 36, className = "" }) {
  const normalizedRole = normalizeRole(role);
  const [fallbackState, setFallbackState] = useState({ role: null, level: 0 });
  const fallbackLevel =
    fallbackState.role === normalizedRole ? fallbackState.level : 0;
  const src =
    fallbackLevel === 1
      ? STUDENT_AVATAR
      : ROLE_AVATARS[normalizedRole];

  if (fallbackLevel === 2) {
    return (
      <span
        role="img"
        aria-label={`${ROLE_LABELS[normalizedRole]} profile picture unavailable`}
        className={`flex shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500 ${className}`}
        style={{ width: size, height: size }}
      >
        <FiUser aria-hidden="true" size={Math.max(16, Math.round(size * 0.55))} />
      </span>
    );
  }

  return (
    <Image
      src={src}
      alt={`${ROLE_LABELS[normalizedRole]} profile picture`}
      width={size}
      height={size}
      className={`shrink-0 rounded-full object-cover ${className}`}
      onError={() =>
        setFallbackState({
          role: normalizedRole,
          level: src === STUDENT_AVATAR ? 2 : 1,
        })
      }
    />
  );
}
