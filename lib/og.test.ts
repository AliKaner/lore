import { afterEach, describe, expect, test, vi } from "vitest";
import { BRAND, OG_SIZE, garamond } from "@/lib/og";

afterEach(() => vi.unstubAllGlobals());

const css = (url: string, format = "truetype") => `@font-face { font-family: 'EB Garamond'; src: url(${url}) format('${format}'); }`;

function stubFetch(handler: (url: string, init?: RequestInit) => unknown) {
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return handler(url, init);
  });
  return calls;
}

describe("og card constants", () => {
  test("the card is the 1200x630 size social networks expect", () => {
    expect(OG_SIZE).toEqual({ width: 1200, height: 630 });
  });
  test("brand colours are hex", () => {
    for (const colour of Object.values(BRAND)) expect(colour).toMatch(/^#[0-9a-f]{6}$/iu);
  });
});

describe("garamond", () => {
  test("asks Google Fonts for a subset of just the card's text, at the weight, then downloads the font file", async () => {
    const bytes = new ArrayBuffer(8);
    const calls = stubFetch((url) =>
      url.startsWith("https://fonts.googleapis.com/")
        ? { text: async () => css("https://fonts.gstatic.com/a.ttf") }
        : { arrayBuffer: async () => bytes },
    );
    const font = await garamond("Şiir & Öykü?", 700);
    expect(font).toBe(bytes);
    expect(calls).toHaveLength(2);
    const first = new URL(calls[0].url);
    expect(first.searchParams.get("family")).toBe("EB Garamond:wght@700");
    expect(first.searchParams.get("text")).toBe("Şiir & Öykü?");
    expect(calls[0].url).toContain(encodeURIComponent("Şiir & Öykü?"));
    expect(calls[1].url).toBe("https://fonts.gstatic.com/a.ttf");
  });

  test("the default weight is 500", async () => {
    const calls = stubFetch(() => ({ text: async () => "" }));
    await garamond("x");
    expect(calls[0].url).toContain("wght@500");
  });

  test("both requests carry a timeout signal, so a slow font host cannot hang the card", async () => {
    const calls = stubFetch((url) => (url.includes("googleapis") ? { text: async () => css("https://x/y.otf", "opentype") } : { arrayBuffer: async () => new ArrayBuffer(1) }));
    await garamond("x");
    for (const call of calls) expect(call.init?.signal).toBeInstanceOf(AbortSignal);
  });

  test("when the stylesheet names no font file there is no font (default font is used)", async () => {
    const calls = stubFetch(() => ({ text: async () => "/* nothing */" }));
    expect(await garamond("x")).toBeNull();
    expect(calls).toHaveLength(1);
  });

  test("a network failure at either step gives null instead of an error", async () => {
    stubFetch(() => {
      throw new Error("offline");
    });
    expect(await garamond("x")).toBeNull();
    let n = 0;
    stubFetch((url) => {
      if (url.includes("googleapis")) return { text: async () => css("https://fonts.gstatic.com/a.ttf") };
      n++;
      throw new Error("timeout");
    });
    expect(await garamond("x")).toBeNull();
    expect(n).toBe(1);
  });
});
