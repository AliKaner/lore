"use client";

import { useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode } from "react";

type Box = { x: number; y: number; w: number; h: number };

// The track of a segmented control (tabs, radio pills). The highlight is one
// element that slides to the chosen button instead of each button painting its
// own background, so changing the choice moves it. The buttons are the direct
// children and say which one is chosen with aria-checked or aria-selected;
// they style only their text. The track sets the control height, padding and
// corners; `indicator` paints the highlight (its colour, shadow).
export default function SegmentTrack({
  indicator,
  size = "md",
  className = "",
  children,
  ...rest
}: {
  indicator: string;
  // md is 40px tall, sm 32px: the two control heights (see lib/ui.ts).
  size?: "md" | "sm";
  className?: string;
  children: ReactNode;
} & Omit<HTMLAttributes<HTMLDivElement>, "className" | "children">) {
  const track = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [moving, setMoving] = useState(false);

  function measure() {
    const el = track.current;
    const chosen = el?.querySelector<HTMLElement>(':scope > [aria-checked="true"], :scope > [aria-selected="true"]');
    if (!chosen) {
      setBox((previous) => (previous ? null : previous));
      return;
    }
    const next = { x: chosen.offsetLeft, y: chosen.offsetTop, w: chosen.offsetWidth, h: chosen.offsetHeight };
    setBox((previous) =>
      previous && previous.x === next.x && previous.y === next.y && previous.w === next.w && previous.h === next.h ? previous : next,
    );
  }

  // After every render: the choice or the labels may have changed.
  useLayoutEffect(measure);

  useLayoutEffect(() => {
    const el = track.current;
    if (!el) return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    // The first placement is instant; later ones slide.
    const frame = requestAnimationFrame(() => setMoving(true));
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={track} className={`relative rounded-lg [&>button]:relative [&>button]:z-10 [&>button]:rounded-md ${size === "sm" ? "p-0.5 [&>button]:h-7" : "p-1 [&>button]:h-8"} ${className}`} {...rest}>
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute left-0 top-0 z-0 rounded-md ${moving ? "transition-[transform,width,height,opacity] duration-300 ease-[cubic-bezier(0.34,1.3,0.64,1)] motion-reduce:transition-none" : ""} ${indicator}`}
        style={{
          width: box?.w ?? 0,
          height: box?.h ?? 0,
          opacity: box ? 1 : 0,
          transform: `translate(${box?.x ?? 0}px, ${box?.y ?? 0}px)`,
        }}
      />
      {children}
    </div>
  );
}
