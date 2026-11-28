"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";

// Follow a writer, with how many follow them. On your own profile only the
// numbers show.
export default function FollowButton({ userId }: { userId: Id<"users"> }) {
  const status = useQuery(api.follows.status, { userId });
  const toggle = useMutation(api.follows.toggle);
  const showToast = useToast();
  const { t, num } = useI18n();
  const [busy, setBusy] = useState(false);
  const [hover, setHover] = useState(false);
  if (!status) return null;

  const counts = (
    <span className="text-sm text-muted">
      <span className="font-medium tabular-nums text-foreground">{num(status.followers)}{status.capped ? "+" : ""}</span> {t("takipçi")}
      <span className="mx-1.5" aria-hidden="true">·</span>
      <span className="font-medium tabular-nums text-foreground">{num(status.followingCount)}</span> {t("takip edilen")}
    </span>
  );
  if (status.isMe) return <div className="mb-4">{counts}</div>;

  async function flip() {
    setBusy(true);
    try {
      await toggle({ userId });
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      {!status.signedIn ? (
        <Link href="/sign-in" className="rounded-full bg-accent px-4 py-1.5 text-sm font-medium text-accent-contrast hover:bg-accent-hover">
          {t("Takip et")}
        </Link>
      ) : status.following ? (
        <button
          type="button"
          disabled={busy}
          aria-pressed="true"
          onClick={() => void flip()}
          onMouseEnter={() => setHover(true)}
          onMouseLeave={() => setHover(false)}
          className="min-w-[7.5rem] rounded-full border border-border px-4 py-1.5 text-sm transition-colors hover:border-red-300 hover:text-red-700 disabled:opacity-50"
        >
          {hover ? t("Takibi bırak") : t("Takip ediliyor")}
        </button>
      ) : (
        <button
          type="button"
          disabled={busy}
          aria-pressed="false"
          onClick={() => void flip()}
          className="rounded-full bg-accent px-4 py-1.5 text-sm font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50"
        >
          {t("Takip et")}
        </button>
      )}
      {counts}
    </div>
  );
}
