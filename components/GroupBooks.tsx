"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { errorText } from "@/components/entity/shared";
import { ContentBadges } from "@/components/AdultGate";
import type { Group } from "@/components/GroupMembers";
import SharePicker from "@/components/SharePicker";
import { useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import { useWritingKinds } from "@/lib/localized";
import { buttonPrimary } from "@/lib/ui";
import { timeAgo, useNow } from "@/lib/useNow";

// The writings shared with a reading group. Everyone can open them; a
// writing's owner (and the group's owner) can stop sharing it, and the
// owner sees how many spelling suggestions wait on it.
export default function GroupBooks({ group }: { group: Group }) {
  const { t, locale } = useI18n();
  const kinds = useWritingKinds();
  const unshare = useMutation(api.groups.unshare);
  const showToast = useToast();
  const now = useNow();
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState<Id<"books"> | null>(null);
  const canShare = group.acceptedCount >= 2;

  async function stop(bookId: Id<"books">) {
    setBusy(bookId);
    try {
      await unshare({ groupId: group._id, bookId });
    } catch (err) {
      showToast(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label={t("Paylaşılan yazılar")}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">{t("Paylaşılan yazılar")}</h2>
        <button type="button" disabled={!canShare} onClick={() => setPicking(true)} className={`${buttonPrimary} !h-8 !px-3.5`}>
          {t("Bir yazı paylaş")}
        </button>
      </div>
      {!canShare && <p className="mb-3 text-sm text-muted">{t("Önce gruba en az bir kişi katılsın.")}</p>}
      {group.books.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border px-5 py-8 text-center text-sm text-muted">{t("Henüz paylaşılan yazı yok.")}</p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
          {group.books.map((book) => (
            <li key={book.bookId} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 sm:px-5">
              <div className="min-w-0 flex-1">
                <Link href={`/book/${book.bookId}`} className="block truncate font-display text-xl leading-snug hover:text-accent">
                  {book.title}
                </Link>
                <p className="flex flex-wrap items-center gap-x-1 text-xs text-muted">
                  <ContentBadges adult={book.adult} smut={book.smut} />
                  {kinds[book.kind].label} · {book.sharedByName ? `@${book.sharedByName}` : t("Silinmiş hesap")}
                  {now > 0 && <> · {timeAgo(book.sharedAt, now, locale)}</>}
                </p>
                {book.note && <p className="mt-1 text-sm">{book.note}</p>}
              </div>
              {book.openSuggestions !== null && book.openSuggestions > 0 && (
                <Link href={`/book/${book.bookId}`} className="rounded-full bg-caramel-soft px-3 py-1 text-sm">
                  {t("{n} açık öneri", { n: book.openSuggestions })}
                </Link>
              )}
              {(book.mine || group.isOwner) && (
                <button
                  type="button"
                  disabled={busy === book.bookId}
                  onClick={() => void stop(book.bookId)}
                  className="shrink-0 text-xs text-muted transition-colors hover:text-red-700 disabled:opacity-50"
                >
                  {t("Paylaşımı kaldır")}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {picking && (
        <SharePicker groupId={group._id} sharedBookIds={group.books.map((b) => b.bookId)} onClose={() => setPicking(false)} />
      )}
    </section>
  );
}
