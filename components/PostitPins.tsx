"use client";

import { useEffect, useState, type RefObject } from "react";
import { StickyNote } from "lucide-react";
import type { Doc } from "@/convex/_generated/dataModel";
import { MARK_LOOK } from "@/lib/markColors";
import { locate, surface, textMap } from "@/lib/textAnchor";

// A reader's post-its, pinned in the margin beside the words they sit on: a
// solid tab in the post-it's colour, so a note is seen without hunting for
// the tinted words. Pointing at a pin lights its words, and the other way
// round (`activeId`); pressing it opens the note.

type Pin = { id: string; top: number };

const PIN = 28; // a pin's height plus the air between two

export default function PostitPins({
  container,
  postits,
  activeId,
  openId,
  onActive,
  onOpen,
}: {
  container: RefObject<HTMLElement | null>;
  postits: Doc<"postits">[];
  activeId: string | null;
  openId: string | null;
  onActive: (id: string | null) => void;
  onOpen: (postit: Doc<"postits">) => void;
}) {
  const [pins, setPins] = useState<Pin[]>([]);

  useEffect(() => {
    const box = container.current;
    if (!box || postits.length === 0) {
      const frame = requestAnimationFrame(() => setPins([]));
      return () => cancelAnimationFrame(frame);
    }
    let frame = 0;
    const measure = () => {
      frame = 0;
      const root = surface(box);
      if (!root) return;
      const base = box.getBoundingClientRect().top;
      const map = textMap(root);
      const found: Pin[] = [];
      for (const postit of postits) {
        const range = locate(map, postit);
        const line = range?.getClientRects()[0];
        if (line) found.push({ id: postit._id, top: line.top - base });
      }
      // Pins never sit on one another: each starts below the last.
      let bottom = -Infinity;
      const placed = found
        .sort((a, b) => a.top - b.top)
        .map((pin) => {
          const top = Math.max(pin.top, bottom);
          bottom = top + PIN;
          return { ...pin, top };
        });
      setPins((prev) => (prev.length === placed.length && prev.every((p, i) => p.id === placed[i].id && Math.abs(p.top - placed[i].top) < 1) ? prev : placed));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    schedule();
    const resize = new ResizeObserver(schedule);
    resize.observe(box);
    const mutations = new MutationObserver(schedule);
    mutations.observe(box, { subtree: true, childList: true, characterData: true });
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutations.disconnect();
    };
  }, [container, postits]);

  const byId = new Map(postits.map((p) => [p._id as string, p]));

  return (
    <div className="pointer-events-none absolute inset-y-0 left-full">
      {pins.map((pin) => {
        const postit = byId.get(pin.id);
        if (!postit) return null;
        const lit = activeId === pin.id || openId === pin.id;
        return (
          <button
            key={pin.id}
            type="button"
            data-postit-pin
            aria-label={postit.name}
            aria-expanded={openId === pin.id}
            title={postit.name}
            onMouseEnter={() => onActive(pin.id)}
            onMouseLeave={() => onActive(null)}
            onFocus={() => onActive(pin.id)}
            onBlur={() => onActive(null)}
            onClick={() => onOpen(postit)}
            style={{ top: pin.top, backgroundColor: MARK_LOOK[postit.color].color }}
            className={`pointer-events-auto absolute flex h-6 origin-left items-center justify-center rounded-r-md text-ink shadow-[0_3px_8px_-2px_rgba(15,25,57,0.55)] transition-[width,transform] duration-150 sm:ml-0.5 ${
              lit ? "w-6 scale-110 ring-2 ring-foreground/60" : "w-4 hover:w-6 sm:w-6"
            }`}
          >
            <StickyNote aria-hidden="true" className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
          </button>
        );
      })}
    </div>
  );
}
