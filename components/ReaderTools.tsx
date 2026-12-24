"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { LEGACY_QUOTE_COLOR, MARK_COLORS, type MarkColor } from "@/convex/markColors";
import FloatingBox from "@/components/FloatingBox";
import MarkPopover, { ActionNotice, type OpenMark } from "@/components/MarkPopover";
import PostitComposer from "@/components/PostitComposer";
import PostitPins from "@/components/PostitPins";
import { QUOTE_CARD_MAX, QuoteCardDialog } from "@/components/QuoteCard";
import { cutQuote } from "@/lib/quoteImage";
import SelectionToolbar from "@/components/SelectionToolbar";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import TypoPopover from "@/components/TypoPopover";
import { useI18n } from "@/lib/i18n";
import { anchorOfRange } from "@/lib/floatingPosition";
import { MARK_LOOK, useMarkColor } from "@/lib/markColors";
import { anchorForRange, lineRangeAtY, locate, markAtPoint, MAX_ANCHOR_CHARS, surface, textMap } from "@/lib/textAnchor";
import { Bookmark as BookmarkIcon, StickyNote, Underline as UnderlineIcon } from "lucide-react";
import { BOOKMARK_LOOK, useBookmarkColor, useBookmarkStyle } from "@/lib/bookmarkStyle";
import { isPlusColor } from "@/convex/markColors";

// Marking up the page while reading. Select words and a small toolbar rises
// at them: underline exactly those words, leave a post-it on them, or make a
// quote card. Underlines are kept as quotes (in "Alıntılarım"), post-its sit
// in the margin as pins; both are tinted back into the text with the CSS
// custom highlight API, so the page itself never changes. Click either to
// see it, recolour it or take it off. On a wide screen a ruler also follows
// the reader down the page, for doing the same to one whole line (or
// dropping a bookmark) without selecting anything.

const RULER_FRACTION = 0.42;
// The ruler's tools stand this far from the text column, clear of the post-it pins.
const RULER_GAP = 38;
// How long the "done — undo" note stays at the words.
const NOTICE_MS = 6000;
const FLASH_MS = 900;

type CSSHighlights = { set(name: string, h: unknown): void; delete(name: string): void };
const highlights = () =>
  typeof CSS !== "undefined" && "highlights" in CSS ? (CSS as unknown as { highlights: CSSHighlights }).highlights : null;
const Highlight = () =>
  typeof window !== "undefined" ? (window as unknown as { Highlight?: new (...r: Range[]) => { priority: number } }).Highlight : undefined;

// Where each layer of tint sits when two overlap: the later wins.
const PRIORITY = { popular: 0, quote: 1, postit: 2, active: 3, flash: 4 };

function tint(name: string, ranges: Range[], priority: number) {
  const registry = highlights();
  const H = Highlight();
  if (!registry || !H) return;
  const highlight = new H(...ranges);
  highlight.priority = priority;
  registry.set(name, highlight);
}

const quoteLayer = (color: MarkColor) => `booktions-quote-${color}`;
const postitLayer = (color: MarkColor) => `booktions-postit-${color}`;

// What the reader aimed at: the words as a range and as an anchor.
type Target = { range: Range; anchor: { quote: string; before: string } };

// The words of a range, anchored the way the server keeps them (trimmed).
function targetOf(root: HTMLElement, range: Range): Target | null {
  const anchor = anchorForRange(root, range);
  return anchor ? { range, anchor: { quote: anchor.quote.trim(), before: anchor.before.trim() } } : null;
}

// What the tools are doing: following the selection, writing a post-it for
// some words, or confirming what was just done (with the way back).
type Mode =
  | { step: "tools" }
  | { step: "postit"; target: Target }
  | { step: "typo"; target: Target }
  | { step: "notice"; range: Range; label: string; undo: () => Promise<unknown> };

type Marks = {
  quotes: { id: Id<"quotes">; range: Range }[];
  postits: { id: Id<"postits">; range: Range }[];
};

type Ruler = { rect: DOMRect; columnRight: number; target: Target };

export default function ReaderTools({
  container,
  chapterId,
  title,
  source,
  shareable,
}: {
  container: RefObject<HTMLElement | null>;
  chapterId: Id<"chapters">;
  title: string;
  // The writing and its writer, for the quote card.
  source?: string;
  // Whether a quote from this chapter may become a public page (QuoteCardDialog).
  shareable: boolean;
}) {
  const { isAuthenticated } = useConvexAuth();
  const quotes = useQuery(api.quotes.forChapter, isAuthenticated ? { chapterId } : "skip");
  const postits = useQuery(api.postits.forChapter, isAuthenticated ? { chapterId } : "skip");
  const canSuggest = useQuery(api.typos.canSuggest, isAuthenticated ? { chapterId } : "skip");
  const popular = useQuery(api.quotes.popularForChapter, { chapterId });
  const setBookmark = useMutation(api.bookmarks.set);
  const addQuote = useMutation(api.quotes.add);
  const removeQuote = useMutation(api.quotes.remove);
  const recolorQuote = useMutation(api.quotes.recolor);
  const addPostit = useMutation(api.postits.add);
  const removePostit = useMutation(api.postits.remove);
  const addTypo = useMutation(api.typos.add);
  const [chosenStyle] = useBookmarkStyle();
  const [picked, setColor] = useMarkColor();
  const [pickedBookmarkColor] = useBookmarkColor();
  const isPlus = useQuery(api.plus.mine, {})?.isPlus === true;
  // A Plus colour chosen while a member is not sent once Plus has ended.
  const color = isPlus || !isPlusColor(picked) ? picked : "caramel";
  const bookmarkColor = isPlus ? (pickedBookmarkColor ?? undefined) : undefined;
  const showToast = useToast();
  const { t } = useI18n();

  const [mode, setMode] = useState<Mode>({ step: "tools" });
  const [selected, setSelected] = useState<Target | null>(null);
  const [ruler, setRuler] = useState<Ruler | null>(null);
  const [open, setOpen] = useState<{ kind: "quote" | "postit"; id: string; range: Range } | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [card, setCard] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [touch, setTouch] = useState(false);
  const [, setScrolled] = useState(0);
  const marks = useRef<Marks>({ quotes: [], postits: [] });
  const flashTimer = useRef(0);

  // The selection: the toolbar follows whatever words the reader has chosen.
  // With a mouse it waits for the button to come up; on a touch screen the
  // selection settles as the handles are dragged, so it waits for that.
  const writing = mode.step === "postit" || mode.step === "typo";
  useEffect(() => {
    if (!isAuthenticated || writing) return;
    let timer = 0;
    let dragging = false;
    let touching = false;
    const read = () => {
      const root = surface(container.current);
      const selection = window.getSelection();
      const range = selection && !selection.isCollapsed && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
      if (!root || !range || !root.contains(range.commonAncestorContainer)) {
        setSelected(null);
        return;
      }
      const target = targetOf(root, range.cloneRange());
      setSelected(target);
      if (target) {
        setMode((now) => (now.step === "notice" ? { step: "tools" } : now));
        setOpen(null);
      }
    };
    const schedule = () => {
      window.clearTimeout(timer);
      if (!dragging) timer = window.setTimeout(read, touching ? 300 : 80);
    };
    const press = (event: PointerEvent) => {
      touching = event.pointerType !== "mouse";
      setTouch(touching);
    };
    const down = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || !surface(container.current)?.contains(event.target as Node)) return;
      dragging = true;
      setSelected(null);
    };
    const up = () => {
      dragging = false;
      schedule();
    };
    document.addEventListener("pointerdown", press, true);
    document.addEventListener("pointerdown", down);
    document.addEventListener("pointerup", up);
    document.addEventListener("pointercancel", up);
    document.addEventListener("selectionchange", schedule);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerdown", press, true);
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("pointercancel", up);
      document.removeEventListener("selectionchange", schedule);
    };
  }, [container, isAuthenticated, writing]);

  // The ruler: whichever line sits under it, kept in sync as the reader scrolls.
  useEffect(() => {
    if (!isAuthenticated) return;
    let frame = 0;
    const place = () => {
      frame = 0;
      const root = surface(container.current);
      if (!root) {
        setRuler(null);
        return;
      }
      const range = lineRangeAtY(root, window.innerHeight * RULER_FRACTION);
      const target = range && targetOf(root, range);
      setRuler(range && target ? { rect: range.getBoundingClientRect(), columnRight: root.getBoundingClientRect().right, target } : null);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [container, isAuthenticated]);

  // Floating things stay at their words while the page scrolls under them.
  const floating = selected !== null || mode.step !== "tools" || open !== null;
  useEffect(() => {
    if (!floating) return;
    let frame = 0;
    const follow = () => {
      if (!frame) {
        frame = requestAnimationFrame(() => {
          frame = 0;
          setScrolled((n) => n + 1);
        });
      }
    };
    window.addEventListener("scroll", follow, { passive: true });
    window.addEventListener("resize", follow);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", follow);
      window.removeEventListener("resize", follow);
    };
  }, [floating]);

  // The confirmation note goes by itself.
  const noticeRange = mode.step === "notice" ? mode.range : null;
  useEffect(() => {
    if (!noticeRange) return;
    const timer = window.setTimeout(() => setMode({ step: "tools" }), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [noticeRange]);

  // Tint the reader's own underlines and post-its back into the text, and
  // the lines other readers underlined too (never attributed, just a quiet
  // dotted line — see popularForChapter).
  useEffect(() => {
    const box = container.current;
    if (!box || popular === undefined) return;
    const mineQuotes = quotes ?? [];
    const minePostits = postits ?? [];
    const paint = () => {
      const root = surface(box);
      if (!root) return;
      const map = textMap(root);
      const located = <T extends { quote: string; before: string }>(rows: T[]) =>
        rows.flatMap((row) => {
          const range = locate(map, row);
          return range ? [{ row, range }] : [];
        });
      const myQuotes = located(mineQuotes);
      const myPostits = located(minePostits);
      marks.current = {
        quotes: myQuotes.map(({ row, range }) => ({ id: row._id, range })),
        postits: myPostits.map(({ row, range }) => ({ id: row._id, range })),
      };
      const mine = new Set(mineQuotes.map((q) => `${q.quote}\u0000${q.before}`));
      tint(
        "booktions-quote-popular",
        located(popular.filter((p) => !mine.has(`${p.quote}\u0000${p.before}`))).map((p) => p.range),
        PRIORITY.popular,
      );
      for (const id of MARK_COLORS) {
        tint(quoteLayer(id), myQuotes.filter(({ row }) => (row.color ?? LEGACY_QUOTE_COLOR) === id).map((m) => m.range), PRIORITY.quote);
        tint(postitLayer(id), myPostits.filter(({ row }) => row.color === id).map((m) => m.range), PRIORITY.postit);
      }
    };
    paint();
    let frame = 0;
    const observer = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(paint);
    });
    observer.observe(box, { subtree: true, childList: true, characterData: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      highlights()?.delete("booktions-quote-popular");
      for (const id of MARK_COLORS) {
        highlights()?.delete(quoteLayer(id));
        highlights()?.delete(postitLayer(id));
      }
    };
  }, [container, quotes, postits, popular]);

  // Pointing at a post-it (its pin, or its words) lights the other.
  useEffect(() => {
    const range = activeId ? marks.current.postits.find((m) => m.id === activeId)?.range : undefined;
    tint("booktions-postit-active", range ? [range] : [], PRIORITY.active);
    return () => highlights()?.delete("booktions-postit-active");
  }, [activeId, postits]);

  // Clicking tinted words opens what is there; hovering a post-it's words
  // lights its pin.
  useEffect(() => {
    const box = container.current;
    if (!isAuthenticated || !box) return;
    const inText = (event: Event) => surface(box)?.contains(event.target as Node) === true;
    const hitAt = (x: number, y: number) => {
      const all = [
        ...marks.current.quotes.map((m) => ({ ...m, kind: "quote" as const })),
        ...marks.current.postits.map((m) => ({ ...m, kind: "postit" as const })),
      ];
      return markAtPoint(all, x, y);
    };
    const click = (event: MouseEvent) => {
      if (!inText(event) || !window.getSelection()?.isCollapsed) return;
      const hit = hitAt(event.clientX, event.clientY);
      if (hit) setOpen({ kind: hit.kind, id: hit.id, range: hit.range });
    };
    let frame = 0;
    const move = (event: MouseEvent) => {
      if (frame) return;
      if (!inText(event)) {
        if (!(event.target as Element).closest("[data-postit-pin]")) setActiveId(null);
        return;
      }
      frame = requestAnimationFrame(() => {
        frame = 0;
        const hit = hitAt(event.clientX, event.clientY);
        const root = surface(box);
        if (root) root.style.cursor = hit ? "pointer" : "";
        setActiveId(hit?.kind === "postit" ? hit.id : null);
      });
    };
    document.addEventListener("click", click);
    document.addEventListener("mousemove", move);
    return () => {
      cancelAnimationFrame(frame);
      const root = surface(box);
      if (root) root.style.cursor = "";
      document.removeEventListener("click", click);
      document.removeEventListener("mousemove", move);
    };
  }, [container, isAuthenticated]);

  useEffect(
    () => () => {
      window.clearTimeout(flashTimer.current);
      highlights()?.delete("booktions-flash");
    },
    [],
  );

  if (!isAuthenticated) return null;

  const findQuote = (anchor: Target["anchor"]) =>
    (quotes ?? []).find((q) => q.quote === anchor.quote.slice(0, MAX_ANCHOR_CHARS) && q.before === anchor.before.slice(0, MAX_ANCHOR_CHARS));

  async function attempt<T>(run: () => Promise<T>) {
    try {
      return await run();
    } catch (err) {
      showToast(toastErrorMessage(err));
      return undefined;
    }
  }

  // Confirm what was done at its words: a flash of tint, and a note with the
  // way back.
  function finish(range: Range, label: string, undo: () => Promise<unknown>, flash: boolean) {
    window.getSelection()?.removeAllRanges();
    setSelected(null);
    setMode({ step: "notice", range, label, undo });
    if (flash) {
      tint("booktions-flash", [range.cloneRange()], PRIORITY.flash);
      window.clearTimeout(flashTimer.current);
      flashTimer.current = window.setTimeout(() => highlights()?.delete("booktions-flash"), FLASH_MS);
    }
  }

  // Underline exactly these words — or, if they are already underlined, lift it.
  async function underline({ range, anchor }: Target) {
    const existing = findQuote(anchor);
    if (existing) {
      const removed = await attempt(() => removeQuote({ quoteId: existing._id }));
      if (removed === undefined) return;
      finish(
        range,
        t("Çizgi kaldırıldı."),
        () => addQuote({ chapterId, quote: existing.quote, before: existing.before, color: existing.color ?? LEGACY_QUOTE_COLOR }),
        false,
      );
      return;
    }
    const id = await attempt(() => addQuote({ chapterId, ...anchor, color }));
    if (id) finish(range, t("Altı çizildi."), () => removeQuote({ quoteId: id }), true);
  }

  async function savePostit({ range, anchor }: Target, note: { name: string; body: string }) {
    setBusy(true);
    const id = await attempt(() => addPostit({ chapterId, ...anchor, color, name: note.name, body: note.body.trim() || undefined }));
    setBusy(false);
    if (id) finish(range, t("Post-it bırakıldı."), () => removePostit({ postitId: id }), true);
  }

  async function sendTypo({ anchor }: Target, typo: { suggestion: string; comment?: string }) {
    setBusy(true);
    const id = await attempt(() => addTypo({ chapterId, quote: anchor.quote, before: anchor.before, ...typo }));
    setBusy(false);
    if (id) {
      window.getSelection()?.removeAllRanges();
      setMode({ step: "tools" });
      showToast(t("Önerin yazara gönderildi."), "success");
    }
  }

  async function removeOpen(mark: OpenMark) {
    setOpen(null);
    if (mark.kind === "quote") {
      const row = (quotes ?? []).find((q) => q._id === mark.id);
      if (!row || (await attempt(() => removeQuote({ quoteId: mark.id }))) === undefined) return;
      finish(mark.range, t("Çizgi kaldırıldı."), () => addQuote({ chapterId, quote: row.quote, before: row.before, color: mark.color }), false);
      return;
    }
    const row = (postits ?? []).find((p) => p._id === mark.id);
    if (!row || (await attempt(() => removePostit({ postitId: mark.id }))) === undefined) return;
    finish(
      mark.range,
      t("Postit kaldırıldı."),
      () => addPostit({ chapterId, quote: row.quote, before: row.before, color: row.color, name: row.name, body: row.body }),
      false,
    );
  }

  const openMark: OpenMark | null = (() => {
    if (!open) return null;
    if (open.kind === "quote") {
      const row = (quotes ?? []).find((q) => q._id === open.id);
      return row ? { kind: "quote", id: row._id, color: row.color ?? LEGACY_QUOTE_COLOR, text: row.quote, range: open.range } : null;
    }
    const row = (postits ?? []).find((p) => p._id === open.id);
    return row ? { kind: "postit", id: row._id, color: row.color, name: row.name, body: row.body, text: row.quote, range: open.range } : null;
  })();

  const gap = touch ? 40 : 10;
  const selectedFloat = selected && mode.step === "tools" ? anchorOfRange(selected.range) : null;
  const writingFloat = mode.step === "postit" || mode.step === "typo" ? anchorOfRange(mode.target.range) : null;
  const noticeFloat = mode.step === "notice" ? anchorOfRange(mode.range) : null;
  const openFloat = openMark ? anchorOfRange(openMark.range) : null;

    const shownRuler = selected === null && mode.step === "tools" ? ruler : null;
  const rulerUnderlined = shownRuler !== null && findQuote(shownRuler.target.anchor) !== undefined;
  const viewportWidth = typeof window === "undefined" ? 1280 : window.innerWidth;

  return (
    <>
      {shownRuler && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none fixed z-20 hidden rounded-sm bg-accent-soft/40 lg:block"
            style={{ top: shownRuler.rect.top, left: shownRuler.rect.left, width: shownRuler.rect.width, height: shownRuler.rect.height }}
          />
          <div
            className="fixed z-20 hidden -translate-y-1/2 flex-col gap-1.5 lg:flex"
            style={{ top: shownRuler.rect.top + shownRuler.rect.height / 2, left: Math.min(shownRuler.columnRight + RULER_GAP, viewportWidth - 48) }}
          >
            <button
              type="button"
              onClick={() =>
                void attempt(async () => {
                  await setBookmark({ chapterId, ...shownRuler.target.anchor, style: chosenStyle, color: bookmarkColor });
                  showToast(t("Ayraç buraya kondu."), "success");
                })
              }
              title={t("Buraya ayraç koy")}
              aria-label={t("Buraya ayraç koy")}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-muted shadow-sm transition-[border-color,color,transform] duration-150 hover:scale-110 hover:border-accent hover:text-accent active:scale-95"
            >
              <BookmarkIcon aria-hidden="true" className="h-4 w-4" style={{ color: bookmarkColor ? MARK_LOOK[bookmarkColor].color : BOOKMARK_LOOK[chosenStyle].color }} />
            </button>
            <button
              type="button"
              onClick={() => void underline(shownRuler.target)}
              title={rulerUnderlined ? t("Bu satırın çizgisini kaldır") : t("Bu satırın altını çiz")}
              aria-label={rulerUnderlined ? t("Bu satırın çizgisini kaldır") : t("Bu satırın altını çiz")}
              className={`flex h-8 w-8 items-center justify-center rounded-lg border shadow-sm transition-[border-color,color,transform] duration-150 hover:scale-110 active:scale-95 ${
                rulerUnderlined ? "border-accent bg-accent-soft text-accent" : "border-border bg-surface text-muted hover:border-accent hover:text-accent"
              }`}
            >
              <UnderlineIcon aria-hidden="true" className="h-4 w-4" style={{ color: MARK_LOOK[color].color }} />
            </button>
            <button
              type="button"
              onClick={() => setMode({ step: "postit", target: shownRuler.target })}
              title={t("Postit bırak")}
              aria-label={t("Postit bırak")}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-muted shadow-sm transition-[border-color,color,transform] duration-150 hover:scale-110 hover:border-accent hover:text-accent active:scale-95"
            >
              <StickyNote aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        </>
      )}

      {selected && selectedFloat && (
        <SelectionToolbar
          anchor={selectedFloat}
          touch={touch}
          color={color}
          onColor={setColor}
          underlined={findQuote(selected.anchor) !== undefined}
          tooLong={selected.anchor.quote.length > MAX_ANCHOR_CHARS}
          onUnderline={() => void underline(selected)}
          onPostit={() => {
            setSelected(null);
            setMode({ step: "postit", target: selected });
          }}
          onCard={() => {
            setCard(cutQuote(selected.range.toString().replace(/\s+/gu, " ").trim(), QUOTE_CARD_MAX));
            window.getSelection()?.removeAllRanges();
            setSelected(null);
          }}
          onTypo={
            canSuggest
              ? () => {
                  setSelected(null);
                  setMode({ step: "typo", target: selected });
                }
              : undefined
          }
        />
      )}

      {mode.step === "postit" && writingFloat && (
        <FloatingBox anchor={writingFloat} prefer={touch ? "below" : "above"} gap={gap}>
          <PostitComposer
            quote={mode.target.anchor.quote}
            color={color}
            onColor={setColor}
            busy={busy}
            onSave={(note) => void savePostit(mode.target, note)}
            onClose={() => setMode({ step: "tools" })}
          />
        </FloatingBox>
      )}

      {mode.step === "typo" && writingFloat && (
        <FloatingBox anchor={writingFloat} prefer={touch ? "below" : "above"} gap={gap}>
          <TypoPopover quote={mode.target.anchor.quote} busy={busy} onSend={(typo) => void sendTypo(mode.target, typo)} onClose={() => setMode({ step: "tools" })} />
        </FloatingBox>
      )}

      {mode.step === "notice" && noticeFloat && (
        <ActionNotice
          anchor={noticeFloat}
          touch={touch}
          label={mode.label}
          onUndo={() => {
            void attempt(mode.undo);
            setMode({ step: "tools" });
          }}
        />
      )}

      {openMark && openFloat && (
        <MarkPopover
          mark={openMark}
          anchor={openFloat}
          onRecolor={(next) => {
            if (openMark.kind === "quote") void attempt(() => recolorQuote({ quoteId: openMark.id, color: next }));
          }}
          onRemove={() => void removeOpen(openMark)}
          onClose={() => setOpen(null)}
        />
      )}

      {postits && postits.length > 0 && (
        <PostitPins
          container={container}
          postits={postits}
          activeId={activeId}
          openId={open?.kind === "postit" ? open.id : null}
          onActive={setActiveId}
          onOpen={(postit) => {
            const range = marks.current.postits.find((m) => m.id === postit._id)?.range;
            setOpen(range && open?.id !== postit._id ? { kind: "postit", id: postit._id, range } : null);
          }}
        />
      )}

      {card !== null && <QuoteCardDialog quote={card} title={title} source={source} chapterId={chapterId} shareable={shareable} onClose={() => setCard(null)} />}
    </>
  );
}
