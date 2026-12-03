"use client";

import { useLayoutEffect, useState, type CSSProperties, type RefObject } from "react";

const VIEWPORT_GUTTER = 8;
const MENU_GAP = 8;

export function usePopupPosition(
  triggerRef: RefObject<HTMLElement | null>,
  open: boolean,
  width: number,
): CSSProperties {
  const [position, setPosition] = useState<CSSProperties>({ visibility: "hidden" });

  useLayoutEffect(() => {
    if (!open) return;

    const update = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const menuWidth = Math.min(width, window.innerWidth - VIEWPORT_GUTTER * 2);
      const left = Math.min(
        Math.max(VIEWPORT_GUTTER, rect.right - menuWidth),
        Math.max(VIEWPORT_GUTTER, window.innerWidth - menuWidth - VIEWPORT_GUTTER),
      );
      const top = Math.min(rect.bottom + MENU_GAP, window.innerHeight - 120);
      setPosition({
        left,
        top,
        width: menuWidth,
        maxHeight: Math.max(160, window.innerHeight - top - VIEWPORT_GUTTER),
        visibility: "visible",
      });
    };

    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, triggerRef, width]);

  return position;
}
