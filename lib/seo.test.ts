import { describe, expect, test } from "vitest";
import { DESCRIPTION_MAX, HIDDEN, INDEXABLE, LINKS_ONLY, jsonLdString, ogLocale, pageMetadata, trimDescription } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";

describe("trimDescription", () => {
  test("a short text is only tidied: whitespace collapsed, ends trimmed", () => {
    expect(trimDescription("  Bir   roman\n\nüzerine  ")).toBe("Bir roman üzerine");
    expect(trimDescription("")).toBe("");
  });

  test("a text of exactly the limit is kept whole", () => {
    expect(trimDescription("a".repeat(DESCRIPTION_MAX))).toBe("a".repeat(DESCRIPTION_MAX));
  });

  test("a longer text is cut to at most 155 characters including the ellipsis", () => {
    const cut = trimDescription("a".repeat(400));
    expect(cut).toHaveLength(DESCRIPTION_MAX);
    expect(cut.endsWith("…")).toBe(true);
  });

  test("the cut falls on a word when one is near the end, and leaves no trailing space or half word", () => {
    const words = Array.from({ length: 60 }, (_, i) => `kelime${i}`).join(" ");
    const cut = trimDescription(words);
    expect(cut.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    expect(cut.endsWith("…")).toBe(true);
    const body = cut.slice(0, -1);
    expect(body).not.toMatch(/\s$/u);
    for (const word of body.split(" ")) expect(words.split(" ")).toContain(word);
  });

  test("a different limit can be asked for", () => {
    expect(trimDescription("bir iki üç dört beş altı yedi", 14)).toBe("bir iki üç…");
  });

  test("never leaves half of an emoji, and Turkish letters pass through", () => {
    for (const lead of ["a".repeat(152), "a".repeat(151), "a".repeat(150)]) {
      const cut = trimDescription(`${lead}😀😀😀😀`);
      expect(cut.isWellFormed()).toBe(true);
      expect(cut.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    }
    expect(trimDescription("İğdır'da şöyle çığlık ışığı")).toBe("İğdır'da şöyle çığlık ışığı");
  });
});

describe("jsonLdString", () => {
  test("is valid JSON that reads back as the same data", () => {
    const data = { "@type": "Book", name: "Rüzgârın Ezgisi", n: 3, list: [1, "a", null] };
    expect(JSON.parse(jsonLdString(data))).toEqual(data);
  });

  test("text from a writer can never close the script tag or open another", () => {
    const hostile = { name: "</script><script>alert(1)</script><!-- & > \u2028 \u2029" };
    const out = jsonLdString(hostile);
    expect(out).not.toMatch(/[<>&\u2028\u2029]/u);
    expect(out).toContain("\\u003c");
    expect(JSON.parse(out)).toEqual(hostile);
  });
});

describe("pageMetadata", () => {
  const base = { title: "Rüzgârın Ezgisi", description: "Bir şarkı.", path: "/book/b1", locale: "en" as const };

  test("the title is absolute and carries the site's name once", () => {
    const meta = pageMetadata(base);
    expect(meta.title).toEqual({ absolute: "Rüzgârın Ezgisi | Booktions" });
    expect(meta.openGraph?.title).toBe("Rüzgârın Ezgisi | Booktions");
    expect(meta.twitter?.title).toBe("Rüzgârın Ezgisi | Booktions");
  });

  test("a title that already says Booktions is left alone", () => {
    expect(pageMetadata({ ...base, title: "Booktions — A desk", absoluteTitle: true }).title).toEqual({ absolute: "Booktions — A desk" });
  });

  test("the canonical and Open Graph addresses are absolute, on the site's own address, with nothing added", () => {
    const meta = pageMetadata(base);
    expect(meta.alternates?.canonical).toBe(`${SITE_URL}/book/b1`);
    expect(meta.openGraph?.url).toBe(`${SITE_URL}/book/b1`);
    expect(String(meta.alternates?.canonical)).not.toContain("?");
  });

  test("the description is cut to 155 characters in the page, Open Graph and Twitter alike", () => {
    const meta = pageMetadata({ ...base, description: "kelime ".repeat(80) });
    for (const text of [meta.description, meta.openGraph?.description, meta.twitter?.description]) {
      expect(text?.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
      expect(text?.endsWith("…")).toBe(true);
    }
  });

  test("the page may be indexed, the type and language are carried, and the other language is offered", () => {
    expect(pageMetadata({ ...base, type: "article" }).robots).toEqual(INDEXABLE);
    expect(pageMetadata({ ...base, type: "article" }).openGraph).toMatchObject({ type: "article", siteName: "Booktions", locale: "en_GB", alternateLocale: ["tr_TR"] });
    expect(pageMetadata({ ...base, locale: "tr" }).openGraph).toMatchObject({ locale: "tr_TR", alternateLocale: ["en_GB"] });
    expect(pageMetadata(base).twitter).toMatchObject({ card: "summary_large_image" });
  });

  test("a page without a card of its own shows the site's; one with its own leaves the card to Next.js", () => {
    const plain = pageMetadata(base);
    expect(plain.openGraph).toMatchObject({ images: [{ url: "/opengraph-image", width: 1200, height: 630 }] });
    expect(plain.twitter).toMatchObject({ images: ["/twitter-image"] });
    const own = pageMetadata({ ...base, ownCard: true });
    expect(own.openGraph).not.toHaveProperty("images");
    expect(own.twitter).not.toHaveProperty("images");
  });
});

describe("robots values and locales", () => {
  test("hidden pages are neither indexed nor followed; a links-only page is followed", () => {
    expect(HIDDEN).toEqual({ index: false, follow: false });
    expect(LINKS_ONLY).toEqual({ index: false, follow: true });
    expect(INDEXABLE).toEqual({ index: true, follow: true });
  });

  test("Open Graph locales", () => {
    expect(ogLocale("en")).toBe("en_GB");
    expect(ogLocale("tr")).toBe("tr_TR");
  });
});
