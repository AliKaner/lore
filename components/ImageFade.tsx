"use client";

import { useEffect } from "react";

// Lazy pictures arrive when they arrive; this lets every one of them fade in
// instead of popping. A picture is invisible (see globals.css) until it has
// loaded or failed; this marks it as done. One listener covers all of them,
// including ones added later, so no picture needs to ask for it.
const DONE = "data-img-done";

function mark(img: HTMLImageElement) {
  if (img.complete) img.setAttribute(DONE, "");
}

export default function ImageFade() {
  useEffect(() => {
    const done = (event: Event) => {
      if (event.target instanceof HTMLImageElement) event.target.setAttribute(DONE, "");
    };
    // `load` and `error` don't bubble, but they can be caught on the way down.
    document.addEventListener("load", done, true);
    document.addEventListener("error", done, true);
    document.querySelectorAll("img").forEach(mark);
    // Only now do unloaded pictures start out invisible.
    document.documentElement.setAttribute("data-img-fade", "");
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        record.addedNodes.forEach((node) => {
          if (node instanceof HTMLImageElement) mark(node);
          else if (node instanceof HTMLElement) node.querySelectorAll("img").forEach(mark);
        });
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      document.documentElement.removeAttribute("data-img-fade");
      document.removeEventListener("load", done, true);
      document.removeEventListener("error", done, true);
      observer.disconnect();
    };
  }, []);
  return null;
}
