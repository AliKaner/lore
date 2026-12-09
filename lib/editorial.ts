"use client";

import { useSyncExternalStore } from "react";
import { fontById, isFontId, type FontId } from "@/lib/fonts";

export type EditorialFont = FontId;
export type ChapterBreak = "page" | "flow";

export type EditorialSettings = {
  bodyFont: EditorialFont;
  titleFont: EditorialFont;
  fontSize: number;
  lineHeight: number;
  titleSize: number;
  chapterBreak: ChapterBreak;
  openingOrnament: boolean;
  closingOrnament: boolean;
};

export const EDITORIAL_DEFAULTS: EditorialSettings = {
  bodyFont: "literata",
  titleFont: "garamond",
  fontSize: 11,
  lineHeight: 1.75,
  titleSize: 2.25,
  chapterBreak: "page",
  openingOrnament: true,
  closingOrnament: true,
};

const KEY = "booktion:editoryal";
const listeners = new Set<() => void>();
let cached: { raw: string | null; value: EditorialSettings } | null = null;

function read(): EditorialSettings {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {}
  if (cached?.raw === raw) return cached.value;
  let value = EDITORIAL_DEFAULTS;
  try {
    if (raw) {
      const saved = JSON.parse(raw) as Partial<EditorialSettings>;
      value = {
        ...EDITORIAL_DEFAULTS,
        ...saved,
        // A face that is no longer offered gives way to the default.
        bodyFont: isFontId(saved.bodyFont) ? saved.bodyFont : EDITORIAL_DEFAULTS.bodyFont,
        titleFont: isFontId(saved.titleFont) ? saved.titleFont : EDITORIAL_DEFAULTS.titleFont,
      };
    }
  } catch {}
  cached = { raw, value };
  return value;
}

export function useEditorialSettings() {
  const settings = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read,
    () => EDITORIAL_DEFAULTS,
  );
  function change(patch: Partial<EditorialSettings>) {
    const next = { ...read(), ...patch };
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {}
    cached = { raw: JSON.stringify(next), value: next };
    for (const listener of listeners) listener();
  }
  return [settings, change] as const;
}

export function editorialFont(id: EditorialFont) {
  return fontById(id).css;
}
