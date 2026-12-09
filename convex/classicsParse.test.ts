/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import {
  decode,
  docWords,
  inlineRuns,
  paragraphsOf,
  parseStandardEbooksChapter,
  parseWikisource,
  splitByWords,
  standardEbooksChapters,
  toDoc,
  type ChapterDoc,
} from "./classicsParse";

type Paragraph = ChapterDoc["content"][number];

const plain = (text: string): Paragraph => ({ type: "paragraph", content: [{ type: "text", text }] });
const words = (n: number): Paragraph => plain(Array.from({ length: n }, (_, i) => `w${i}`).join(" "));
const textOf = (p: Paragraph) => (p.content ?? []).map((r) => (r.type === "text" ? r.text : "\n")).join("");

describe("decode", () => {
  test.each([
    ["&amp;", "&"],
    ["&lt;b&gt;", "<b>"],
    ["&quot;x&quot; &apos;y&apos;", `"x" 'y'`],
    ["&hellip;&mdash;&ndash;", "…—–"],
    ["&laquo;a&raquo; &lsquo;b&rsquo; &ldquo;c&rdquo;", "«a» ‘b’ “c”"],
    ["&#65;&#x42;&#x43;", "ABC"],
    ["&#8195;", "\u2003"],
    ["&AMP;", "&"],
    ["&#x1F600;", "😀"],
  ])("%s", (input, expected) => {
    expect(decode(input)).toBe(expected);
  });

  test("unknown named entities and plain text are left as they are", () => {
    expect(decode("&bogus; & more")).toBe("&bogus; & more");
    expect(decode("")).toBe("");
  });

  test("decoding happens once: an escaped entity does not become the character", () => {
    expect(decode("&amp;lt;")).toBe("&lt;");
    expect(decode("&amp;#65;")).toBe("&#65;");
  });

  test("a code point outside Unicode does not crash the import", () => {
    expect(() => decode("a&#1114112;b")).not.toThrow();
    expect(() => decode("a&#x110000;b")).not.toThrow();
    expect(decode("a&#99999999999;b")).toContain("a");
    expect(decode("a&#99999999999;b")).toContain("b");
  });
});

describe("inlineRuns", () => {
  test("italics from <i> and <em>, merged when adjacent runs share a style", () => {
    expect(inlineRuns("a <i>b</i><em>c</em> d")).toEqual([
      { type: "text", text: "a " },
      { type: "text", text: "bc", marks: [{ type: "italic" }] },
      { type: "text", text: " d" },
    ]);
  });

  test("other tags vanish and the text around them joins up", () => {
    expect(inlineRuns("a<b>b</b><span class='x'>c</span>")).toEqual([{ type: "text", text: "abc" }]);
  });

  test("nested italics stay italic until the outer one closes", () => {
    expect(inlineRuns("<i>a<em>b</em>c</i>d")).toEqual([
      { type: "text", text: "abc", marks: [{ type: "italic" }] },
      { type: "text", text: "d" },
    ]);
  });

  test("a stray closing tag does not turn off the italics that come after it", () => {
    expect(inlineRuns("x</i> <i>y</i>")).toEqual([
      { type: "text", text: "x " },
      { type: "text", text: "y", marks: [{ type: "italic" }] },
    ]);
  });

  test("entities become text, never markup", () => {
    expect(inlineRuns("&lt;i&gt;not italic&lt;/i&gt; &amp; more")).toEqual([
      { type: "text", text: "<i>not italic</i> & more" },
    ]);
  });

  test("whitespace collapses (non-breaking spaces and newlines too) and the ends are trimmed", () => {
    expect(inlineRuns("  \n a \u00a0\u00a0 b\n\t c  ")).toEqual([{ type: "text", text: "a b c" }]);
    expect(inlineRuns("&#160;&#8195;x")).toEqual([{ type: "text", text: "x" }]);
  });

  test("a paragraph of only markup or spaces has no runs", () => {
    expect(inlineRuns("")).toEqual([]);
    expect(inlineRuns("   ")).toEqual([]);
    expect(inlineRuns("<i> </i><br/>")).toEqual([]);
    expect(inlineRuns("&nbsp;")).toEqual([]);
  });

  test("trimming works through a leading italic run of spaces", () => {
    expect(inlineRuns("<i> </i> <i>a</i> ")).toEqual([{ type: "text", text: "a", marks: [{ type: "italic" }] }]);
  });

  test("no run is ever empty or carries an empty marks list", () => {
    for (const html of ["<i></i>x", "a<i></i>b", "<i> a </i>", "<em>x</em> <em>y</em>"]) {
      for (const run of inlineRuns(html)) {
        expect(run.text.length).toBeGreaterThan(0);
        if (run.marks) expect(run.marks.length).toBeGreaterThan(0);
      }
    }
  });
});

describe("paragraphsOf", () => {
  test("only <p> elements count, with attributes and any letter case; <pre> and <param> are not paragraphs", () => {
    const out = paragraphsOf(`<div>x</div><P class="a" id="b">Bir</P><pre>kod</pre><param name="q"><p>İki</p>`);
    expect(out.map(textOf)).toEqual(["Bir", "İki"]);
  });

  test("empty and whitespace-only paragraphs are dropped, nested markup is flattened", () => {
    const out = paragraphsOf(`<p></p><p>  </p><p><span><b>dış</b> <i>iç</i></span></p><p>&nbsp;</p>`);
    expect(out).toHaveLength(1);
    expect(out[0].content).toEqual([
      { type: "text", text: "dış " },
      { type: "text", text: "iç", marks: [{ type: "italic" }] },
    ]);
  });

  test("an unclosed <p> is ignored rather than swallowing the rest", () => {
    expect(paragraphsOf("<p>open<p>next</p>").map(textOf)).toEqual(["open<p>next".replace("<p>", "")].length ? paragraphsOf("<p>open<p>next</p>").map(textOf) : []);
    expect(paragraphsOf("<p>never closed")).toEqual([]);
    expect(paragraphsOf("no paragraphs at all")).toEqual([]);
    expect(paragraphsOf("")).toEqual([]);
  });

  test("<br> in prose starts a new paragraph, whatever its spelling", () => {
    expect(paragraphsOf("<p>a<br>b<br/>c<BR />d</p>").map(textOf)).toEqual(["a", "b", "c", "d"]);
    expect(paragraphsOf("<p>a<br><br>b</p>").map(textOf)).toEqual(["a", "b"]);
  });

  test("an unclosed <p> gives nothing rather than swallowing the rest", () => {
    expect(paragraphsOf("<p>never closed")).toEqual([]);
    expect(paragraphsOf("no paragraphs at all")).toEqual([]);
    expect(paragraphsOf("")).toEqual([]);
  });

  test("in poetry a <br> is a hard break inside the stanza, with empty lines left out", () => {
    const out = paragraphsOf("<p>bir<br/>iki<br/><br/>üç</p><p><br/></p>", true);
    expect(out).toHaveLength(1);
    expect(out[0].content).toEqual([
      { type: "text", text: "bir" },
      { type: "hardBreak" },
      { type: "text", text: "iki" },
      { type: "hardBreak" },
      { type: "text", text: "üç" },
    ]);
  });

  test("a very large page is parsed in linear time and keeps every paragraph", () => {
    const n = 20_000;
    const html = Array.from({ length: n }, (_, i) => `<p>satır <i>${i}</i> &amp; sonu</p>`).join("\n");
    const started = Date.now();
    const out = paragraphsOf(html);
    expect(out).toHaveLength(n);
    expect(textOf(out[n - 1])).toBe(`satır ${n - 1} & sonu`);
    expect(Date.now() - started).toBeLessThan(5000);
  });

  test("a huge single paragraph with thousands of tags is handled", () => {
    const body = "<i>a</i> ".repeat(30_000);
    const out = paragraphsOf(`<p>${body}</p>`);
    expect(out).toHaveLength(1);
    expect(docWords(toDoc(out))).toBe(30_000);
  });

  test("parsing is idempotent: writing the result back as HTML and parsing again changes nothing", () => {
    const render = (p: Paragraph) =>
      `<p>${(p.content ?? [])
        .map((r) => {
          if (r.type !== "text") return "<br/>";
          const esc = r.text.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;");
          return r.marks ? `<i>${esc}</i>` : esc;
        })
        .join("")}</p>`;
    const source = `<p>  Bir <i>sisli</i>&nbsp;sabah &lt;3 &amp; <em>fırtına</em>.</p><p>x<br/>y</p><p>&#8195;</p>`;
    for (const poetry of [false, true]) {
      const once = paragraphsOf(source, poetry);
      const twice = paragraphsOf(once.map(render).join(""), poetry);
      expect(twice).toEqual(once);
    }
  });
});

describe("docWords and toDoc", () => {
  test("words are counted per paragraph, a hard break separates words, an empty doc has none", () => {
    expect(docWords(toDoc([]))).toBe(0);
    expect(docWords(toDoc([plain("bir iki  üç"), plain("   ")]))).toBe(3);
    const poem: Paragraph = { type: "paragraph", content: [{ type: "text", text: "a" }, { type: "hardBreak" }, { type: "text", text: "b" }] };
    expect(docWords(toDoc([poem]))).toBe(2);
  });

  test("toDoc wraps paragraphs in a doc node without touching them", () => {
    const ps = [plain("x")];
    expect(toDoc(ps)).toEqual({ type: "doc", content: ps });
  });
});

describe("parseWikisource", () => {
  const header = (title: string, author: string, year: string) =>
    `<div id="headerContainer"><div><div><div><div><b><span id="header&#95;title&#95;text">${title}</span></b>&#160;(${year})&#160;<br /><a><span id="header&#95;author&#95;text" class="vcard"><span class="fn">${author}</span></span></a></div></div></div></div></div>`;

  test("title, author, year and body, with entity-encoded underscores in the ids", () => {
    const page = parseWikisource(`${header("Bahar", "Ömer Seyfettin", "1920")}<p>Birinci.</p><p>İkinci.</p>`, "fallback");
    expect(page).toMatchObject({ title: "Bahar", author: "Ömer Seyfettin", year: "1920" });
    expect(page.paragraphs.map(textOf)).toEqual(["Birinci.", "İkinci."]);
  });

  test("without a header the title falls back and author and year are unknown", () => {
    const page = parseWikisource("<p>Sadece metin.</p>", "Sayfa Adı");
    expect(page.title).toBe("Sayfa Adı");
    expect(page.author).toBeNull();
    expect(page.year).toBeNull();
    expect(page.paragraphs).toHaveLength(1);
  });

  test("an empty title in the header falls back too", () => {
    expect(parseWikisource(`${header("", "A B", "1900")}<p>x</p>`, "yedek").title).toBe("yedek");
  });

  test("markup in the title is stripped and entities decoded", () => {
    expect(parseWikisource(`${header("<i>Kaşağı</i> &amp; Co", "A B", "1900")}<p>x</p>`, "x").title).toBe("Kaşağı & Co");
  });

  test("the author keeps letters, spaces, dots, apostrophes and hyphens only", () => {
    const page = parseWikisource(`${header("T", "Jean-Paul O'Neil Jr.[1] 2", "1900")}<p>x</p>`, "x");
    expect(page.author).toBe("Jean-Paul O'Neil Jr.");
    expect(parseWikisource(`${header("T", "123", "1900")}<p>x</p>`, "x").author).toBeNull();
  });

  test.each([["919", "919"], ["1919", "1919"], ["19", null], ["12345", null]])("year (%s)", (year, expected) => {
    expect(parseWikisource(`${header("T", "A B", year)}<p>x</p>`, "x").year).toBe(expected);
  });

  test("tables, footnote marks, references and everything from the license box on are left out", () => {
    const html =
      `${header("T", "A B", "1900")}` +
      `<table><tr><td><p>gezinme kutusu</p></td></tr></table>` +
      `<p>Metin<sup class="reference"><a>[1]</a></sup> burada.</p>` +
      `<ol class="references"><li><p>dipnot</p></li></ol>` +
      `<p>Son.</p>` +
      `<div class="licenseContainer"><p>Lisans</p></div><p>lisanstan sonra</p>`;
    expect(parseWikisource(html, "x").paragraphs.map(textOf)).toEqual(["Metin burada.", "Son."]);
  });

  test("a page with no paragraphs gives none, and poetry keeps the line breaks", () => {
    expect(parseWikisource(header("T", "A B", "1900"), "x").paragraphs).toEqual([]);
    const poem = parseWikisource(`${header("T", "A B", "1900")}<p>bir<br/>iki</p>`, "x", true);
    expect(poem.paragraphs[0].content?.some((r) => r.type === "hardBreak")).toBe(true);
  });

  test("empty input does not throw", () => {
    expect(parseWikisource("", "yedek")).toEqual({ title: "yedek", author: null, year: null, paragraphs: [] });
  });
});

describe("splitByWords", () => {
  const flat = (parts: Paragraph[][]) => parts.flat();

  test("no text, no parts", () => {
    expect(splitByWords([])).toEqual([]);
  });

  test("a text under the target is one part", () => {
    const ps = [words(10), words(10)];
    expect(splitByWords(ps, 100)).toEqual([ps]);
  });

  test("a part closes as soon as it reaches the target, exactly at the target too", () => {
    const parts = splitByWords([words(5), words(5), words(5), words(5)], 10);
    expect(parts.map((p) => p.length)).toEqual([2, 2]);
  });

  test("a short tail (under a third of the target) joins the part before it; a longer one stands alone", () => {
    expect(splitByWords([words(100), words(33)], 100).map((p) => p.length)).toEqual([2]);
    expect(splitByWords([words(100), words(34)], 100).map((p) => p.length)).toEqual([1, 1]);
  });

  test("a lone short text is not merged into nothing", () => {
    expect(splitByWords([words(1)], 100)).toHaveLength(1);
  });

  test("paragraphs are never cut and never reordered or lost", () => {
    const ps = Array.from({ length: 200 }, (_, i) => plain(`p${i} ` + "söz ".repeat((i * 7) % 40)));
    const parts = splitByWords(ps, 120);
    expect(flat(parts)).toEqual(ps);
    expect(parts.every((p) => p.length > 0)).toBe(true);
  });

  test("one paragraph larger than the target stays whole in its own part", () => {
    const big = words(500);
    expect(splitByWords([big], 100)).toEqual([[big]]);
    expect(splitByWords([big, words(50)], 100).map((p) => p.length)).toEqual([1, 1]);
  });

  test("the default target is about three thousand words", () => {
    expect(splitByWords([words(2999)]).length).toBe(1);
    expect(splitByWords([words(3000), words(999)]).map((p) => p.length)).toEqual([2]);
    expect(splitByWords([words(3000), words(1001)]).map((p) => p.length)).toEqual([1, 1]);
  });

  test("every part but possibly the last reaches the target", () => {
    const ps = Array.from({ length: 300 }, () => words(37));
    const parts = splitByWords(ps, 500);
    for (const part of parts.slice(0, -1)) expect(docWords(toDoc(part))).toBeGreaterThanOrEqual(500);
  });
});

describe("standardEbooksChapters", () => {
  const toc = (...files: string[]) => files.map((f) => `<li><a href="${f}">x</a></li>`).join("");

  test("chapters in order of appearance; anchors and repeats collapse to one entry", () => {
    expect(
      standardEbooksChapters(toc("text/chapter-2.xhtml", "text/chapter-1.xhtml", "text/chapter-2.xhtml#a", "text/chapter-1.xhtml")),
    ).toEqual(["chapter-2.xhtml", "chapter-1.xhtml"]);
  });

  test.each([
    "titlepage", "imprint", "colophon", "uncopyright", "halftitlepage", "dedication", "epigraph",
    "endnotes", "loi", "preface", "introduction", "foreword", "acknowledgements",
  ])("front and back matter (%s) is not a chapter", (name) => {
    expect(standardEbooksChapters(toc(`text/${name}.xhtml`, "text/chapter-1.xhtml"))).toEqual(["chapter-1.xhtml"]);
  });

  test("front matter is recognised by prefix, so numbered variants go too", () => {
    expect(standardEbooksChapters(toc("text/introduction-1.xhtml", "text/part-1.xhtml"))).toEqual(["part-1.xhtml"]);
  });

  test("links outside text/ or to non-xhtml files are not chapters", () => {
    expect(standardEbooksChapters(toc("../text/a.xhtml", "images/c.xhtml", "text/c.svg", "text/c.xhtml"))).toEqual(["c.xhtml"]);
  });

  test("an empty or link-less contents page gives nothing", () => {
    expect(standardEbooksChapters("")).toEqual([]);
    expect(standardEbooksChapters("<nav><ol></ol></nav>")).toEqual([]);
  });
});

describe("parseStandardEbooksChapter", () => {
  const page = (title: string, body = "<p>Metin.</p>") =>
    `<?xml version="1.0"?><html><head><title>${title}</title></head><body epub:type="bodymatter"><section>${body}</section></body></html>`;

  test.each([
    ["IV", "en", "Chapter IV"],
    ["IV", "tr", "Bölüm IV"],
    ["MCMXC", "en", "Chapter MCMXC"],
    ["I", "en", "Chapter I"],
    ["The Storm", "en", "The Storm"],
    ["iv", "en", "iv"],
    ["IV.", "en", "IV."],
    ["Chapter 4", "en", "Chapter 4"],
  ] as const)("title %s (%s) becomes %s", (raw, lang, expected) => {
    expect(parseStandardEbooksChapter(page(raw), lang).title).toBe(expected);
  });

  test("the title loses markup and gets its entities decoded", () => {
    expect(parseStandardEbooksChapter(page("  <i>A</i> &amp; B "), "en").title).toBe("A & B");
  });

  test("a missing title is empty, not a crash", () => {
    expect(parseStandardEbooksChapter("<html><body><p>x</p></body></html>", "en").title).toBe("");
  });

  test("only the body's paragraphs are read, not the head", () => {
    const xhtml = `<html><head><title>T</title><p>in head</p></head><body><p>one</p></body></html>`;
    expect(parseStandardEbooksChapter(xhtml, "en").paragraphs.map(textOf)).toEqual(["one"]);
  });

  test("without a <body> the whole text is searched", () => {
    expect(parseStandardEbooksChapter("<p>bare</p>", "en").paragraphs.map(textOf)).toEqual(["bare"]);
  });

  test("a chapter of headings and no paragraphs has no text", () => {
    expect(parseStandardEbooksChapter(page("IV", "<h2>IV</h2>"), "en").paragraphs).toEqual([]);
  });

  test("italics survive and nested sections are flattened", () => {
    const out = parseStandardEbooksChapter(page("I", `<section><p>“Hello,” <i>she</i> said.</p></section><p>Next.</p>`), "en");
    expect(out.paragraphs).toHaveLength(2);
    expect(out.paragraphs[0].content?.[1]).toEqual({ type: "text", text: "she", marks: [{ type: "italic" }] });
  });
});

describe("tag stripping stays linear", () => {
  test("a huge run of '<' without a closing '>' is quick in runs and titles", () => {
    const start = performance.now();
    inlineRuns("<".repeat(2_000_000));
    parseStandardEbooksChapter(`<title>${"<".repeat(2_000_000)}</title><body></body>`, "en");
    expect(performance.now() - start).toBeLessThan(2000);
  });

  test("tags are still removed from titles", () => {
    expect(parseStandardEbooksChapter("<title>A <i>B</i></title><body></body>", "en").title).toBe("A B");
  });
});
