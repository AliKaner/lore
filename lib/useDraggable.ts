import { useEffect, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";

// A fixed box the writer can drag anywhere on screen. Its place is kept as the
// distance from the viewport's right and bottom edges (the default corner), so
// a window that grows or shrinks leaves it where it belongs, and the box is
// only *shown* clamped: shrink the window and grow it back, and it returns to
// where it was left.

export interface Inset {
  right: number;
  bottom: number;
}

export interface Box {
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
}

export const DEFAULT_INSET: Inset = { right: 16, bottom: 16 };
export const EDGE_MARGIN = 8;
const KEY_STEP = 16;
const KEY_STEP_SHIFT = 64;
// A press that travels less than this is a click, not a drag.
const DRAG_THRESHOLD = 4;

// Keeps the whole box inside the viewport, `margin` away from every edge. A
// viewport too small for the box pins it to the margin.
export function clampInset(inset: Inset, box: Box, margin = EDGE_MARGIN): Inset {
  const clamp = (value: number, max: number) => Math.min(Math.max(value, margin), Math.max(margin, max));
  return {
    right: clamp(inset.right, box.viewportWidth - box.width - margin),
    bottom: clamp(inset.bottom, box.viewportHeight - box.height - margin),
  };
}

// What was saved: two finite numbers, or nothing usable.
export function parseInset(raw: string | null): Inset | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return null;
    const { right, bottom } = value as Record<string, unknown>;
    if (typeof right !== "number" || typeof bottom !== "number") return null;
    if (!Number.isFinite(right) || !Number.isFinite(bottom)) return null;
    return { right, bottom };
  } catch {
    return null;
  }
}

// An arrow key moves the box that way (the inset grows when it goes toward
// the edge it is measured from); any other key is not a move.
export function stepInset(inset: Inset, key: string, large: boolean): Inset | null {
  const step = large ? KEY_STEP_SHIFT : KEY_STEP;
  switch (key) {
    case "ArrowLeft":
      return { ...inset, right: inset.right + step };
    case "ArrowRight":
      return { ...inset, right: inset.right - step };
    case "ArrowUp":
      return { ...inset, bottom: inset.bottom + step };
    case "ArrowDown":
      return { ...inset, bottom: inset.bottom - step };
    default:
      return null;
  }
}

function readInset(storageKey: string): Inset | null {
  try {
    return parseInset(window.localStorage.getItem(storageKey));
  } catch {
    return null;
  }
}

// A press on the handle: where it began, and whether it has become a drag.
interface Press {
  pointerId: number;
  x: number;
  y: number;
  start: Inset;
  moved: boolean;
}

export function useDraggable(storageKey: string) {
  const [inset, setInset] = useState<Inset | null>(() => readInset(storageKey));
  const [box, setBox] = useState<Box | null>(null);
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [press, setPress] = useState<Press | null>(null);
  const [dragged, setDragged] = useState(false);

  // Follows the box's own size and the viewport's, so the clamp is always
  // against what is on screen.
  useEffect(() => {
    if (!el) return;
    const measure = () => {
      const root = document.documentElement;
      const next = { width: el.offsetWidth, height: el.offsetHeight, viewportWidth: root.clientWidth, viewportHeight: root.clientHeight };
      setBox((prev) => (prev && Object.keys(next).every((k) => prev[k as keyof Box] === next[k as keyof Box]) ? prev : next));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [el]);

  const place = inset ?? DEFAULT_INSET;
  const shown = box ? clampInset(place, box) : place;

  const commit = (next: Inset) => {
    setInset(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {}
  };

  const reset = () => {
    setInset(null);
    try {
      window.localStorage.removeItem(storageKey);
    } catch {}
  };

  // Where the box goes when the pointer is at `e`, on screen.
  const follow = (e: PointerEvent<HTMLElement>, from: Press) => {
    const next = { right: from.start.right - (e.clientX - from.x), bottom: from.start.bottom - (e.clientY - from.y) };
    return box ? clampInset(next, box) : next;
  };

  // The release is judged by its own coordinates: the last move may not have
  // been rendered yet.
  const end = (e: PointerEvent<HTMLElement>) => {
    if (press?.pointerId !== e.pointerId) return;
    setPress(null);
    if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_THRESHOLD) return;
    setDragged(true);
    commit(follow(e, press));
  };

  const pointerProps = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || !e.isPrimary) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragged(false);
      setPress({ pointerId: e.pointerId, x: e.clientX, y: e.clientY, start: shown, moved: false });
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      if (press?.pointerId !== e.pointerId) return;
      if (!press.moved) {
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_THRESHOLD) return;
        setPress({ ...press, moved: true });
        setDragged(true);
      }
      setInset(follow(e, press));
    },
    onPointerUp: end,
    onPointerCancel: end,
    onDoubleClick: reset,
  };

  const keyProps = {
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      if (e.key === "Home" || e.key === "Escape") {
        e.preventDefault();
        reset();
        return;
      }
      const next = stepInset(shown, e.key, e.shiftKey);
      if (!next) return;
      e.preventDefault();
      commit(box ? clampInset(next, box) : next);
    },
  };

  return {
    // Attach to the fixed box; its place comes from `style`.
    anchor: setEl,
    style: { right: shown.right, bottom: shown.bottom },
    dragging: press?.moved ?? false,
    moved: inset !== null,
    reset,
    pointerProps,
    keyProps,
    // True once, right after a drag ends: a drag's release also fires a click,
    // which must not count as one.
    consumeDragClick: () => {
      setDragged(false);
      return dragged;
    },
  };
}
