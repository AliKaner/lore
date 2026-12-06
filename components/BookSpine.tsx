"use client";

import type { CSSProperties } from "react";
import { materialFor, swatchFor } from "@/components/BookCover";
import type { Genre, WritingKind } from "@/convex/writingKinds";

// How wide a spine is drawn: fatter for a longer writing.
export function spineWidth(words: number) {
  return Math.max(34, Math.min(58, 34 + Math.sqrt(words) * 0.5));
}

// A book as it sits on a shelf: its spine, not its cover — the same
// material and colour a BookCover would draw, read top-to-bottom the way
// a spine's title usually runs.
export default function BookSpine({
  title,
  kind,
  genre,
  className,
  style,
}: {
  title: string;
  kind?: WritingKind;
  genre?: Genre;
  className?: string;
  style?: CSSProperties;
}) {
  const material = materialFor(kind, genre);
  const swatch = swatchFor(material, title);
  const bound = material === "leather" || material === "cloth" || material === "foil";

  return (
    <div
      role="img"
      aria-label={title}
      style={{
        ...style,
        background: bound ? `linear-gradient(to right, ${swatch.spine}, ${swatch.bg} 60%, ${swatch.spine})` : swatch.bg,
        color: swatch.ink,
      }}
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-[1px] shadow-[2px_0_6px_-2px_rgba(0,0,0,0.35)] ${className ?? ""}`}
    >
      <span aria-hidden="true" className="absolute inset-x-[10%] top-[6%] h-px" style={{ background: swatch.rule, opacity: 0.65 }} />
      <span aria-hidden="true" className="absolute inset-x-[10%] bottom-[6%] h-px" style={{ background: swatch.rule, opacity: 0.65 }} />
      <p className="max-h-[86%] overflow-hidden text-ellipsis whitespace-nowrap px-0.5 text-center font-display text-[15px] font-medium leading-none tracking-tight [text-orientation:mixed] [writing-mode:vertical-rl]">
        {title}
      </p>
    </div>
  );
}
