"use client";

import { useSyncExternalStore } from "react";
import { Bookmark, Feather, Flag, Heart, Star, type LucideIcon } from "lucide-react";
import { MARK_COLORS, type MarkColor } from "@/convex/markColors";
import { BOOKMARK_STYLES, DEFAULT_BOOKMARK_STYLE, type BookmarkStyle } from "@/convex/bookmarkStyles";

// How each bookmark looks: an icon and a colour. The reader's last choice is
// kept on this device and used for the next one they drop.

export const BOOKMARK_LOOK: Record<BookmarkStyle, { Icon: LucideIcon; color: string; label: string }> = {
  ribbon: { Icon: Bookmark, color: "#d6453d", label: "Kırmızı kurdele" },
  flag: { Icon: Flag, color: "#3f6fd9", label: "Mavi bayrak" },
  star: { Icon: Star, color: "#e0a82e", label: "Altın yıldız" },
  heart: { Icon: Heart, color: "#d6558f", label: "Pembe kalp" },
  feather: { Icon: Feather, color: "#3f9a6a", label: "Yeşil tüy" },
};

const KEY = "booktion:ayrac-stili";
const listeners = new Set<() => void>();
// The choice when it could not be saved (blocked or full storage).
let unsaved: BookmarkStyle | null = null;

function read(): BookmarkStyle {
  if (unsaved) return unsaved;
  try {
    const value = window.localStorage.getItem(KEY);
    return BOOKMARK_STYLES.find((style) => style === value) ?? DEFAULT_BOOKMARK_STYLE;
  } catch {
    return DEFAULT_BOOKMARK_STYLE;
  }
}

export function useBookmarkStyle(): [BookmarkStyle, (style: BookmarkStyle) => void] {
  const style = useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    read,
    () => DEFAULT_BOOKMARK_STYLE,
  );
  return [
    style,
    (next) => {
      try {
        window.localStorage.setItem(KEY, next);
        unsaved = null;
      } catch {
        // Blocked storage: the choice lasts until the page is closed.
        unsaved = next;
      }
      listeners.forEach((listener) => listener());
    },
  ];
}

// A Plus member's own bookmark colour, null for the look's own.
const COLOR_KEY = "booktion:ayrac-rengi";
let unsavedColor: MarkColor | null | undefined;

function readColor(): MarkColor | null {
  if (unsavedColor !== undefined) return unsavedColor;
  try {
    const value = window.localStorage.getItem(COLOR_KEY);
    return MARK_COLORS.find((color) => color === value) ?? null;
  } catch {
    return null;
  }
}

export function useBookmarkColor(): [MarkColor | null, (color: MarkColor | null) => void] {
  const color = useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    readColor,
    () => null,
  );
  return [
    color,
    (next) => {
      try {
        if (next) window.localStorage.setItem(COLOR_KEY, next);
        else window.localStorage.removeItem(COLOR_KEY);
        unsavedColor = undefined;
      } catch {
        unsavedColor = next;
      }
      listeners.forEach((listener) => listener());
    },
  ];
}
