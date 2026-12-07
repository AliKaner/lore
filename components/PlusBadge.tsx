"use client";

import { OwlFrame } from "@/components/Owl";

// The Booktions Plus mark: the Booktions owl wearing a golden crown. It
// takes the colours of the theme it sits in; only the crown stays gold.
// Three uses: the owl alone beside a name (`compact`), the chip in menus and
// lists, and the large owl on the membership page.

export function PlusSeal({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <span role="img" aria-label="Booktions Plus" className={`inline-flex items-center justify-center ${className}`}>
      <OwlFrame frame="idle" crop crown className="h-full w-full" />
    </span>
  );
}

// "Plus" chip for beside a name: dark, so the gold crown stands out on any page.
export default function PlusBadge({ className = "", label = "Plus", compact = false }: { className?: string; label?: string; compact?: boolean }) {
  if (compact) {
    return (
      <span title="Booktions Plus" className={`inline-flex shrink-0 align-middle ${className}`}>
        <PlusSeal className="h-5 w-4" />
      </span>
    );
  }
  return (
    <span
      title="Booktions Plus"
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full bg-ink py-0.5 pl-1.5 pr-2.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-[#f6d58f] shadow-[inset_0_0_0_1px_rgba(227,175,100,0.55)] ${className}`}
    >
      <PlusSeal className="h-[1.15rem] w-[0.9rem]" />
      {label}
    </span>
  );
}
