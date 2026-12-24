"use client";

import { useSyncExternalStore } from "react";
import { MARK_COLORS, type MarkColor } from "@/convex/markColors";

// How each colour of an underline or a post-it looks. `color` is the solid
// colour (dots, pins, the edge of a note); `paper` is a note's own paper,
// tinted from the page so it reads in light and dark alike. The same colours
// tint the words themselves (the ::highlight rules in globals.css).

export const MARK_LOOK: Record<MarkColor, { label: string; color: string; paper: string }> = {
  caramel: { label: "Karamel", color: "var(--caramel)", paper: "border-caramel/50 bg-[color-mix(in_srgb,var(--caramel)_22%,var(--surface))]" },
  sapphire: { label: "Safir", color: "var(--sapphire)", paper: "border-sapphire/40 bg-[color-mix(in_srgb,var(--sapphire)_16%,var(--surface))]" },
  rose: { label: "Gül", color: "#d9667f", paper: "border-[#d9667f]/45 bg-[color-mix(in_srgb,#d9667f_20%,var(--surface))]" },
  sage: { label: "Adaçayı", color: "#6f9c7d", paper: "border-[#6f9c7d]/50 bg-[color-mix(in_srgb,#6f9c7d_22%,var(--surface))]" },
  coral: { label: "Mercan", color: "#e8734a", paper: "border-[#e8734a]/45 bg-[color-mix(in_srgb,#e8734a_20%,var(--surface))]" },
  teal: { label: "Turkuaz", color: "#2a9d9f", paper: "border-[#2a9d9f]/45 bg-[color-mix(in_srgb,#2a9d9f_20%,var(--surface))]" },
  violet: { label: "Menekşe", color: "#8b6fd1", paper: "border-[#8b6fd1]/45 bg-[color-mix(in_srgb,#8b6fd1_20%,var(--surface))]" },
  crimson: { label: "Nar", color: "#c0392f", paper: "border-[#c0392f]/45 bg-[color-mix(in_srgb,#c0392f_20%,var(--surface))]" },
};

// The colour the next underline or post-it gets: the reader's last choice,
// kept on this device.
const KEY = "booktion:isaret-rengi";
const DEFAULT_COLOR: MarkColor = "caramel";
const listeners = new Set<() => void>();
// The choice when it could not be saved (blocked or full storage).
let unsaved: MarkColor | null = null;

function read(): MarkColor {
  if (unsaved) return unsaved;
  try {
    const value = window.localStorage.getItem(KEY);
    return MARK_COLORS.find((color) => color === value) ?? DEFAULT_COLOR;
  } catch {
    return DEFAULT_COLOR;
  }
}

export function useMarkColor(): [MarkColor, (color: MarkColor) => void] {
  const color = useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    read,
    () => DEFAULT_COLOR,
  );
  return [
    color,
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
