import { describe, expect, test } from "vitest";
import { OPEN_FILES, PUBLIC_PAGES } from "@/lib/publicRoutes";

const isPublicPage = (path: string) => PUBLIC_PAGES.some((page) => page.test(path));

describe("pages a signed-out visitor may open", () => {
  test.each([
    "/",
    "/discover",
    "/books",
    "/search",
    "/sign-in",
    "/forgot-password",
    "/reset-password",
    "/book/b1",
    "/book/b1/chapter/c1",
    "/book/b1/world/e1",
    "/profile/u1",
    "/quote/q1",
    "/lists/l1",
    "/beta/token",
    "/terms",
    "/privacy",
    "/membership",
  ])("%s", (path) => expect(isPublicPage(path)).toBe(true));

  test.each([
    "/my-writing",
    "/my-quotes",
    "/account",
    "/library",
    "/book/b1/write",
    "/book/b1/stats",
    "/book/b1/chapter/c1/write",
    "/book/b1/chapter/c1/edit",
    "/profile",
    "/profile/u1/extra",
    "/quote",
    "/quote/q1/extra",
    "/lists",
    "/worlds",
    "/groups/g1",
    "/admin/support",
    "/reset-password/extra",
    "/forgot-password/x",
  ])("%s is the writer's desk: sign-in first", (path) => expect(isPublicPage(path)).toBe(false));
});

describe("files crawlers and link previews may fetch without signing in", () => {
  test.each([
    "/opengraph-image",
    "/twitter-image",
    "/book/b1/opengraph-image",
    "/book/b1/twitter-image",
    "/book/b1/chapter/c1/opengraph-image",
    "/book/b1/chapter/c1/twitter-image",
    "/book/b1/world/e1/opengraph-image",
    "/book/b1/world/e1/twitter-image",
    "/profile/u1/opengraph-image",
    "/lists/l1/twitter-image",
    "/quote/q1/opengraph-image",
    "/quote/q1/twitter-image",
    "/sitemap.xml",
    "/sitemaps/sitemap/0.xml",
    "/sitemaps/sitemap/12.xml",
    "/robots.txt",
    "/llms.txt",
    "/llms-full.txt",
    "/manifest.webmanifest",
    "/icon.svg",
    "/apple-icon",
    "/icon-192.png",
    "/icon-512.png",
    "/sw.js",
    "/offline.html",
    "/covers/a.png",
    "/sounds/rain.mp3",
    "/email/logo@2x.jpg",
  ])("%s", (path) => expect(OPEN_FILES.test(path)).toBe(true));

  test.each([
    "/my-writing/opengraph-image",
    "/account/opengraph-image",
    "/foo/opengraph-image",
    "/book/b1/write/opengraph-image",
    "/book/b1/chapter/c1/write/opengraph-image",
    "/profile/u1/x/opengraph-image",
    "/quote/q1/x/twitter-image",
    "/sitemaps/sitemap/0.json",
    "/sitemaps/secret.xml",
    "/sitemap/0.xml",
    "/book/b1/sitemap.xml",
    "/emails/logo.jpg",
    "/email",
  ])("%s is not open", (path) => expect(OPEN_FILES.test(path)).toBe(false));
});
