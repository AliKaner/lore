import { afterEach, describe, expect, test, vi } from "vitest";

async function site() {
  vi.resetModules();
  return import("@/lib/site");
}
afterEach(() => vi.unstubAllEnvs());

describe("SITE_URL", () => {
  test("defaults to the public address", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", undefined as unknown as string);
    delete process.env.NEXT_PUBLIC_SITE_URL;
    expect((await site()).SITE_URL).toBe("https://booktions.com");
  });

  test("a configured address loses one trailing slash so '/path' can be appended safely", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://staging.example.com/");
    expect((await site()).SITE_URL).toBe("https://staging.example.com");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://staging.example.com");
    expect((await site()).SITE_URL).toBe("https://staging.example.com");
  });
});

describe("SITE_TEXT", () => {
  test("both languages have a branded title and a description that fits a social card", async () => {
    const { SITE_TEXT, SITE_NAME } = await site();
    for (const locale of ["tr", "en"] as const) {
      expect(SITE_TEXT[locale].title).toContain(SITE_NAME);
      expect(SITE_TEXT[locale].description.length).toBeGreaterThan(40);
      expect(SITE_TEXT[locale].description.length).toBeLessThanOrEqual(200);
    }
    expect(SITE_TEXT.tr.title).not.toBe(SITE_TEXT.en.title);
  });
});
