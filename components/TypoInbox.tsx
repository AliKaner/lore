"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import SuggestionRow from "@/components/SuggestionRow";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import { iconButton } from "@/lib/ui";
import { timeAgo, useNow } from "@/lib/useNow";

// The writers' inbox of spelling suggestions from the people a writing is
// shared with: a button (only while something waits) opening the list,
// chapter by chapter.
export default function TypoInbox({ bookId, className }: { bookId: Id<"books">; className: string }) {
  const [open, setOpen] = useState(false);
  const suggestions = useQuery(api.typos.forBook, { bookId });
  const { t, num } = useI18n();
  const waiting = suggestions?.length ?? 0;
  return (
    <>
      {waiting > 0 && (
        <button type="button" onClick={() => setOpen(true)} className={className}>
          {t("Yazım önerileri")} <span className="ml-1 tabular-nums">{num(waiting)}</span>
        </button>
      )}
      {open && suggestions && <Panel bookId={bookId} suggestions={suggestions} onClose={() => setOpen(false)} />}
    </>
  );
}

type Suggestion = NonNullable<FunctionReturnType<typeof api.typos.forBook>>[number];

function Panel({ bookId, suggestions, onClose }: { bookId: Id<"books">; suggestions: Suggestion[]; onClose: () => void }) {
  const seen = useMutation(api.beta.resolveNote);
  const showToast = useToast();
  const { t, locale } = useI18n();
  const now = useNow();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function markSeen(noteId: Id<"notes">) {
    try {
      await seen({ noteId, resolved: true });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  const chapters = new Map<Id<"chapters">, { title: string; rows: Suggestion[] }>();
  for (const row of suggestions) {
    const chapter = chapters.get(row.chapterId) ?? { title: row.chapterTitle, rows: [] };
    chapter.rows.push(row);
    chapters.set(row.chapterId, chapter);
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-ink/30 px-4 pt-[10vh] backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={t("Yazım önerileri")} className="menu-pop flex max-h-[80vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_30px_80px_-30px_rgba(15,25,57,0.6)]">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <h2 className="font-display text-2xl">{t("Yazım önerileri")}</h2>
          <button type="button" onClick={onClose} aria-label={t("Kapat")} className={`${iconButton} -mr-2`}>
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">
          {suggestions.length === 0 && <p className="text-sm text-muted">{t("Bekleyen öneri kalmadı.")}</p>}
          {[...chapters].map(([chapterId, chapter]) => (
            <section key={chapterId} className="mt-4 first:mt-0">
              <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">
                <Link href={`/book/${bookId}/chapter/${chapterId}`} className="transition-colors hover:text-accent">
                  {chapter.title}
                </Link>
              </h3>
              <ul className="mt-2 divide-y divide-border">
                {chapter.rows.map((row) => (
                  <li key={row._id} className="py-3">
                    <SuggestionRow noteId={row._id} quote={row.quote} suggestion={row.suggestion} comment={row.comment} canApply={row.canApply} resolved={false}>
                      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                        <span className="font-medium text-foreground/80">{row.readerName ? `@${row.readerName}` : t("Silinmiş hesap")}</span>
                        {now > 0 && <span>{timeAgo(row.createdAt, now, locale)}</span>}
                        <button type="button" onClick={() => void markSeen(row._id)} className="ml-auto transition-colors hover:text-foreground">
                          {t("Gördüm")}
                        </button>
                      </div>
                    </SuggestionRow>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
