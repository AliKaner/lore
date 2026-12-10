import { describe, expect, test, vi } from "vitest";

const segments = vi.hoisted(() => ({ count: 1 }));
vi.mock("@/lib/sitemap", () => ({ sitemapSegments: async () => segments.count }));

import { GET } from "./route";

describe("the sitemap index", () => {
  test("is XML that lists each part of the sitemap by its absolute address", async () => {
    segments.count = 3;
    const response = await GET();
    expect(response.headers.get("Content-Type")).toContain("application/xml");
    const xml = await response.text();
    expect(xml).toContain('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/gu)].map((m) => m[1]);
    expect(locs).toEqual([0, 1, 2].map((id) => `https://booktions.com/sitemaps/sitemap/${id}.xml`));
  });

  test("a small site has one part", async () => {
    segments.count = 1;
    const xml = await (await GET()).text();
    expect([...xml.matchAll(/<loc>/gu)]).toHaveLength(1);
  });
});
