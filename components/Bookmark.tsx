"use client";

import { useEffect, useState, type MouseEvent as ReactMouseEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { Bookmark as BookmarkIcon, X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { BOOKMARK_STYLES, DEFAULT_BOOKMARK_STYLE, type BookmarkStyle } from "@/convex/bookmarkStyles";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import MarkColorDots from "@/components/MarkColorDots";
import { BOOKMARK_LOOK, useBookmarkColor, useBookmarkStyle } from "@/lib/bookmarkStyle";
import { MARK_LOOK } from "@/lib/markColors";
import type { MarkColor } from "@/convex/markColors";
import { useI18n } from "@/lib/i18n";
import { pillActive, pillInactive } from "@/lib/ui";
import { anchorAtPoint, locate, surface, textMap } from "@/lib/textAnchor";

// A reader's own bookmark: not a note for anyone else to see, just a marker
// they drop wherever they like in the text and can come back to. The
// button arms placement; the next click inside the chapter drops it there,
// replacing any earlier spot — there is only ever one per chapter. It sits
// in the margin as a large coloured mark, with the line it marks tinted, and
// the reader picks which of a few looks it has.

type Spot = { top: number; height: number; textLeft: number; textWidth: number; pointLeft: number };

export default function ChapterBookmark({
  container,
  chapterId,
}: {
  container: RefObject<HTMLElement | null>;
  chapterId: Id<"chapters">;
}) {
  const { isAuthenticated } = useConvexAuth();
  const bookmark = useQuery(api.bookmarks.mine, isAuthenticated ? { chapterId } : "skip");
  const setBookmark = useMutation(api.bookmarks.set);
  const restyle = useMutation(api.bookmarks.restyle);
  const removeBookmark = useMutation(api.bookmarks.remove);
  const showToast = useToast();
  const { t } = useI18n();
  const [chosen, chooseStyle] = useBookmarkStyle();
  const [picked, chooseColor] = useBookmarkColor();
  const isPlus = useQuery(api.plus.mine, {})?.isPlus === true;
  const [armed, setArmed] = useState(false);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [flash, setFlash] = useState(false);

  const style: BookmarkStyle = bookmark ? (bookmark.style ?? DEFAULT_BOOKMARK_STYLE) : chosen;
  const look = BOOKMARK_LOOK[style];
  const own = bookmark ? (bookmark.color ?? null) : isPlus ? picked : null;
  const tone = own ? MARK_LOOK[own].color : look.color;

  // Where the bookmark sits on the page, kept in sync as it re-renders.
  useEffect(() => {
    const root = surface(container.current);
    let frame = 0;
    if (!root || !bookmark) {
      frame = requestAnimationFrame(() => setSpot(null));
      return () => cancelAnimationFrame(frame);
    }
    const place = () => {
      frame = 0;
      const range = locate(textMap(root), bookmark);
      if (!range) {
        setSpot(null);
        return;
      }
      const line = range.getClientRects()[0] ?? range.getBoundingClientRect();
      const box = root.getBoundingClientRect();
      setSpot({
        top: line.top + window.scrollY,
        height: line.height,
        textLeft: box.left + window.scrollX,
        textWidth: box.width,
        pointLeft: line.left + window.scrollX,
      });
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };
    schedule();
    const observer = new MutationObserver(schedule);
    observer.observe(root, { subtree: true, childList: true, characterData: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", schedule);
    };
  }, [container, bookmark]);

  // Armed: the next click inside the chapter drops the bookmark there.
  useEffect(() => {
    if (!armed) return;
    const onClick = (event: MouseEvent) => {
      const root = surface(container.current);
      if (!root || !root.contains(event.target as Node)) return;
      event.preventDefault();
      const point = document.caretRangeFromPoint?.(event.clientX, event.clientY);
      const anchor = point && root.contains(point.startContainer) ? anchorAtPoint(root, point) : null;
      setArmed(false);
      if (!anchor) {
        showToast(t("Oraya bir ayraç koyamadım, başka bir yer dene."));
        return;
      }
      void setBookmark({ chapterId, ...anchor, style: chosen, color: isPlus ? (picked ?? undefined) : undefined }).catch((err) => showToast(toastErrorMessage(err)));
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setArmed(false);
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [armed, container, chapterId, chosen, picked, isPlus, setBookmark, showToast, t]);

  function jumpToBookmark() {
    if (!spot) return;
    window.scrollTo({ top: Math.max(0, spot.top - 160), behavior: "smooth" });
    setFlash(true);
    window.setTimeout(() => setFlash(false), 1400);
  }

  async function handleRemove(event: ReactMouseEvent) {
    event.stopPropagation();
    try {
      await removeBookmark({ chapterId });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  async function pick(next: BookmarkStyle) {
    chooseStyle(next);
    if (!bookmark) return;
    try {
      await restyle({ chapterId, style: next, color: own ?? undefined });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  async function paint(next: MarkColor | null) {
    chooseColor(next);
    if (!bookmark) return;
    try {
      await restyle({ chapterId, style, color: next ?? undefined });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  if (!isAuthenticated) return null;

  const MainIcon = look.Icon;
  const marker =
    spot && !armed
      ? createPortal(
          <div aria-hidden={false} className="pointer-events-none absolute z-20" style={{ top: spot.top, left: 0, width: 0 }}>
            {/* The exact spot that was clicked: a thin pin with a head. */}
            <span
              className="absolute"
              style={{ left: spot.pointLeft - 1, top: -4, width: 2, height: spot.height + 8, background: tone, borderRadius: 1 }}
            >
              <span className="absolute -left-[3px] -top-1.5 h-2 w-2 rounded-full" style={{ background: tone }} />
            </span>
            {/* The marked line, tinted so it can be found at a glance. */}
            <span
              className={`absolute rounded-sm transition-opacity duration-500 ${flash ? "opacity-100" : "opacity-70"}`}
              style={{
                left: spot.textLeft - 6,
                width: spot.textWidth + 12,
                height: spot.height + 4,
                top: -2,
                background: `color-mix(in srgb, ${tone} ${flash ? 34 : 22}%, transparent)`,
                borderLeft: `3px solid ${tone}`,
              }}
            />
            <div className="group pointer-events-auto absolute" style={{ left: Math.max(4, spot.textLeft - 44), top: -10 }}>
              <button
                type="button"
                onClick={jumpToBookmark}
                title={t("Ayracına git")}
                aria-label={t("Ayracına git")}
                className={`flex h-9 w-9 items-center justify-center transition-transform group-hover:opacity-0 ${flash ? "scale-125" : ""}`}
                style={{ color: tone, filter: "drop-shadow(0 1px 1px rgba(0,0,0,0.35))" }}
              >
                <MainIcon aria-hidden="true" className="h-8 w-8" fill="currentColor" strokeWidth={1.5} />
              </button>
              <button
                type="button"
                onClick={handleRemove}
                title={t("Ayracı kaldır")}
                aria-label={t("Ayracı kaldır")}
                className="absolute inset-0 hidden h-9 w-9 items-center justify-center rounded-full bg-ink text-on-ink shadow-md group-hover:flex"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <span className="inline-flex items-center gap-2.5">
      <button
        type="button"
        onClick={() => (armed ? setArmed(false) : bookmark && spot ? jumpToBookmark() : setArmed(true))}
        title={armed ? t("Vazgeçmek için Esc") : undefined}
        className={armed ? pillActive : pillInactive}
      >
        <BookmarkIcon aria-hidden="true" className="h-3.5 w-3.5" style={{ color: armed ? undefined : tone }} fill={armed ? "none" : "currentColor"} />
        {armed ? t("Metinde bir yere tıkla…") : bookmark ? t("Ayracına git") : t("Ayraç koy")}
      </button>
      {/* The kinds of bookmark show while placing one, not as a row of
          unexplained coloured icons above every chapter. */}
      {armed && (
        <span role="radiogroup" aria-label={t("Ayraç türü")} className="inline-flex items-center gap-0.5">
        {BOOKMARK_STYLES.map((option) => {
          const Option = BOOKMARK_LOOK[option];
          const active = option === style;
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={active}
              title={t(Option.label)}
              aria-label={t(Option.label)}
              onClick={() => void pick(option)}
              className={`flex h-7 w-7 items-center justify-center rounded-full transition-[background-color,transform] active:scale-90 ${active ? "bg-accent-soft/70 ring-1 ring-border-hover" : "hover:bg-accent-soft/50"}`}
            >
              <Option.Icon aria-hidden="true" className="h-4 w-4" style={{ color: Option.color }} fill={active ? "currentColor" : "none"} />
            </button>
          );
        })}
        </span>
      )}
      {armed && <MarkColorDots value={own} onChange={(next) => void paint(next)} own={look.color} label={t("Ayracın rengi")} />}
      {marker}
    </span>
  );
}
