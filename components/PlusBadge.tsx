"use client";

import { useId } from "react";

// The Booktions Plus badge: a gold seal with the owl's glasses (the "oo" of
// the wordmark) and a small plus on the shoulder. Three sizes: a dot beside a
// name, the chip in menus and lists, and the full seal for the membership page.

export function PlusSeal({ className = "h-5 w-5" }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 40 40" className={className} role="img" aria-label="Booktions Plus">
      <defs>
        <linearGradient id={`${id}-gold`} x1="6" y1="4" x2="34" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#f6d58f" />
          <stop offset="0.55" stopColor="#e3af64" />
          <stop offset="1" stopColor="#b9812f" />
        </linearGradient>
      </defs>
      {/* the seal: a scalloped disc */}
      <path
        d="M20 2.2l3.4 2.4 4.1-.5 1.9 3.7 3.8 1.7-.1 4.2 2.5 3.3-1.6 3.9 1.1 4-3.2 2.7-.7 4.1-4.1 1-2.6 3.2-3.9-1.5-3.9 1.5-2.6-3.2-4.1-1-.7-4.1-3.2-2.7 1.1-4-1.6-3.9 2.5-3.3-.1-4.2 3.8-1.7 1.9-3.7 4.1.5z"
        fill={`url(#${id}-gold)`}
        stroke="#8f6220"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      <circle cx="20" cy="20.5" r="11.2" fill="none" stroke="#fff7e0" strokeOpacity="0.55" strokeWidth="1" />
      {/* the owl's glasses */}
      <g fill="none" stroke="#1b2447" strokeWidth="2.1" strokeLinecap="round">
        <circle cx="14.6" cy="19.6" r="4.3" />
        <circle cx="25.4" cy="19.6" r="4.3" />
        <path d="M18.5 18.4q1.5-1.4 3 0" />
      </g>
      <circle cx="14.6" cy="19.8" r="1.35" fill="#1b2447" />
      <circle cx="25.4" cy="19.8" r="1.35" fill="#1b2447" />
      {/* the plus */}
      <path d="M20 25.4v5M17.5 27.9h5" stroke="#1b2447" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

// "Plus" chip for beside a name.
export default function PlusBadge({ className = "", label = "Plus", compact = false }: { className?: string; label?: string; compact?: boolean }) {
  if (compact) {
    return (
      <span title="Booktions Plus" className={`inline-flex shrink-0 align-middle ${className}`}>
        <PlusSeal className="h-4 w-4" />
      </span>
    );
  }
  return (
    <span
      title="Booktions Plus"
      className={`inline-flex shrink-0 items-center gap-1 rounded-full bg-[linear-gradient(135deg,#f6d58f,#e3af64_55%,#c8923c)] py-0.5 pl-0.5 pr-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#1b2447] shadow-[inset_0_0_0_1px_rgba(143,98,32,0.45)] ${className}`}
    >
      <PlusSeal className="h-4 w-4" />
      {label}
    </span>
  );
}
