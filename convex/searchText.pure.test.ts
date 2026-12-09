import { describe, expect, test } from "vitest";
import { MAX_SEARCH_TEXT, searchTextOf, snippetOf } from "./searchText";

const doc = (...paragraphs: string[]) =>
  JSON.stringify({ type: "doc", content: paragraphs.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })) });
const joined = (parts: { text: string }[]) => parts.map((p) => p.text).join("");

describe("searchTextOf", () => {
  test("Turkish letters survive untouched (no case folding, no ASCII-fication)", () => {
    expect(searchTextOf(doc("İstanbul ışık ŞĞÜÖÇ şğüöç"))).toBe("İstanbul ışık ŞĞÜÖÇ şğüöç");
  });

  test("whitespace runs collapse and edges are trimmed, including nbsp and newlines", () => {
    expect(searchTextOf(doc("  a \n\t b\u00a0\u00a0c  "))).toBe("a b c");
  });

  test("empty inputs give an empty string", () => {
    expect(searchTextOf("")).toBe("");
    expect(searchTextOf(JSON.stringify({ type: "doc" }))).toBe("");
    expect(searchTextOf(JSON.stringify({ type: "doc", content: [] }))).toBe("");
    expect(searchTextOf(doc(""))).toBe("");
  });

  test("punctuation is kept as written", () => {
    expect(searchTextOf(doc("“Merhaba!” dedi... (sonra) – gitti."))).toBe("“Merhaba!” dedi... (sonra) – gitti.");
  });

  test("blocks never glue words together", () => {
    expect(searchTextOf(doc("son", "ilk"))).toBe("son ilk");
  });

  test("text nodes without text and unknown nodes are harmless; nested content is walked", () => {
    const c = JSON.stringify({ type: "doc", content: [{ type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text" }, { type: "text", text: "iç" }] }] }, { type: "image", attrs: { src: "x" } }] });
    expect(searchTextOf(c)).toBe("iç");
  });

  test("invalid JSON falls back to tag-stripped text; invalid JSON text with no tags stays", () => {
    expect(searchTextOf("<p>a</p><p>b</p>")).toBe("a b");
    expect(searchTextOf("düz yazı")).toBe("düz yazı");
  });

  test("a long text is capped and never ends in half a surrogate pair", () => {
    const emoji = "😀";
    // Make the cut fall between the two halves of an emoji.
    const body = "a".repeat(MAX_SEARCH_TEXT - 1) + emoji + "tail";
    const out = searchTextOf(doc(body));
    expect(out.length).toBeLessThanOrEqual(MAX_SEARCH_TEXT);
    const last = out.charCodeAt(out.length - 1);
    expect(last >= 0xd800 && last <= 0xdbff).toBe(false);
    expect(out).toBe("a".repeat(MAX_SEARCH_TEXT - 1));
  });

  test("an emoji inside the limit is kept whole", () => {
    expect(searchTextOf(doc("x😀y"))).toBe("x😀y");
  });
});

describe("snippetOf", () => {
  test("empty text gives no parts; empty or punctuation-only query marks nothing", () => {
    expect(snippetOf("", "a")).toEqual([]);
    expect(snippetOf("bir iki", "")).toEqual([{ text: "bir iki", hit: false }]);
    expect(snippetOf("bir iki", "!!! ... ?")).toEqual([{ text: "bir iki", hit: false }]);
  });

  test("regex metacharacters in the query are literal and don't throw", () => {
    expect(snippetOf("a.b (c) [d]", "(c)").find((p) => p.hit)?.text).toBe("c");
    expect(snippetOf("fiyat 5+5", "5+").some((p) => p.hit)).toBe(true);
    expect(() => snippetOf("x", "\\ [ ( * ?")).not.toThrow();
  });

  test("matching is case-insensitive for plain and Turkish-cased letters", () => {
    expect(snippetOf("Şiir yazdı", "şiir")[0]).toEqual({ text: "Şiir", hit: true });
    expect(snippetOf("ışık geldi", "ışık")[0]).toEqual({ text: "ışık", hit: true });
    expect(snippetOf("ÇAĞ başladı", "çağ")[0]).toEqual({ text: "ÇAĞ", hit: true });
  });

  test("only word starts match: a term inside a word does not", () => {
    expect(snippetOf("kardeşlik", "deş").some((p) => p.hit)).toBe(false);
  });

  test("longer terms win over their prefixes and every occurrence in the window is marked", () => {
    const parts = snippetOf("deniz denizci deniz", "den denizci");
    expect(parts.filter((p) => p.hit).map((p) => p.text)).toEqual(["deniz", "denizci", "deniz"]);
  });

  test("pieces re-join to the window of the text, ellipses only where cut", () => {
    const text = "kısa metin burada";
    expect(joined(snippetOf(text, "metin"))).toBe(text);
    const long = "x ".repeat(200) + "hedef " + "y ".repeat(200);
    const parts = snippetOf(long, "hedef");
    expect(parts[0]).toEqual({ text: "…", hit: false });
    expect(parts.at(-1)).toEqual({ text: "…", hit: false });
    expect(parts.filter((p) => p.hit)).toEqual([{ text: "hedef", hit: true }]);
    const body = joined(parts).replaceAll("…", "");
    expect(long.includes(body)).toBe(true);
    expect(body.length).toBeLessThan(200);
  });

  test("a match at the very start has no leading ellipsis; a match at the end no trailing one", () => {
    const start = snippetOf("hedef " + "y ".repeat(200), "hedef");
    expect(start[0]).toEqual({ text: "hedef", hit: true });
    const end = snippetOf("x ".repeat(200) + "hedef", "hedef");
    expect(end.at(-1)).toEqual({ text: "hedef", hit: true });
  });

  test("more than 16 distinct query words does not break matching", () => {
    const q = Array.from({ length: 30 }, (_, i) => "w" + i).join(" ");
    expect(() => snippetOf("w0 w29 w5", q)).not.toThrow();
    expect(snippetOf("w0 w1", q).some((p) => p.hit)).toBe(true);
  });
});
