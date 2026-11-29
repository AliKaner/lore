"use client";

import { useEffect } from "react";

// Registers the offline worker (public/sw.js) in production builds only, so
// development always serves fresh files.
export default function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);
  return null;
}
