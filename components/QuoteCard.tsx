"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { useConvexAuth, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import ShareButton from "@/components/ShareButton";
import { useT } from "@/lib/i18n";
import { trimDescription } from "@/lib/seo";
import { buttonPrimary, buttonQuiet, pillInactive } from "@/lib/ui";
import { useToast } from "@/components/Toaster";
import { Check, Copy, Download, ImageIcon, X as CloseIcon } from "lucide-react";
import { owlSvg } from "@/lib/owlSvg";
import { drawQuoteCard, postText, unquote, cutQuote, QUOTE_FORMATS, QUOTE_STYLES, type QuoteColors, type QuoteFormat, type QuoteStyle } from "@/lib/quoteImage";
import { absoluteUrl } from "@/lib/site";

// A quote card is picked words on a card, to copy and share. The longest
// quote a card holds, in characters:
export const QUOTE_CARD_MAX = 280;

const STYLE_IDS: QuoteStyle[] = ["theme", "paper", "night", "sage", "ink"];

function themeColors(): QuoteColors {
  const css = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const text = read("--accent-contrast", "#ffffff");
  return { background: read("--accent", "#26428b"), ink: text, accent: text };
}

// `shareable`: the chapter is published in an open, not-+18 writing, so the
// words may become a public page (/quote/<id>, made when the reader shares).
export function QuoteCardDialog({
  quote,
  title,
  source = "",
  chapterId,
  shareable,
  onClose,
}: {
  quote: string;
  title: string;
  // The writing and its writer, under the chapter's title.
  source?: string;
  chapterId: Id<"chapters">;
  shareable: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const showToast = useToast();
  const { isAuthenticated } = useConvexAuth();
  const shareQuote = useMutation(api.quotes.share);
  const [style, setStyle] = useState<QuoteStyle>("theme");
  const [format, setFormat] = useState<QuoteFormat>("square");
  const canvas = useRef<HTMLCanvasElement>(null);
  const words = unquote(quote);
  const public_ = shareable && isAuthenticated;

  useEffect(() => {
    // No canvas to draw on (a test renderer): the words are still in the dialog.
    if (typeof CanvasRenderingContext2D === "undefined") return;
    let live = true;
    const owl = new Image();
    const paint = (mark: HTMLImageElement | null) => {
      const node = canvas.current;
      if (!live || !node) return;
      const family = getComputedStyle(node).fontFamily;
      const colors = style === "theme" ? themeColors() : QUOTE_STYLES[style];
      drawQuoteCard(node, { quote, title, source }, format, colors, family, mark);
    };
    void (document.fonts?.ready ?? Promise.resolve()).then(() => {
      paint(null);
      owl.onload = () => paint(owl);
      owl.src = `data:image/svg+xml;utf8,${encodeURIComponent(owlSvg(style === "night" || style === "ink"))}`;
    });
    return () => {
      live = false;
    };
  }, [quote, title, source, style, format]);

  const picture = () =>
    new Promise<Blob>((resolve, reject) => {
      if (!canvas.current) return reject(new Error("canvas"));
      canvas.current.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("canvas"))), "image/png");
    });

  async function copy() {
    try {
      await navigator.clipboard.writeText(`“${words}”\n— ${[title, source].filter(Boolean).join(", ")}`);
      showToast(t("Alıntı kartı panoya kopyalandı."), "success");
    } catch {
      showToast(t("Alıntı kopyalanamadı."));
    }
  }

  async function download() {
    try {
      const url = URL.createObjectURL(await picture());
      const link = document.createElement("a");
      link.href = url;
      link.download = "booktions-alinti.png";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      showToast(t("Görsel hazırlanamadı."));
    }
  }

  // The promise goes to the clipboard as it is: Safari only allows a write
  // asked for during the click itself.
  async function copyPicture() {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": picture() })]);
      showToast(t("Görsel panoya kopyalandı."), "success");
      return true;
    } catch {
      showToast(t("Görsel kopyalanamadı. İndirip ekleyebilirsin."));
      return false;
    }
  }

  // X takes no picture from a link: it goes to the clipboard to be pasted into
  // the post, and an open passage's link brings its own card.
  async function postToX() {
    const tab = window.open("", "_blank");
    const copied = await copyPicture();
    let link = "";
    if (public_) {
      try {
        link = absoluteUrl(`/quote/${await shareQuote({ chapterId, quote })}`);
      } catch {
        link = "";
      }
    }
    const address = `https://x.com/intent/post?text=${encodeURIComponent(postText(quote, title))}${link ? `&url=${encodeURIComponent(link)}` : ""}`;
    if (tab) {
      tab.opener = null;
      tab.location.href = address;
    }
    if (copied) showToast(t("Görsel panoda: X'te gönderiye yapıştırabilirsin."), "success");
  }

  const chip = (on: boolean) =>
    `h-8 rounded-lg border px-3 text-xs transition-colors ${on ? "border-accent bg-accent-soft text-foreground" : "border-border text-muted hover:text-foreground"}`;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-ink/25 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-label={t("Alıntı kartı")} className="menu-pop max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-surface p-5 shadow-[0_30px_80px_-30px_rgba(15,25,57,0.6)]">
        <div className="flex justify-center">
          <canvas ref={canvas} aria-hidden="true" className="h-auto max-h-[46vh] w-auto max-w-full rounded-xl border border-border font-display" width={QUOTE_FORMATS[format].width} height={QUOTE_FORMATS[format].height} />
        </div>
        <div className="sr-only">
          <p>“{words}”</p>
          <p>{title}</p>
          {source && <p>{source}</p>}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label={t("Kart rengi")} className="flex gap-2">
            {STYLE_IDS.map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={style === id}
                aria-label={id === "theme" ? t("Temaya uygun") : t(QUOTE_STYLES[id].label)}
                title={id === "theme" ? t("Temaya uygun") : t(QUOTE_STYLES[id].label)}
                onClick={() => setStyle(id)}
                className={`flex h-8 w-8 items-center justify-center rounded-full border ${style === id ? "border-foreground" : "border-border"}`}
                style={{ background: id === "theme" ? "var(--accent)" : QUOTE_STYLES[id].background, color: id === "theme" ? "var(--accent-contrast)" : QUOTE_STYLES[id].ink }}
              >
                {style === id && <Check aria-hidden="true" className="h-4 w-4" />}
              </button>
            ))}
          </div>
          <div role="group" aria-label={t("Görsel boyutu")} className="flex gap-1.5">
            {(Object.keys(QUOTE_FORMATS) as QuoteFormat[]).map((id) => (
              <button key={id} type="button" aria-pressed={format === id} onClick={() => setFormat(id)} className={chip(format === id)}>
                {QUOTE_FORMATS[id].label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <button type="button" onClick={() => void download()} className={buttonQuiet}>
            <Download aria-hidden="true" className="h-4 w-4" />{t("İndir")}
          </button>
          <button type="button" onClick={() => void copyPicture()} className={buttonQuiet}>
            <ImageIcon aria-hidden="true" className="h-4 w-4" />{t("Görseli kopyala")}
          </button>
          <button type="button" onClick={() => void copy()} className={buttonQuiet}>
            <Copy aria-hidden="true" className="h-4 w-4" />{t("Kopyala")}
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2.5 border-t border-border pt-4">
          <button type="button" onClick={onClose} className={`${buttonQuiet} mr-auto`}>
            <CloseIcon aria-hidden="true" className="h-4 w-4" />{t("Kapat")}
          </button>
          <button type="button" onClick={() => void postToX()} className={public_ ? buttonQuiet : buttonPrimary}>{t("X'te paylaş")}</button>
          {public_ && (
            <ShareButton
              targetType="quote"
              targetId={chapterId}
              path={async () => `/quote/${await shareQuote({ chapterId, quote })}`}
              title={`“${trimDescription(words, 200)}” — ${title}`}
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
  source,
  chapterId,
  shareable,
}: {
  container: RefObject<HTMLElement | null>;
  title: string;
  source?: string;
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
        ? cutQuote(selection.toString().replace(/\s+/gu, " ").trim(), QUOTE_CARD_MAX)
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
      {quote && <QuoteCardDialog quote={quote} title={title} source={source} chapterId={chapterId} shareable={shareable} onClose={() => setQuote(null)} />}
    </>
  );
}
