"use client";

import { useSyncExternalStore } from "react";

export type EditorialFont = "literata" | "garamond" | "serif" | "mono";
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

export const EDITORIAL_FONTS: { id: EditorialFont; label: string; css: string }[] = [
  { id: "literata", label: "Literata", css: "var(--font-literata), Georgia, serif" },
  { id: "garamond", label: "Garamond", css: "var(--font-garamond), Garamond, Georgia, serif" },
  { id: "serif", label: "Klasik serif", css: "Georgia, 'Times New Roman', serif" },
  { id: "mono", label: "Daktilo", css: "ui-monospace, 'Courier New', monospace" },
];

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
    if (raw) value = { ...EDITORIAL_DEFAULTS, ...(JSON.parse(raw) as Partial<EditorialSettings>) };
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
  return EDITORIAL_FONTS.find((font) => font.id === id)?.css ?? EDITORIAL_FONTS[0].css;
}
