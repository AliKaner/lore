"use client";

import { useT } from "@/lib/i18n";

// "Soon": a small tag for something that is drawn but does not work yet.
// By default it is pinned to the corner of a `relative` parent (the parent
// should also be disabled, aria-disabled, so nobody clicks into nothing).
// With `inline` it sits in the flow instead, at the end of a row of a menu.
export default function SoonBadge({ className = "", inline = false }: { className?: string; inline?: boolean }) {
  const t = useT();
  return (
    <span
      className={`pointer-events-none z-10 rounded-full bg-caramel px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-on-caramel ${
        inline ? "shrink-0 leading-4" : "absolute -right-1.5 -top-2 shadow-sm"
      } ${className}`}
    >
      {t("Yakında")}
    </span>
  );
}
