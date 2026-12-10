"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { MAX_ANCHOR_CHARS } from "@/lib/textAnchor";
import { buttonPrimary, buttonQuiet, buttonSmall, iconButton, inputBase } from "@/lib/ui";

const MAX_COMMENT = 500;

// Reporting a spelling mistake in some words of a shared writing: the words
// as they stand, the right spelling (the words themselves to start from,
// already selected so typing replaces them), and an optional word for the writer.
export default function TypoPopover({
  quote,
  busy,
  onSend,
  onClose,
}: {
  quote: string;
  busy: boolean;
  onSend: (typo: { suggestion: string; comment?: string }) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [suggestion, setSuggestion] = useState(quote);
  const [comment, setComment] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const tooLong = quote.length > MAX_ANCHOR_CHARS;
  const canSend = !busy && !tooLong && suggestion.trim().length > 0 && suggestion.trim() !== quote;
  const send = () => canSend && onSend({ suggestion: suggestion.trim(), comment: comment.trim() || undefined });

  useEffect(() => input.current?.select(), []);

  return (
    <div
      role="dialog"
      aria-label={t("Yazım hatası bildir")}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) send();
      }}
      className="menu-pop w-[min(19rem,calc(100vw-1rem))] rounded-2xl border border-border bg-surface p-4 shadow-[0_20px_50px_-24px_rgba(15,25,57,0.6)]"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="line-clamp-2 flex-1 border-l-2 border-caramel pl-2 text-xs italic text-foreground/70">{quote}</p>
        <button type="button" onClick={onClose} aria-label={t("Kapat")} className={`${iconButton} -mr-2 -mt-2 !h-8 !w-8`}>
          <X aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
      </div>
      {tooLong && <p className="mt-2 text-xs text-red-700">{t("Seçim en fazla 400 karakter olabilir.")}</p>}
      <input
        ref={input}
        autoFocus
        value={suggestion}
        onChange={(event) => setSuggestion(event.target.value)}
        aria-label={t("Doğru yazım")}
        maxLength={MAX_ANCHOR_CHARS}
        className={`${inputBase} mt-3 !py-1.5`}
      />
      <textarea
        value={comment}
        onChange={(event) => setComment(event.target.value)}
        placeholder={t("İstersen kısa bir not ekle…")}
        aria-label={t("Yazara not")}
        rows={2}
        maxLength={MAX_COMMENT}
        className={`${inputBase} mt-2 resize-none !py-1.5`}
      />
      <div className="mt-3 flex items-center justify-end gap-2">
        <button type="button" onClick={onClose} className={`${buttonQuiet} ${buttonSmall}`}>
          {t("Vazgeç")}
        </button>
        <button type="button" disabled={!canSend} onClick={send} className={`${buttonPrimary} ${buttonSmall}`}>
          {t("Gönder")}
        </button>
      </div>
    </div>
  );
}
