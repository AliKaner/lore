"use client";

import { useSyncExternalStore, type CSSProperties } from "react";
import { fontById, isFontId, type FontId } from "@/lib/fonts";

// How the writing sheet looks to its writer: typeface, size, spacing, width.
// Remembered on this device, like the writing modes. The page view and the
// editorial mode set their own type, so these apply to the plain sheet.

export type LookFont = FontId;
export type LookLeading = "tight" | "normal" | "airy";
export type LookWidth = "narrow" | "medium" | "wide";
export type LookParagraph = "spaced" | "indent";
export type LookAlign = "left" | "justify";

export type WritingLook = {
  font: LookFont;
  // In pixels.
  size: number;
  leading: LookLeading;
  width: LookWidth;
  paragraph: LookParagraph;
  align: LookAlign;
};

// Saved before the typefaces shared one catalog (lib/fonts.ts).
const LEGACY_FONTS: Record<string, LookFont> = { book: "literata", classic: "garamond" };

export const LOOK_LEADINGS: { id: LookLeading; label: string; value: number }[] = [
  { id: "tight", label: "Sık", value: 1.55 },
  { id: "normal", label: "Normal", value: 1.9 },
  { id: "airy", label: "Ferah", value: 2.3 },
];

export const LOOK_WIDTHS: { id: LookWidth; label: string; rem: number }[] = [
  { id: "narrow", label: "Dar", rem: 34 },
  { id: "medium", label: "Orta", rem: 42 },
  { id: "wide", label: "Geniş", rem: 54 },
];

export const LOOK_SIZE = { min: 15, max: 30, step: 1 };

export const LOOK_DEFAULTS: WritingLook = {
  font: "literata",
  size: 19,
  leading: "normal",
  width: "medium",
  paragraph: "spaced",
  align: "left",
};

const KEY = "booktion:yazma-gorunum";
const listeners = new Set<() => void>();
let cached: { raw: string | null; value: WritingLook } | null = null;

function clean(input: Partial<WritingLook>): WritingLook {
  const pick = <T extends string>(value: unknown, options: readonly T[], fallback: T) =>
    options.includes(value as T) ? (value as T) : fallback;
  const size = typeof input.size === "number" && Number.isFinite(input.size) ? input.size : LOOK_DEFAULTS.size;
  const font = LEGACY_FONTS[input.font as string] ?? input.font;
  return {
    font: isFontId(font) ? font : LOOK_DEFAULTS.font,
    size: Math.min(LOOK_SIZE.max, Math.max(LOOK_SIZE.min, Math.round(size))),
    leading: pick(input.leading, LOOK_LEADINGS.map((l) => l.id), LOOK_DEFAULTS.leading),
    width: pick(input.width, LOOK_WIDTHS.map((w) => w.id), LOOK_DEFAULTS.width),
    paragraph: pick(input.paragraph, ["spaced", "indent"] as const, LOOK_DEFAULTS.paragraph),
    align: pick(input.align, ["left", "justify"] as const, LOOK_DEFAULTS.align),
  };
}

function stored(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function read(): WritingLook {
  const raw = stored();
  if (cached && cached.raw === raw) return cached.value;
  let value = LOOK_DEFAULTS;
  try {
    if (raw) value = clean(JSON.parse(raw) as Partial<WritingLook>);
  } catch {}
  cached = { raw, value };
  return value;
}

export function useWritingLook() {
  const look = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read,
    () => LOOK_DEFAULTS,
  );
  function write(next: WritingLook) {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {}
    // Cached against what storage really holds now: when saving failed (blocked
    // or full) the choice still stands until the storage changes.
    cached = { raw: stored(), value: next };
    for (const listener of listeners) listener();
  }
  const change = (patch: Partial<WritingLook>) => write(clean({ ...read(), ...patch }));
  const reset = () => write(LOOK_DEFAULTS);
  return [look, change, reset] as const;
}

export function isDefaultLook(look: WritingLook) {
  return (Object.keys(LOOK_DEFAULTS) as (keyof WritingLook)[]).every((key) => look[key] === LOOK_DEFAULTS[key]);
}

// The look as CSS variables for the writing screen's root (see .write-look in
// globals.css).
export function lookStyle(look: WritingLook): CSSProperties {
  const font = fontById(look.font);
  const style: Record<string, string> = {
    "--look-size": `${(look.size * font.scale) / 16}rem`,
    "--look-leading": String(LOOK_LEADINGS.find((l) => l.id === look.leading)?.value ?? 1.9),
    "--look-width": `${LOOK_WIDTHS.find((w) => w.id === look.width)?.rem ?? 42}rem`,
    "--look-align": look.align === "justify" ? "justify" : "left",
  };
  // The default face is the page's own, so none is forced.
  if (font.id !== LOOK_DEFAULTS.font) style["--look-font"] = font.css;
  return style as CSSProperties;
}
