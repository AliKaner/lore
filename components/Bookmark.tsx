"use client";

import { useEffect, useState, type MouseEvent as ReactMouseEvent, type RefObject } from "react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import { anchorAtPoint, locate, surface, textMap } from "@/lib/textAnchor";

// A reader's own bookmark: not a note for anyone else to see, just a marker
// they drop wherever they like in the text and can come back to. The
// button arms placement; the next click inside the chapter drops it there,
// replacing any earlier spot — there is only ever one per chapter.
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
  const removeBookmark = useMutation(api.bookmarks.remove);
  const showToast = useToast();
  const { t } = useI18n();
  const [armed, setArmed] = useState(false);
  const [rect, setRect] = useState<{ top: number; left: number } | null>(null);
  const [flash, setFlash] = useState(false);

  // Where the bookmark sits on screen, kept in sync as the page re-renders.
  useEffect(() => {
    const root = surface(container.current);
    let frame = 0;
    if (!root || !bookmark) {
      frame = requestAnimationFrame(() => setRect(null));
      return () => cancelAnimationFrame(frame);
    }
    const place = () => {
      frame = 0;
      const range = locate(textMap(root), bookmark);
      if (!range) {
        setRect(null);
        return;
      }
      const r = range.getBoundingClientRect();
      setRect({ top: r.top + window.scrollY, left: r.left + window.scrollX });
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
      void setBookmark({ chapterId, ...anchor }).catch((err) => showToast(toastErrorMessage(err)));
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
  }, [armed, container, chapterId, setBookmark, showToast, t]);

  function jumpToBookmark() {
    if (!rect) return;
    window.scrollTo({ top: Math.max(0, rect.top - 140), behavior: "smooth" });
    setFlash(true);
    window.setTimeout(() => setFlash(false), 1200);
  }

  async function handleRemove(event: ReactMouseEvent) {
    event.stopPropagation();
    try {
      await removeBookmark({ chapterId });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  if (!isAuthenticated) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => (armed ? setArmed(false) : bookmark && rect ? jumpToBookmark() : setArmed(true))}
        title={armed ? t("Vazgeçmek için Esc") : undefined}
        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm transition-colors ${
          armed ? "bg-accent text-accent-contrast" : "border border-border text-muted hover:text-foreground"
        }`}
      >
        🔖 {armed ? t("Metinde bir yere tıkla…") : bookmark ? t("Ayracına git") : t("Ayraç koy")}
      </button>
      {rect && !armed && (
        <div
          className="group"
          style={{ position: "fixed", top: rect.top - 22, left: Math.max(4, rect.left - 8), zIndex: 20 }}
        >
          <button
            type="button"
            onClick={jumpToBookmark}
            title={t("Ayracına git")}
            className={`flex h-7 w-7 items-center justify-center rounded-full text-sm shadow-md transition-transform group-hover:opacity-0 ${
              flash ? "scale-125 bg-caramel" : "bg-ink"
            }`}
          >
            <span className="text-on-ink">🔖</span>
          </button>
          <button
            type="button"
            onClick={handleRemove}
            title={t("Ayracı kaldır")}
            aria-label={t("Ayracı kaldır")}
            className="absolute inset-0 hidden h-7 w-7 items-center justify-center rounded-full bg-ink text-on-ink shadow-md group-hover:flex"
          >
            <X aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </>
  );
}
