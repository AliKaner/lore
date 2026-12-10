// @vitest-environment node
import { afterEach, describe, expect, test, vi } from "vitest";
import { OG_CACHE_SECONDS, OG_SIZE, cardImage, titleSize } from "@/lib/og";

afterEach(() => vi.unstubAllGlobals());

// Google Fonts is unreachable in a test: the card is drawn with the default font.
function offline() {
  const urls: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    urls.push(url);
    throw new Error("offline");
  });
  return urls;
}

describe("titleSize", () => {
  test("a short title is set bigger than a long one", () => {
    expect(titleSize("Kış")).toBe(108);
    expect(titleSize("a".repeat(40))).toBe(84);
    expect(titleSize("a".repeat(80))).toBe(64);
  });

  test("a quote is set smaller, and shrinks as it grows", () => {
    const sizes = [10, 80, 150, 250].map((length) => titleSize("a".repeat(length), true));
    expect(sizes).toEqual([76, 60, 48, 40]);
  });

  test("counts letters, not UTF-16 units (an emoji is one)", () => {
    expect(titleSize("😀".repeat(30))).toBe(108);
  });
});

describe("cardImage", () => {
  test("is a PNG that social networks can show: 1200x630 content, cached for a few minutes", async () => {
    offline();
    const response = await cardImage({ eyebrow: "Kitap", title: "Rüzgârın Ezgisi", footer: "@can_sair" }, "tr");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toBe(
      `public, max-age=${OG_CACHE_SECONDS}, s-maxage=${OG_CACHE_SECONDS}, stale-while-revalidate=${OG_CACHE_SECONDS * 6}`,
    );
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect([...bytes.slice(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    // IHDR: width and height.
    const view = new DataView(bytes.buffer);
    expect([view.getUint32(16), view.getUint32(20)]).toEqual([OG_SIZE.width, OG_SIZE.height]);
  });

  test("asks for the font with every letter the card draws, capitals of the Turkish alphabet included", async () => {
    const urls = offline();
    await cardImage({ eyebrow: "şarkı sözü", title: "Işık", body: "Öykü", footer: "ığ" }, "tr");
    const text = new URL(urls[0]).searchParams.get("text")!;
    // The eyebrow is drawn in capitals ("ŞARKI SÖZÜ"), so those letters are needed, not the lower-case ones.
    for (const letter of "ŞARKISÖZÜIşıkÖykğ") expect(text).toContain(letter);
    expect(text).toContain("Booktions");
    expect(text).toContain("“");
  });

  test("the English eyebrow is capitalised the English way (i stays I)", async () => {
    const urls = offline();
    await cardImage({ eyebrow: "writing", title: "x" }, "en");
    expect(new URL(urls[0]).searchParams.get("text")).toContain("WRITING");
  });

  test("a quote card is drawn too", async () => {
    offline();
    const response = await cardImage({ eyebrow: "Alıntı", title: "Rüzgâr alsın sözlerimi.", footer: "Yol · @can_sair", quote: true }, "tr");
    expect(response.status).toBe(200);
    expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(1000);
  });
});
