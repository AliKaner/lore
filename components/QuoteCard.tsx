"use client";

import { useState, type RefObject } from "react";
import { useT } from "@/lib/i18n";
import { buttonPrimary, buttonQuiet, pillInactive } from "@/lib/ui";
import { useToast } from "@/components/Toaster";

export default function QuoteCard({ container, title }: { container: RefObject<HTMLElement | null>; title: string }) {
  const t = useT();
  const showToast = useToast();
  const [quote, setQuote] = useState<string | null>(null);

  function open() {
    const selection = window.getSelection()?.toString().replace(/\s+/gu, " ").trim() ?? "";
    if (!selection || !container.current?.contains(window.getSelection()?.anchorNode ?? null)) {
      showToast(t("Önce metinden bir alıntı seç."));
      return;
    }
    setQuote(selection.slice(0, 280));
  }

  async function copy() {
    if (!quote) return;
    try {
      await navigator.clipboard.writeText(`“${quote}”\n— ${title}`);
      showToast(t("Alıntı kartı panoya kopyalandı."), "success");
    } catch {
      showToast(t("Alıntı kopyalanamadı."));
    }
  }

  return (
    <>
      <button type="button" onClick={open} className={pillInactive}>▣ {t("Alıntı kartı")}</button>
      {quote && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-ink/25 p-4 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-label={t("Alıntı kartı")} className="menu-pop w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-[0_30px_80px_-30px_rgba(15,25,57,0.6)]">
            <div className="rounded-2xl bg-accent px-6 py-8 text-center text-accent-contrast">
              <p className="font-display text-2xl leading-snug">“{quote}”</p>
              <p className="mt-5 text-xs uppercase tracking-[0.16em] opacity-75">{title}</p>
            </div>
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button type="button" onClick={() => setQuote(null)} className={buttonQuiet}>{t("Kapat")}</button>
              <button type="button" onClick={() => void copy()} className={buttonPrimary}>{t("Kopyala")}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
