"use client";

import { useEffect } from "react";

// Keeps the page behind a dialog from scrolling. Anything that covers the page and
// wants it still marks itself with aria-modal="true" or data-scroll-lock (a dim
// backdrop, say); while one is on screen the page is locked. See `html[data-scroll-locked]`
// in globals.css. The dialog's own content scrolls as usual.
export const SCROLL_LOCK_SELECTOR = '[aria-modal="true"], [data-scroll-lock]';

export default function ScrollLock() {
  useEffect(() => {
    const root = document.documentElement;
    let frame = 0;
    const update = () => {
      frame = 0;
      if (document.querySelector(SCROLL_LOCK_SELECTOR)) root.setAttribute("data-scroll-locked", "");
      else root.removeAttribute("data-scroll-locked");
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-modal", "data-scroll-lock"] });
    update();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      root.removeAttribute("data-scroll-locked");
    };
  }, []);
  return null;
}
