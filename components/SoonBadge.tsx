"use client";

import { useT } from "@/lib/i18n";

// "Soon": a small tag pinned to the corner of something that is drawn but does
// not work yet. Put it inside a `relative` parent; the parent should also be
// disabled (aria-disabled) so nobody clicks into nothing.
export default function SoonBadge({ className = "" }: { className?: string }) {
  const t = useT();
  return (
    <span
      className={`pointer-events-none absolute -right-1.5 -top-2 z-10 rounded-full bg-caramel px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-on-caramel shadow-sm ${className}`}
    >
      {t("Yakında")}
    </span>
  );
}
