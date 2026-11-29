"use client";

import { useSyncExternalStore } from "react";
import { useConvexConnectionState } from "convex/react";

// Whether the browser thinks it is online.
function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

export function useBrowserOnline() {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

// Online for writing purposes: the browser has a network and, once the
// app had reached the server, the connection to it is up.
export function useOnline() {
  const browser = useBrowserOnline();
  const convex = useConvexConnectionState();
  if (!browser) return false;
  return !convex.hasEverConnected || convex.isWebSocketConnected || convex.connectionRetries < 2;
}
