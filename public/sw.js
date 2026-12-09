// Booktions service worker: keeps the app's own files and the pages you
// visited, so the writing screen opens without a connection. Your text is
// saved on the device by the page itself and sent when the connection is
// back; nothing here touches the database.

const STATIC = "booktions-static-v1";
// v2: the earlier "booktions-pages-v1" also held account, billing and admin
// pages; activation below deletes it. lib/offlineCopies.ts empties this cache
// when the account signs out or is deleted.
const PAGES = "booktions-pages-v2";
const MAX_PAGES = 80;

// Only the writer's desk and the writings themselves are kept for offline
// use; every other page (account, membership, admin, moderation, support…)
// always comes from the network and is never stored.
const OFFLINE_PAGES = /^\/(?:my-writing|book\/[^/]+(?:\/|$))/;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC)
      .then((cache) => cache.add("/offline.html"))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([STATIC, PAGES]);
      for (const key of await caches.keys()) if (!keep.has(key)) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

async function trim(cache) {
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - MAX_PAGES))) await cache.delete(key);
}

// Built files never change under the same name: the cache answers first.
async function cacheFirst(request) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}

// Pages: the network when there is one (and keep a copy), else the copy.
async function networkFirst(request) {
  const cache = await caches.open(PAGES);
  try {
    const response = await fetch(request);
    if (response.ok && response.type === "basic" && OFFLINE_PAGES.test(new URL(request.url).pathname)) {
      cache.put(request, response.clone()).then(() => trim(cache));
    }
    return response;
  } catch (err) {
    const hit = await cache.match(request, { ignoreVary: true });
    if (hit) return hit;
    if (request.mode === "navigate") {
      const desk = await cache.match("/my-writing", { ignoreVary: true });
      if (desk) return desk;
      const offline = await caches.match("/offline.html");
      if (offline) return offline;
    }
    throw err;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Sign-in and anything private to the server stays live.
  if (url.pathname.startsWith("/auth/") || url.pathname.startsWith("/api/")) return;
  if (url.pathname.startsWith("/_next/static/") || /\.(?:woff2?|png|svg|ico|webp|jpg|mp3|ogg|wav)$/.test(url.pathname)) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (request.mode === "navigate" || request.headers.get("RSC") === "1" || url.searchParams.has("_rsc")) {
    event.respondWith(networkFirst(request));
  }
});
