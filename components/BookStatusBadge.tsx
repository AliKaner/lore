"use client";

import type { BookStatus } from "@/convex/writingKinds";
import { useT } from "@/lib/i18n";

// Whether the writer has finished a writing; unset reads as still going.
export default function BookStatusBadge({ status }: { status: BookStatus | undefined }) {
  const t = useT();
  const complete = status === "complete";
  return (
    <span
      className={`inline-flex h-6 items-center rounded-full border px-2 text-[11px] font-semibold normal-case tracking-normal ${
        complete ? "border-accent bg-accent-soft/60 text-foreground" : "border-border text-muted"
      }`}
    >
      {complete ? t("Tamamlandı") : t("Devam ediyor")}
    </span>
  );
}
