"use client";

import { useState, type RefObject } from "react";
import { useConvexAuth, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import ShareButton from "@/components/ShareButton";
import { useT } from "@/lib/i18n";
import { trimDescription } from "@/lib/seo";
import { buttonPrimary, buttonQuiet, pillInactive } from "@/lib/ui";
import { useToast } from "@/components/Toaster";

// A quote card is picked words on a card, to copy and share. The longest
// quote a card holds, in characters:
export const QUOTE_CARD_MAX = 280;

// `shareable`: the chapter is published in an open, not-+18 writing, so the
// words may become a public page (/quote/<id>, made when the reader shares).
export function QuoteCardDialog({
  quote,
  title,
  chapterId,
  shareable,
  onClose,
}: {
  quote: string;
  title: string;
  chapterId: Id<"chapters">;
  shareable: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const showToast = useToast();
  const { isAuthenticated } = useConvexAuth();
  const shareQuote = useMutation(api.quotes.share);

  async function copy() {
    try {
      await navigator.clipboard.writeText(`“${quote}”\n— ${title}`);
      showToast(t("Alıntı kartı panoya kopyalandı."), "success");
    } catch {
      showToast(t("Alıntı kopyalanamadı."));
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-ink/25 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-label={t("Alıntı kartı")} className="menu-pop w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-[0_30px_80px_-30px_rgba(15,25,57,0.6)]">
        <div className="rounded-2xl bg-accent px-6 py-8 text-center text-accent-contrast">
          <p className="font-display text-2xl leading-snug">“{quote}”</p>
          <p className="mt-5 text-xs uppercase tracking-[0.16em] opacity-75">{title}</p>
        </div>
        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button type="button" onClick={onClose} className={buttonQuiet}>{t("Kapat")}</button>
          <button type="button" onClick={() => void copy()} className={shareable && isAuthenticated ? buttonQuiet : buttonPrimary}>{t("Kopyala")}</button>
          {shareable && isAuthenticated && (
            <ShareButton
              targetType="quote"
              targetId={chapterId}
              path={async () => `/quote/${await shareQuote({ chapterId, quote })}`}
              title={`“${trimDescription(quote, 200)}” — ${title}`}
              placement="above"
              look={buttonPrimary}
            />
          )}
        </div>
      </div>
    </div>
  );
}

export default function QuoteCard({
  container,
  title,
  chapterId,
  shareable,
}: {
  container: RefObject<HTMLElement | null>;
  title: string;
  chapterId: Id<"chapters">;
  shareable: boolean;
}) {
  const t = useT();
  const showToast = useToast();
  const [quote, setQuote] = useState<string | null>(null);

  function open() {
    const selection = window.getSelection();
    const picked =
      selection && container.current?.contains(selection.anchorNode)
        ? selection.toString().replace(/\s+/gu, " ").trim().slice(0, QUOTE_CARD_MAX)
        : "";
    if (!picked) {
      showToast(t("Önce metinden bir alıntı seç."));
      return;
    }
    setQuote(picked);
  }

  return (
    <>
      <button type="button" onClick={open} className={pillInactive}>▣ {t("Alıntı kartı")}</button>
      {quote && <QuoteCardDialog quote={quote} title={title} chapterId={chapterId} shareable={shareable} onClose={() => setQuote(null)} />}
    </>
  );
}
