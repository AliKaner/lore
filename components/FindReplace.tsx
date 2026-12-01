"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";

// Find and replace across the whole writing, from its page. Every match is
// listed by chapter before anything changes; the old text of each changed
// chapter stays in its version history.
export default function FindReplace({ bookId, className }: { bookId: Id<"books">; className: string }) {
  const [open, setOpen] = useState(false);
  const { t } = useI18n();
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        {t("Bul ve değiştir")}
      </button>
      {open && <Dialog bookId={bookId} onClose={() => setOpen(false)} />}
    </>
  );
}

function Dialog({ bookId, onClose }: { bookId: Id<"books">; onClose: () => void }) {
  const { t, num } = useI18n();
  const showToast = useToast();
  const apply = useMutation(api.replace.apply);
  const [find, setFind] = useState("");
  const [replace, setReplace] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(true);
  const [busy, setBusy] = useState(false);
  // Search as the writer pauses, not on every key.
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(find), 250);
    return () => window.clearTimeout(timer);
  }, [find]);
  const preview = useQuery(api.replace.preview, query.trim() ? { bookId, find: query, matchCase, wholeWord } : "skip");

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && !busy && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  async function run() {
    setBusy(true);
    let chapters = 0;
    let replaced = 0;
    try {
      // A few dozen chapters per call, until none are left.
      for (let round = 0; round < 20; round++) {
        const result = await apply({ bookId, find, replace, matchCase, wholeWord });
        chapters += result.changedChapters;
        replaced += result.replacements;
        if (!result.more) break;
      }
      showToast(t("{n} yerde değiştirildi ({c} bölüm).", { n: num(replaced), c: num(chapters) }), "success");
      onClose();
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const total = preview?.total ?? 0;
  const field = "mt-1 h-10 w-full rounded-md border border-border bg-background px-3 text-[15px] outline-none focus:border-accent";

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-ink/30 px-4 pt-[10vh] backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={t("Bul ve değiştir")} className="menu-pop flex max-h-[80vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_30px_80px_-30px_rgba(15,25,57,0.6)]">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="font-display text-2xl">{t("Bul ve değiştir")}</h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label={t("Kapat")} className="text-muted hover:text-foreground">
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
        <div className="grid gap-3 px-5 pt-4 sm:grid-cols-2">
          <label className="text-sm">
            {t("Bul")}
            <input autoFocus value={find} onChange={(e) => setFind(e.target.value)} className={field} placeholder={t("ör. Selin")} />
          </label>
          <label className="text-sm">
            {t("Yerine")}
            <input value={replace} onChange={(e) => setReplace(e.target.value)} className={field} placeholder={t("ör. Selen")} />
          </label>
        </div>
        <div className="flex flex-wrap gap-4 px-5 pt-3 text-sm">
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={wholeWord} onChange={(e) => setWholeWord(e.target.checked)} className="accent-[var(--accent)]" />
            {t("Yalnızca tam kelime")}
          </label>
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} className="accent-[var(--accent)]" />
            {t("Büyük/küçük harfe dikkat et")}
          </label>
        </div>

        <div className="mt-4 min-h-[6rem] flex-1 overflow-y-auto border-t border-border px-5 py-3">
          {!query.trim() ? (
            <p className="py-4 text-sm text-muted">{t("Aradığın kelimeyi yaz; bütün bölümlerde nerelerde geçtiğini burada görürsün.")}</p>
          ) : preview === undefined ? (
            <p className="py-4 text-sm text-muted">{t("Aranıyor…")}</p>
          ) : preview === null ? null : preview.chapters.length === 0 ? (
            <p className="py-4 text-sm text-muted">{t("Senin bölümlerinde bulunamadı.")}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {preview.chapters.map((chapter) => (
                <li key={chapter._id}>
                  <p className="flex items-baseline justify-between gap-3 text-sm">
                    <Link href={`/book/${bookId}/chapter/${chapter._id}`} className="truncate font-medium hover:text-accent">
                      {chapter.title || t("Adsız bölüm")}
                    </Link>
                    <span className="shrink-0 tabular-nums text-xs text-muted">×{num(chapter.count)}</span>
                  </p>
                  {chapter.snippets.map((s, i) => (
                    <p key={i} className="truncate text-xs text-muted">
                      …{s.before}
                      <mark className="rounded bg-caramel-soft px-0.5 text-foreground">
                        <del className="decoration-[#a23a55]">{s.match}</del>
                        {replace && <ins className="ml-0.5 font-medium text-[#1f5a35] no-underline dark:text-[#a6dfb7]">{replace}</ins>}
                      </mark>
                      {s.after}…
                    </p>
                  ))}
                </li>
              ))}
            </ul>
          )}
          {preview && preview.othersCount > 0 && (
            <p className="mt-3 text-xs text-muted">
              {t("Başkalarının yazdığı bölümlerde {n} eşleşme daha var; onlar değişmez.", { n: num(preview.othersCount) })}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3.5">
          <p className="max-w-xs text-xs text-muted">
            {t("Her bölümün eski hâli sürüm geçmişinde kalır. Açık bir düzenleme sekmen varsa önce kapat.")}
          </p>
          <button
            type="button"
            disabled={busy || total === 0 || query !== find}
            onClick={() => void run()}
            className="rounded-full bg-accent px-5 py-2 text-sm font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-45"
          >
            {busy ? t("Değiştiriliyor…") : t("{n} yerde değiştir", { n: num(total) })}
          </button>
        </div>
      </div>
    </div>
  );
}
