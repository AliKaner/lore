"use client";

import { useSyncExternalStore, type CSSProperties } from "react";

// How the writing sheet looks to its writer: typeface, size, spacing, width.
// Remembered on this device, like the writing modes. The page view and the
// editorial mode set their own type, so these apply to the plain sheet.

export type LookFont = "book" | "classic" | "sans" | "mono";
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

export const LOOK_FONTS: { id: LookFont; label: string; family: string | null; scale: number }[] = [
  { id: "book", label: "Kitap (Literata)", family: null, scale: 1 },
  { id: "classic", label: "Klasik (Garamond)", family: "var(--font-garamond), Garamond, Georgia, serif", scale: 1.12 },
  { id: "sans", label: "Sade (sans)", family: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif", scale: 0.95 },
  { id: "mono", label: "Daktilo (mono)", family: "ui-monospace, 'Courier New', monospace", scale: 0.9 },
];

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
  font: "book",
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
  return {
    font: pick(input.font, LOOK_FONTS.map((f) => f.id), LOOK_DEFAULTS.font),
    size: Math.min(LOOK_SIZE.max, Math.max(LOOK_SIZE.min, Math.round(size))),
    leading: pick(input.leading, LOOK_LEADINGS.map((l) => l.id), LOOK_DEFAULTS.leading),
    width: pick(input.width, LOOK_WIDTHS.map((w) => w.id), LOOK_DEFAULTS.width),
    paragraph: pick(input.paragraph, ["spaced", "indent"] as const, LOOK_DEFAULTS.paragraph),
    align: pick(input.align, ["left", "justify"] as const, LOOK_DEFAULTS.align),
  };
}

function read(): WritingLook {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {}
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
    const raw = JSON.stringify(next);
    try {
      window.localStorage.setItem(KEY, raw);
    } catch {}
    cached = { raw, value: next };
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
  const font = LOOK_FONTS.find((f) => f.id === look.font) ?? LOOK_FONTS[0];
  const style: Record<string, string> = {
    "--look-size": `${(look.size * font.scale) / 16}rem`,
    "--look-leading": String(LOOK_LEADINGS.find((l) => l.id === look.leading)?.value ?? 1.9),
    "--look-width": `${LOOK_WIDTHS.find((w) => w.id === look.width)?.rem ?? 42}rem`,
    "--look-align": look.align === "justify" ? "justify" : "left",
  };
  if (font.family) style["--look-font"] = font.family;
  return style as CSSProperties;
}
