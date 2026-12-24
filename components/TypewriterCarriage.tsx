"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import type { CarriageStyle } from "@/lib/writingModes";
import { THEMES } from "@/lib/themes";

// The colours of a finish: the roller, the nickel parts and the ribbon.
type Look = { label: string; roller: string; metal: string; ribbon: string; swatch: string };

const look = (label: string, roller: string, metal: string, ribbon: string): Look => ({
  label,
  roller,
  metal,
  ribbon,
  swatch: `linear-gradient(90deg, ${roller} 0 45%, ${metal} 45% 80%, ${ribbon} 80%)`,
});
const dark = (color: string) => `color-mix(in srgb, ${color} 40%, #0a0b0e)`;

export const CARRIAGES = Object.fromEntries([
  ["auto", look("Temaya uygun", dark("var(--accent)"), "var(--caramel)", "var(--accent)")],
  ["walnut", look("Ceviz", "#4f2d18", "#c9a25a", "#b3362c")],
  ["steel", look("Çelik", "#23262e", "#b3ac9d", "#b3362c")],
  ["porcelain", look("Porselen", "#6b7280", "#e8e4da", "#7f9a86")],
  ...THEMES.map((theme) => {
    const [, accent, highlight] = theme.swatch;
    // The default theme's swatch is its light page: navy ribbon, caramel metal.
    return [theme.id, look(theme.label, dark(accent), highlight, accent)];
  }),
]) as Record<CarriageStyle, Look>;

// The type bars under the segment. Whole numbers, so every render agrees.
const BARS = Array.from({ length: 13 }, (_, i) => {
  const angle = (Math.PI * (i + 1)) / 14;
  const at = (radius: number) => [Math.round(45 + Math.cos(angle) * radius), Math.round(34 + Math.sin(angle) * radius)];
  return [at(29), at(40)];
});

// The forked ribbon guide over a small segment with its type bars.
function Guide({ metal, ribbon }: Look) {
  const lit = `color-mix(in srgb, ${metal} 55%, white)`;
  const shade = `color-mix(in srgb, ${metal} 70%, black)`;
  return (
    <svg width="90" height="76" viewBox="0 0 90 76" className="block overflow-visible">
      {/* The rim that holds the ends of the bars. */}
      <path d="M2 34H88A43 43 0 0 1 2 34Z" strokeWidth="2" strokeLinejoin="round" style={{ fill: `color-mix(in srgb, ${metal} 28%, transparent)`, stroke: shade }} />
      {BARS.map(([from, to], i) => (
        <line key={i} x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} strokeWidth="1.5" strokeLinecap="round" style={{ stroke: shade }} />
      ))}
      <path d="M21 34H69A24 24 0 0 1 21 34Z" style={{ fill: metal, stroke: shade }} />
      <path d="M39 46V26L28 8V1H33V6L43 20H47L57 6V1H62V9L51 26V46Z" style={{ fill: lit, stroke: shade }} />
      <rect x="30" y="7" width="30" height="4" rx="1" fill="#1b1a1c" />
      <rect x="30" y="9" width="30" height="2" style={{ fill: ribbon }} />
      <circle cx="45" cy="44" r="2.5" style={{ fill: shade, stroke: lit }} />
    </svg>
  );
}

// A climbing sprig for the margin of the sheet.
function Sprig({ left, top, height, mirrored }: { left: number; top: number; height: number; mirrored?: boolean }) {
  return (
    <svg className={`pointer-events-none fixed z-20 hidden text-[#8a9a6a] md:block ${mirrored ? "-scale-x-100" : ""}`} style={{ left, top, height }} width="32" viewBox={`0 0 32 ${height}`} aria-hidden="true">
      {Array.from({ length: Math.floor(height / 30) }, (_, i) => {
        const y = height - 16 - i * 30;
        return (
          <g key={i}>
            <path d={`M16 ${y + 16}Q${i % 2 ? 10 : 22} ${y} 16 ${y - 14}`} fill="none" stroke="currentColor" />
            <path d={i % 2 ? `M16 ${y}q-4-12-14-12q2 11 14 12z` : `M16 ${y}q4-12 14-12q-2 11-14 12z`} fill="currentColor" opacity="0.65" />
          </g>
        );
      })}
    </svg>
  );
}

type Spot = { x: number; top: number; left: number; width: number; sheetTop: number; over: boolean };

// Under the line being written: a slim roller, and the ribbon guide that
// travels beneath the caret while the sheet stays put. Drawn on the body, so a
// scaled paper sheet doesn't displace it.
export default function TypewriterCarriage({ editor, style }: { editor: Editor; style: CarriageStyle }) {
  const [spot, setSpot] = useState<Spot | null>(null);

  useEffect(() => {
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (editor.isDestroyed || !editor.isFocused) return setSpot(null);
        const caret = editor.view.coordsAtPos(editor.state.selection.head);
        const box = editor.view.dom.getBoundingClientRect();
        // With text below the line, the roller steps back so it can be read.
        const over = editor.view.coordsAtPos(editor.state.doc.content.size - 1).top > caret.bottom;
        setSpot({ x: caret.left - box.left + 24, top: caret.bottom - 1, left: box.left - 24, width: box.width + 48, sheetTop: Math.max(box.top, 64), over });
      });
    };
    const events = ["selectionUpdate", "update", "focus", "blur"] as const;
    for (const name of events) editor.on(name, measure);
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    measure();
    return () => {
      cancelAnimationFrame(frame);
      for (const name of events) editor.off(name, measure);
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, [editor]);

  if (!spot) return null;
  // A finish saved by an earlier list falls back to the theme's colours.
  const finish = CARRIAGES[style] ?? CARRIAGES.auto;
  const height = Math.round(spot.top + 18 - spot.sheetTop);
  return createPortal(
    <>
      {height > 60 && (
        <>
          <Sprig left={spot.left + 30} top={spot.sheetTop} height={height} />
          <Sprig left={spot.left + spot.width - 62} top={spot.sheetTop} height={height} mirrored />
        </>
      )}
      <div aria-hidden="true" data-carriage={style} className={`pointer-events-none fixed z-30 h-20 transition-opacity ${spot.over ? "opacity-30" : ""}`} style={{ top: spot.top, left: spot.left, width: spot.width }}>
        <span className="absolute inset-x-0 top-[18px] h-4 rounded-full shadow-[0_8px_12px_-6px_rgba(15,25,57,0.55)]" style={{ background: `linear-gradient(color-mix(in srgb, ${finish.roller} 65%, white), ${finish.roller} 45%, color-mix(in srgb, ${finish.roller} 60%, black))` }} />
        <span className="absolute top-0 -translate-x-1/2 transition-[left] duration-200 ease-out motion-reduce:transition-none" style={{ left: spot.x }}>
          <Guide {...finish} />
        </span>
      </div>
    </>,
    document.body,
  );
}
