"use client";

import { useEffect, useState, type RefObject } from "react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import { buttonPrimary, buttonQuiet, buttonSmall, iconButton, inputBase } from "@/lib/ui";
import { anchorForRange, lineRangeAtY, locate, surface, textMap } from "@/lib/textAnchor";
import { Bookmark as BookmarkIcon, StickyNote, Underline as UnderlineIcon, X } from "lucide-react";
import { BOOKMARK_LOOK, useBookmarkStyle } from "@/lib/bookmarkStyle";

// Follows the reader down the page (desktop only): a ruler that tracks
// whichever line sits under it, with three things you can do to that one
// line — bookmark it, underline it (kept as a quote, in "Alıntılarım"), or
// pin a post-it on it. Saved quotes and post-its are tinted back into the
// text with the CSS custom highlight API, so the page itself never changes.

const RULER_FRACTION = 0.42;

type PostitColor = "caramel" | "sapphire" | "rose" | "sage";
const COLORS: { id: PostitColor; dot: string; border: string }[] = [
  { id: "caramel", dot: "bg-caramel", border: "var(--caramel)" },
  { id: "sapphire", dot: "bg-sapphire", border: "var(--sapphire)" },
  { id: "rose", dot: "bg-[#d9667f]", border: "#d9667f" },
  { id: "sage", dot: "bg-[#6f9c7d]", border: "#6f9c7d" },
];

type CSSHighlights = { set(name: string, h: unknown): void; delete(name: string): void };
const highlights = () =>
  typeof CSS !== "undefined" && "highlights" in CSS ? (CSS as unknown as { highlights: CSSHighlights }).highlights : null;
const Highlight = () =>
  typeof window !== "undefined" ? (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight : undefined;

// `selected`: the reader chose the words themselves (any number of lines);
// otherwise it is the one line under the ruler.
type Line = { rect: DOMRect; columnRight: number; anchor: { quote: string; before: string }; selected: boolean };

export default function ReaderTools({
  container,
  chapterId,
}: {
  container: RefObject<HTMLElement | null>;
  chapterId: Id<"chapters">;
}) {
  const { isAuthenticated } = useConvexAuth();
  const quotes = useQuery(api.quotes.forChapter, isAuthenticated ? { chapterId } : "skip");
  const postits = useQuery(api.postits.forChapter, isAuthenticated ? { chapterId } : "skip");
  const popular = useQuery(api.quotes.popularForChapter, { chapterId });
  const setBookmark = useMutation(api.bookmarks.set);
  const [chosenStyle] = useBookmarkStyle();
  const addQuote = useMutation(api.quotes.add);
  const removeQuote = useMutation(api.quotes.remove);
  const addPostit = useMutation(api.postits.add);
  const showToast = useToast();
  const { t } = useI18n();

  const [line, setLine] = useState<Line | null>(null);
  const [composer, setComposer] = useState(false);
  const [color, setColor] = useState<PostitColor>("caramel");
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  // Where the ruler is pointing, kept in sync as the reader scrolls.
  useEffect(() => {
    if (!isAuthenticated || composer) return;
    let frame = 0;
    const place = () => {
      frame = 0;
      const root = surface(container.current);
      if (!root) {
        setLine(null);
        return;
      }
      const columnRight = root.getBoundingClientRect().right;
      // Words the reader selected win over the ruler: a quote may run over
      // several lines or paragraphs.
      const selection = window.getSelection();
      const chosen = selection && !selection.isCollapsed && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
      if (chosen && root.contains(chosen.commonAncestorContainer)) {
        const picked = anchorForRange(root, chosen);
        if (picked) {
          setLine({ rect: chosen.getBoundingClientRect(), columnRight, anchor: picked, selected: true });
          return;
        }
      }
      const range = lineRangeAtY(root, window.innerHeight * RULER_FRACTION);
      const anchor = range && anchorForRange(root, range);
      setLine(range && anchor ? { rect: range.getBoundingClientRect(), columnRight, anchor, selected: false } : null);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    document.addEventListener("selectionchange", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("selectionchange", schedule);
    };
  }, [container, isAuthenticated, composer]);

  // Tint the reader's own saved quotes and post-its back into the text, and
  // the lines other readers underlined too (never attributed, just a quiet
  // dotted line — see popularForChapter).
  useEffect(() => {
    const root = surface(container.current);
    if (!root || !popular) return;
    const mineQuotes = quotes ?? [];
    const minePostits = postits ?? [];
    const paint = () => {
      const registry = highlights();
      const H = Highlight();
      if (!registry || !H) return;
      const map = textMap(root);
      registry.set("booktions-quote", new H(...mineQuotes.map((q) => locate(map, q)).filter((r): r is Range => r !== null)));
      const mine = new Set(mineQuotes.map((q) => `${q.quote}\u0000${q.before}`));
      const othersRanges = popular
        .filter((p) => !mine.has(`${p.quote}\u0000${p.before}`))
        .map((p) => locate(map, p))
        .filter((r): r is Range => r !== null);
      registry.set("booktions-quote-popular", new H(...othersRanges));
      for (const { id } of COLORS) {
        const ranges = minePostits.filter((p) => p.color === id).map((p) => locate(map, p)).filter((r): r is Range => r !== null);
        registry.set(`booktions-postit-${id}`, new H(...ranges));
      }
    };
    paint();
    let frame = 0;
    const observer = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(paint);
    });
    observer.observe(root, { subtree: true, childList: true, characterData: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      highlights()?.delete("booktions-quote");
      highlights()?.delete("booktions-quote-popular");
      for (const { id } of COLORS) highlights()?.delete(`booktions-postit-${id}`);
    };
  }, [container, quotes, postits, popular]);

  if (!isAuthenticated || !line) return null;

  const existingQuote = (quotes ?? []).find((q) => q.quote === line.anchor.quote && q.before === line.anchor.before);

  async function act(run: () => Promise<unknown>) {
    try {
      await run();
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  async function savePostit() {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await addPostit({ chapterId, ...line!.anchor, color, name, body: body.trim() || undefined });
      setComposer(false);
      setName("");
      setBody("");
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const composerTop = Math.min(
    typeof window === "undefined" ? 0 : window.innerHeight - 280,
    Math.max(16, line.rect.top - 60),
  );

  // The tools stand just beside the text column, not out at the screen's edge.
  const viewportWidth = typeof window === "undefined" ? 1280 : window.innerWidth;
  const toolsLeft = Math.min(line.columnRight + 14, viewportWidth - 48);
  const composerLeft = Math.min(line.columnRight + 14, viewportWidth - 272);

  return (
    <>
      {!line.selected && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-20 hidden rounded-sm bg-accent-soft/40 lg:block"
          style={{ top: line.rect.top, left: line.rect.left, width: line.rect.width, height: line.rect.height }}
        />
      )}
      <div
        className="fixed z-20 hidden -translate-y-1/2 flex-col gap-1.5 lg:flex"
        style={{ top: line.rect.top + line.rect.height / 2, left: toolsLeft }}
      >
        <button
          type="button"
          onClick={() => void act(async () => {
            await setBookmark({ chapterId, ...line.anchor, style: chosenStyle });
            showToast(t("Ayraç buraya kondu."), "success");
          })}
          title={t("Buraya ayraç koy")}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-muted shadow-sm transition-[border-color,color,transform] duration-150 hover:scale-110 hover:border-accent hover:text-accent active:scale-95"
        >
          <BookmarkIcon aria-hidden="true" className="h-4 w-4" style={{ color: BOOKMARK_LOOK[chosenStyle].color }} />
        </button>
        <button
          type="button"
          onClick={() =>
            void act(() =>
              existingQuote ? removeQuote({ quoteId: existingQuote._id }) : addQuote({ chapterId, ...line.anchor }),
            )
          }
          title={line.selected ? t("Seçtiğin yerin altını çiz") : t("Bu satırın altını çiz")}
          className={`flex h-8 w-8 items-center justify-center rounded-lg border shadow-sm transition-[border-color,color,transform] duration-150 hover:scale-110 active:scale-95 ${
            existingQuote ? "border-sapphire bg-sapphire-soft text-sapphire" : "border-border bg-surface text-muted hover:border-accent hover:text-accent"
          }`}
        >
          <UnderlineIcon aria-hidden="true" className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setComposer(true)}
          title={t("Postit bırak")}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-muted shadow-sm transition-[border-color,color,transform] duration-150 hover:scale-110 hover:border-accent hover:text-accent active:scale-95"
        >
          <StickyNote aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
      {composer && (
        <div
          className="menu-pop fixed z-30 w-64 rounded-2xl border border-border bg-surface p-4 shadow-[0_20px_50px_-24px_rgba(15,25,57,0.6)]"
          style={{ top: composerTop, left: composerLeft }}
        >
          <div className="flex items-start justify-between gap-2">
            <p className="line-clamp-2 flex-1 border-l-2 pl-2 text-xs italic text-muted" style={{ borderColor: COLORS.find((c) => c.id === color)!.border }}>
              {line.anchor.quote}
            </p>
            <button type="button" onClick={() => setComposer(false)} aria-label={t("Kapat")} className={`${iconButton} -mr-2 -mt-2 !h-8 !w-8`}>
              <X aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-3 flex gap-2">
            {COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-label={c.id}
                aria-pressed={color === c.id}
                onClick={() => setColor(c.id)}
                className={`h-6 w-6 rounded-full transition-transform duration-150 hover:scale-110 active:scale-90 ${c.dot} ${color === c.id ? "ring-2 ring-offset-2 ring-offset-surface ring-foreground/60" : ""}`}
              />
            ))}
          </div>
          <input
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t("Ad ver (ör. güzel replik)")}
            aria-label={t("Postitin adı")}
            className={`${inputBase} mt-3 !py-1.5`}
          />
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            placeholder={t("İstersen birkaç kelime ekle…")}
            rows={2}
            className={`${inputBase} mt-2 resize-none !py-1.5`}
          />
          <div className="mt-3 flex items-center justify-end gap-2">
            <button type="button" onClick={() => setComposer(false)} className={`${buttonQuiet} ${buttonSmall}`}>
              {t("Vazgeç")}
            </button>
            <button
              type="button"
              disabled={busy || !name.trim()}
              onClick={() => void savePostit()}
              className={`${buttonPrimary} ${buttonSmall}`}
            >
              {t("Postiti bırak")}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
