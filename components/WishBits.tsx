"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import PlusBadge from "@/components/PlusBadge";
import { useT } from "@/lib/i18n";

export type WishCategory = "feature" | "improvement" | "writing" | "other";
export type WishStatus = "open" | "planned" | "building" | "done" | "declined";

// The Turkish text is the translation key (see lib/i18n/wishlist.ts).
export const WISH_CATEGORIES: { id: WishCategory; label: string }[] = [
  { id: "feature", label: "Yeni özellik" },
  { id: "improvement", label: "İyileştirme" },
  { id: "writing", label: "Yazma deneyimi" },
  { id: "other", label: "Diğer" },
];

export const WISH_STATUSES: { id: WishStatus; label: string; tone: string }[] = [
  { id: "open", label: "Oylamada", tone: "bg-foreground/10 text-muted" },
  { id: "planned", label: "Planlandı", tone: "bg-sapphire-soft text-sapphire" },
  { id: "building", label: "Yapılıyor", tone: "bg-caramel-soft text-caramel-strong" },
  { id: "done", label: "Tamamlandı", tone: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300" },
  { id: "declined", label: "Reddedildi", tone: "bg-foreground/5 text-muted/70 line-through decoration-muted/40" },
];

const chip = "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium";

export function StatusChip({ status }: { status: WishStatus }) {
  const t = useT();
  const entry = WISH_STATUSES.find((s) => s.id === status);
  if (!entry) return null;
  return <span className={`${chip} ${entry.tone}`}>{t(entry.label)}</span>;
}

export function CategoryChip({ category }: { category: WishCategory }) {
  const t = useT();
  const entry = WISH_CATEGORIES.find((c) => c.id === category);
  if (!entry) return null;
  return <span className={`${chip} border border-border text-muted`}>{t(entry.label)}</span>;
}

// Who wrote it: the name, the Plus seal when they have Plus and a chip when
// they are on the Booktions team.
export function WishAuthor({ username, hasPlus, isAdmin }: { username: string | null; hasPlus: boolean; isAdmin: boolean }) {
  const t = useT();
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className="font-medium text-foreground/80">{username ? `@${username}` : t("Silinmiş hesap")}</span>
      {hasPlus && <PlusBadge compact />}
      {isAdmin && <span className={`${chip} bg-ink text-on-ink`}>{t("Yönetici")}</span>}
    </span>
  );
}

// The big like count on the left of a request, Reddit/Canny style. Clicking
// it votes or takes the vote back; it is locked once the request is closed.
export function WishVoteButton({
  postId,
  voteCount,
  voted,
  status,
  large = false,
}: {
  postId: Id<"wishPosts">;
  voteCount: number;
  voted: boolean;
  status: WishStatus;
  large?: boolean;
}) {
  const t = useT();
  const toggleVote = useMutation(api.wishlist.toggleVote);
  const showToast = useToast();
  const [pending, setPending] = useState(false);
  const closed = status === "done" || status === "declined";

  async function toggle() {
    setPending(true);
    try {
      await toggleVote({ postId });
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void toggle()}
      disabled={pending || closed}
      aria-pressed={voted}
      aria-label={voted ? t("Beğenmekten vazgeç") : t("Beğen")}
      title={closed ? t("Bu istek kapandı, artık oy verilemez.") : undefined}
      className={`flex shrink-0 flex-col items-center justify-center rounded-xl border transition-colors disabled:opacity-60 ${
        large ? "h-24 w-20" : "h-20 w-16"
      } ${
        voted
          ? "border-accent bg-accent text-accent-contrast"
          : "border-border bg-surface text-foreground hover:border-accent"
      }`}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 12l6-7 6 7" />
      </svg>
      <span className={`font-display leading-none tabular-nums ${large ? "mt-1.5 text-3xl" : "mt-1 text-2xl"}`}>{voteCount}</span>
    </button>
  );
}
