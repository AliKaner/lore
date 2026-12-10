import type { NextConfig } from "next";

// Booktions's addresses used to be Turkish. Old links (shared books, bookmarks,
// search results) keep working by moving permanently to the English ones.
const OLD_PATHS: [string, string][] = [
  ["/kitap/:book/bolum/:chapter/yaz", "/book/:book/chapter/:chapter/write"],
  ["/kitap/:book/bolum/:chapter/duzenle", "/book/:book/chapter/:chapter/edit"],
  ["/kitap/:book/bolum/:chapter", "/book/:book/chapter/:chapter"],
  ["/kitap/:book/evren/:entity", "/book/:book/world/:entity"],
  ["/kitap/:book/yazdir", "/book/:book/print"],
  ["/kitap/:book/yaz", "/book/:book/write"],
  ["/kitap/:book", "/book/:book"],
  ["/evren/:entity", "/world/:entity"],
  ["/evren", "/world"],
  ["/karakterler", "/world?kind=character"],
  ["/mekanlar", "/world?kind=place"],
  ["/profil/:user", "/profile/:user"],
  ["/giris", "/sign-in"],
  ["/yazilarim", "/my-writing"],
  ["/yaz", "/new"],
  ["/hesap", "/account"],
  ["/kesfet", "/discover"],
  ["/kutuphanem", "/library"],
  ["/classics", "/books"],
  ["/kitaplar", "/books"],
  ["/moderasyon", "/moderation"],
];

// Headers every response carries. The Content-Security-Policy is not here: it
// holds a fresh nonce per request, so proxy.ts sets it (see lib/csp.ts).
const SECURITY_HEADERS = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  async redirects() {
    return OLD_PATHS.map(([source, destination]) => ({ source, destination, permanent: true }));
  },
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // A beta invitation's address is a secret: it must not leak in a Referer.
      { source: "/beta/:token", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
      // So is a password-reset link's token: no Referer, and no caching of the page.
      {
        source: "/reset-password",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
