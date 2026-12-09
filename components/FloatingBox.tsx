"use client";

import { useLayoutEffect, useRef, type HTMLAttributes } from "react";
import { placeFloating, type FloatingAnchor } from "@/lib/floatingPosition";

// A box that floats at some selected words, above them or below, centred and
// clamped inside the viewport once its own size is known (it stays hidden for
// that first measure, so it never flashes in the wrong place).
export default function FloatingBox({
  anchor,
  prefer,
  gap,
  className = "",
  ...rest
}: { anchor: FloatingAnchor; prefer: "above" | "below"; gap: number } & HTMLAttributes<HTMLDivElement>) {
  const box = useRef<HTMLDivElement>(null);
  const { top, bottom } = anchor;

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const place = () => {
      const placed = placeFloating(
        { top: { x: top.x, y: top.y }, bottom: { x: bottom.x, y: bottom.y } },
        { width: el.offsetWidth, height: el.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
        prefer,
        gap,
      );
      el.style.left = `${placed.left}px`;
      el.style.top = `${placed.top}px`;
      el.style.visibility = "visible";
    };
    place();
    const resize = new ResizeObserver(place);
    resize.observe(el);
    return () => resize.disconnect();
  }, [top.x, top.y, bottom.x, bottom.y, prefer, gap]);

  return <div ref={box} className={`fixed z-40 ${className}`} style={{ left: 0, top: 0, visibility: "hidden" }} {...rest} />;
}
