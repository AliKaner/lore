import { beforeEach, describe, expect, test, vi } from "vitest";

const entries = vi.hoisted(() => ({ list: [] as { url: string }[] }));
vi.mock("@/lib/sitemap", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sitemap")>()),
  sitemapEntries: async () => entries.list,
  sitemapSegments: async () => Math.max(1, Math.ceil(entries.list.length / 5000)),
}));

import sitemap, { generateSitemaps } from "./sitemap";

const make = (n: number) => Array.from({ length: n }, (_, i) => ({ url: `https://booktions.com/book/${i}` }));
const part = async (id: number) => await sitemap({ id: Promise.resolve(String(id)) });

beforeEach(() => {
  entries.list = [];
});

describe("the split sitemap", () => {
  test("a small site is one part", async () => {
    entries.list = make(12);
    expect(await generateSitemaps()).toEqual([{ id: 0 }]);
    expect(await part(0)).toHaveLength(12);
  });

  test("a big site is cut into parts of 5,000 that together hold every address once", async () => {
    entries.list = make(12_001);
    expect(await generateSitemaps()).toEqual([{ id: 0 }, { id: 1 }, { id: 2 }]);
    const parts = [await part(0), await part(1), await part(2)];
    expect(parts.map((p) => p.length)).toEqual([5000, 5000, 2001]);
    expect(parts.flat().map((entry) => entry.url)).toEqual(entries.list.map((entry) => entry.url));
  });

  test("a part past the end is empty", async () => {
    entries.list = make(10);
    expect(await part(3)).toEqual([]);
  });
});
