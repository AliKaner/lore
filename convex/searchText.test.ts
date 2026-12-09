import { describe, expect, test } from "vitest";
import { MAX_SEARCH_TEXT, searchTextOf, snippetOf } from "./searchText";

describe("searchTextOf", () => {
  test("keeps the words, drops markup, author notes and chips; breaks become spaces", () => {
    const content = JSON.stringify({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Bir" }, { type: "hardBreak" }, { type: "text", text: "iki", marks: [{ type: "authorNote", attrs: { note: "gizli" } }] }] },
        { type: "poemBlock", content: [{ type: "paragraph", content: [{ type: "text", text: "üç" }] }, { type: "paragraph", content: [{ type: "text", text: "dört" }] }] },
        { type: "paragraph", content: [{ type: "docLink", attrs: { href: "#doc-x", title: "Ada" } }, { type: "text", text: "beş" }] },
      ],
    });
    expect(searchTextOf(content)).toBe("Bir iki üç dört beş");
  });

  test("reads old html and caps very long texts", () => {
    expect(searchTextOf("<p>eski <b>metin</b></p>")).toBe("eski metin");
    expect(searchTextOf("{}")).toBe("");
    const long = JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "söz ".repeat(MAX_SEARCH_TEXT) }] }] });
    expect(searchTextOf(long).length).toBeLessThanOrEqual(MAX_SEARCH_TEXT);
  });
});

describe("snippetOf", () => {
  const text = `${"başlangıç ".repeat(30)}Fener denizin üstünde yandı ${"son ".repeat(60)}`.trim();

  test("opens a window around the first match and marks the matched words", () => {
    const parts = snippetOf(text, "fener DENIZIN");
    expect(parts.filter((p) => p.hit).map((p) => p.text)).toEqual(["Fener", "denizin"]);
    expect(parts[0].text).toBe("…");
    expect(parts[parts.length - 1].text).toBe("…");
    expect(parts.map((p) => p.text).join("").length).toBeLessThan(260);
  });

  test("a word matched by its start is marked whole; no match opens the text", () => {
    expect(snippetOf("Denizler uzaktı", "deniz")[0]).toEqual({ text: "Denizler", hit: true });
    expect(snippetOf("Hiçbir şey yok", "xyz")).toEqual([{ text: "Hiçbir şey yok", hit: false }]);
  });
});

describe("searchTextOf on markup that is not JSON", () => {
  test("strips tags to spaces", () => {
    expect(searchTextOf("<p>Bir <b>iki</b></p><p>üç</p>")).toBe("Bir iki üç");
  });

  test("a huge run of '<' without a closing '>' stays linear", () => {
    const start = performance.now();
    searchTextOf("<".repeat(2_000_000));
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
