"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { Trash2, X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { TRASH_DAYS } from "@/lib/trash";
import { useI18n } from "@/lib/i18n";
import { buttonDangerSolid, buttonQuiet, iconButton, inputBase } from "@/lib/ui";

// A writing longer than this is not sent to the trash on one click: the
// writer types its name first, so months of work can't go by a slip.
export const BIG_WRITING_WORDS = 1000;

// The word that has to be typed to confirm: the writing's name.
export function confirmPhrase(title: string) {
  return title.trim();
}

export function matchesPhrase(typed: string, title: string) {
  const phrase = confirmPhrase(title);
  return phrase !== "" && typed.trim().toLocaleLowerCase("tr-TR") === phrase.toLocaleLowerCase("tr-TR");
}

// The trash can on a writing in the desk. Short writings go to the trash at
// once (they can be restored for 30 days); long ones ask for their name first.
export default function TrashBookButton({
  bookId,
  title,
  words,
  className = "",
}: {
  bookId: Id<"books">;
  title: string;
  words: number;
  className?: string;
}) {
  const { t, num } = useI18n();
  const remove = useMutation(api.books.remove);
  const showToast = useToast();
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const big = words > BIG_WRITING_WORDS;
  const ready = matchesPhrase(typed, title);

  useEffect(() => {
    if (!asking) return;
    input.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && !busy && setAsking(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [asking, busy]);

  async function trash() {
    setBusy(true);
    try {
      await remove({ bookId });
      showToast(t("Çöp kutusuna taşındı."), "success");
      setAsking(false);
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        title={t("Çöp kutusuna taşı")}
        aria-label={t("Çöp kutusuna taşı")}
        disabled={busy}
        onClick={() => {
          if (big) {
            setTyped("");
            setAsking(true);
          } else void trash();
        }}
        className={`${iconButton} !h-8 !w-8 hover:!text-red-700 ${className}`}
      >
        <Trash2 aria-hidden="true" />
      </button>
      {asking && (
        <div
          className="fixed inset-0 z-[60] flex items-start justify-center bg-ink/30 px-4 pt-[14vh] backdrop-blur-[2px]"
          onMouseDown={(event) => event.target === event.currentTarget && !busy && setAsking(false)}
        >
          <form
            role="alertdialog"
            aria-modal="true"
            aria-label={t("Çöp kutusuna taşı")}
            onSubmit={(event) => {
              event.preventDefault();
              if (ready && !busy) void trash();
            }}
            className="menu-pop w-full max-w-md overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_30px_80px_-30px_rgba(15,25,57,0.6)]"
          >
            <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
              <h2 className="font-display text-2xl">{t("Bu yazıyı silmek istiyor musun?")}</h2>
              <button type="button" onClick={() => setAsking(false)} disabled={busy} aria-label={t("Kapat")} className={`${iconButton} -mr-2`}>
                <X aria-hidden="true" />
              </button>
            </div>
            <div className="px-5 py-5">
              <p className="text-sm leading-relaxed text-muted">
                {t("“{title}” {n} kelime. Çöp kutusuna taşınacak ve kimse göremeyecek; {days} gün içinde geri yükleyebilirsin, sonra kalıcı olarak silinir.", {
                  title: title.trim(),
                  n: num(words),
                  days: TRASH_DAYS,
                })}
              </p>
              <label className="mt-4 block text-sm">
                {t("Emin olduğunu göstermek için yazının adını yaz:")}
                <span className="mt-1 block select-all font-display text-lg text-foreground">{confirmPhrase(title)}</span>
                <input
                  ref={input}
                  value={typed}
                  onChange={(event) => setTyped(event.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  className={`${inputBase} mt-2`}
                />
              </label>
              <div className="mt-5 flex items-center justify-end gap-2">
                <button type="button" onClick={() => setAsking(false)} disabled={busy} className={buttonQuiet}>
                  {t("Vazgeç")}
                </button>
                <button type="submit" disabled={!ready || busy} className={`${buttonDangerSolid} disabled:opacity-50`}>
                  {busy ? t("Siliniyor…") : t("Çöp kutusuna taşı")}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
