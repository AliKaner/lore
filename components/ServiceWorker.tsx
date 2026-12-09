"use client";

import { useEffect } from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { claimDeviceFor } from "@/lib/offlineCopies";

// Registers the offline worker (public/sw.js) in production builds only, so
// development always serves fresh files. It also keeps what this device holds
// for offline use (copies, saved pages) tied to the account that is signed in:
// when another account signs in, the previous account's leave the device.
export default function ServiceWorker() {
  const me = useQuery(api.users.me);
  const userId = me?._id;
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);
  useEffect(() => {
    if (userId) void claimDeviceFor(userId);
  }, [userId]);
  return null;
}
