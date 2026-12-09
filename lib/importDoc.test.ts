import { describe, expect, test } from "vitest";
import { strToU8, zipSync } from "fflate";
import { guessLanguage, guessSplit, parseDocx, parseFile, parseMarkdown, parsePlainText, splitChapters, textOf, type Block, type Parsed } from "./importDoc";

const names = { untitled: "Adsız", opening: "Başlangıç", numbered: (n: number) => `Bölüm ${n}` };

function docx(body: string, styles = "") {
  return zipSync({
    "word/document.xml": strToU8(`<?xml version="1.0"?><w:document xmlns:w="x"><w:body>${body}</w:body></w:document>`),
    "word/styles.xml": strToU8(`<w:styles xmlns:w="x">${styles}</w:styles>`),
  });
}
const p = (text: string, style?: string, rPr = "") =>
  `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ""}<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ""}<w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;

describe("Word", () => {
  test("headings by their style's real name, whatever the language; bold and italic kept", () => {
    const styles =
      `<w:style w:type="paragraph" w:styleId="Balk1"><w:name w:val="heading 1"/></w:style>` +
      `<w:style w:type="paragraph" w:styleId="KonuBal"><w:name w:val="Title"/></w:style>`;
    const parsed = parseDocx(
      docx(
        p("Sisli Liman", "KonuBal") +
          p("Bir", "Balk1") +
          p("Selin &amp; Aras", undefined, "<w:b/>") +
          `<w:p></w:p>` +
          p("İki", "Balk1") +
          p("Sonra", undefined, `<w:i/><w:b w:val="0"/>`),
        styles,
      ),
    );
    expect(parsed.title).toBe("Sisli Liman");
    expect(guessSplit(parsed.blocks)).toBe("h1");
    const chapters = splitChapters(parsed, "h1", names);
    expect(chapters.map((c) => c.title)).toEqual(["Bir", "İki"]);
    const first = JSON.parse(chapters[0].content);
    expect(first.content).toEqual([{ type: "paragraph", content: [{ type: "text", text: "Selin & Aras", marks: [{ type: "bold" }] }] }]);
    expect(JSON.parse(chapters[1].content).content[0].content[0].marks).toEqual([{ type: "italic" }]);
  });

  test("a file that isn't Word says so", () => {
    expect(() => parseDocx(zipSync({ "a.txt": strToU8("x") }))).toThrow("Word");
  });
});

describe("Markdown", () => {
  test("the one top heading is the title; second-level headings make chapters; marks and lists come through", () => {
    const parsed = parseMarkdown(
      ["# Kuzey", "", "Önsöz satırı.", "", "## Sis", "", "Selin **kapıyı** _açtı_.", "devam etti.", "", "- bir", "- iki", "", "## Fener", "", "> alıntı", ""].join("\n"),
    );
    expect(parsed.title).toBe("Kuzey");
    expect(guessSplit(parsed.blocks)).toBe("h2");
    const chapters = splitChapters(parsed, "h2", names);
    expect(chapters.map((c) => c.title)).toEqual(["Başlangıç", "Sis", "Fener"]);
    const sis = JSON.parse(chapters[1].content).content;
    expect(sis[0].content).toEqual([
      { type: "text", text: "Selin " },
      { type: "text", text: "kapıyı", marks: [{ type: "bold" }] },
      { type: "text", text: " " },
      { type: "text", text: "açtı", marks: [{ type: "italic" }] },
      { type: "text", text: ". devam etti." },
    ]);
    expect(sis[1].type).toBe("bulletList");
    expect(JSON.parse(chapters[2].content).content[0].type).toBe("blockquote");
  });
});

describe("plain text", () => {
  test("“Bölüm” lines split it; line breaks inside a paragraph stay", () => {
    const parsed = parsePlainText("BÖLÜM 1\n\nİlk satır\nikinci satır\n\nBölüm İki\n\nSon.");
    expect(guessSplit(parsed.blocks)).toBe("pattern");
    const chapters = splitChapters(parsed, "pattern", names);
    expect(chapters.map((c) => [c.title, c.words])).toEqual([
      ["BÖLÜM 1", 4],
      ["Bölüm İki", 1],
    ]);
    expect(JSON.parse(chapters[0].content).content[0].content[1]).toEqual({ type: "hardBreak" });
  });

  test("with no split it is one chapter", () => {
    const parsed = parsePlainText("Sadece bir metin.");
    expect(splitChapters(parsed, guessSplit(parsed.blocks), names)).toEqual([
      { title: "Adsız", content: expect.any(String), words: 3 },
    ]);
  });
});

describe("language", () => {
  test("Turkish and English are told apart", async () => {
    const { guessLanguage } = await import("./importDoc");
    expect(guessLanguage("Gece yine çöktü şehre, sokaklar boş ve sessiz.")).toBe("tr");
    expect(guessLanguage("The night fell on the city and it was quiet.")).toBe("en");
    expect(guessLanguage("THIS IS THE END OF IT")).toBe("en");
  });
});

const para = (...texts: string[]): Block => ({ type: "paragraph", content: texts.map((text) => ({ type: "text" as const, text })) });
const heading = (level: number, text: string): Block => ({ type: "heading", attrs: { level }, content: [{ type: "text", text }] });
const chaptersOf = (parsed: Parsed, mode: Parameters<typeof splitChapters>[1]) => splitChapters(parsed, mode, names);
const bodyOf = (chapter: { content: string }) => JSON.parse(chapter.content).content as Block[];

describe("Word: structure", () => {
  const styles =
    `<w:style w:type="paragraph" w:styleId="H1"><w:name w:val="heading 1"/></w:style>` +
    `<w:style w:type="paragraph" w:styleId="H2"><w:name w:val="Heading 2"/></w:style>` +
    `<w:style w:type="paragraph" w:styleId="H4"><w:name w:val="heading 4"/></w:style>` +
    `<w:style w:type="paragraph" w:styleId="Outl"><w:name w:val="Custom"/><w:pPr><w:outlineLvl w:val="1"/></w:pPr></w:style>` +
    `<w:style w:type="paragraph" w:styleId="Ttl"><w:name w:val="Title"/></w:style>`;
  const listP = (text: string) => `<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`;

  test("an empty document and one without styles still parse", () => {
    expect(parseDocx(docx(""))).toEqual({ title: null, blocks: [] });
    expect(parseDocx(zipSync({ "word/document.xml": strToU8(`<w:document><w:body>${p("x")}</w:body></w:document>`) })).blocks).toEqual([para("x")]);
  });

  test("a body without <w:body> is read whole; ArrayBuffer and Uint8Array inputs agree", () => {
    const bytes = zipSync({ "word/document.xml": strToU8(p("x")) });
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    expect(parseDocx(buffer)).toEqual(parseDocx(bytes));
    expect(parseDocx(bytes).blocks).toEqual([para("x")]);
  });

  test("bytes that are no zip at all are refused", () => {
    expect(() => parseDocx(new Uint8Array([1, 2, 3, 4, 5]))).toThrow();
    expect(() => parseDocx(new Uint8Array(0))).toThrow();
  });

  test("the first Title is the name, a later one a top heading; empty Title paragraphs are skipped", () => {
    const parsed = parseDocx(docx(p("", "Ttl") + p("Ad", "Ttl") + p("Başka", "Ttl"), styles));
    expect(parsed.title).toBe("Ad");
    expect(parsed.blocks).toEqual([heading(1, "Başka")]);
  });

  test("heading levels: styles by name, outline levels on style and paragraph; deeper than 3 is body text", () => {
    const outline = `<w:p><w:pPr><w:outlineLvl w:val="2"/></w:pPr><w:r><w:t>Üç</w:t></w:r></w:p>`;
    const deep = `<w:p><w:pPr><w:outlineLvl w:val="3"/></w:pPr><w:r><w:t>Dört</w:t></w:r></w:p>`;
    const parsed = parseDocx(docx(p("Bir", "H1") + p("İki", "H2") + p("Gövde", "Outl") + outline + deep + p("Derin", "H4"), styles));
    expect(parsed.blocks).toEqual([heading(1, "Bir"), heading(2, "İki"), heading(2, "Gövde"), heading(3, "Üç"), para("Dört"), para("Derin")]);
  });

  test("list paragraphs group into one list; any other paragraph ends it; empty items are dropped", () => {
    const parsed = parseDocx(docx(listP("a") + listP("b") + listP("") + p("araya") + listP("c")));
    expect(parsed.blocks.map((b) => b.type)).toEqual(["bulletList", "paragraph", "bulletList"]);
    const first = parsed.blocks[0];
    expect(first.type === "bulletList" && first.content.map((li) => textOf(li.content[0]))).toEqual(["a", "b"]);
    // A list at the very end is flushed too.
    expect(parseDocx(docx(listP("son"))).blocks.map((b) => b.type)).toEqual(["bulletList"]);
  });

  test("empty paragraphs are spacing and self-closing ones don't swallow the next", () => {
    const parsed = parseDocx(docx(`<w:p/>` + p("bir") + `<w:p></w:p>` + p("iki") + `<w:p><w:r><w:t xml:space="preserve">   </w:t></w:r></w:p>`));
    expect(parsed.blocks).toEqual([para("bir"), para("iki")]);
  });

  test("runs: tabs become spaces, breaks hard breaks, page breaks vanish, non-breaking hyphens hyphens; same-mark runs merge", () => {
    const run = (inner: string, rPr = "") => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ""}${inner}</w:r>`;
    const body = `<w:p>${run("<w:t>a</w:t><w:tab/><w:t>b</w:t>")}${run("<w:br/>")}${run(`<w:br w:type="page"/>`)}${run("<w:t>c</w:t><w:noBreakHyphen/><w:t>d</w:t>")}${run("<w:t>e</w:t>", "<w:b/>")}${run("<w:t>f</w:t>", "<w:b/>")}</w:p>`;
    const [block] = parseDocx(docx(body)).blocks;
    expect(block).toEqual({
      type: "paragraph",
      content: [
        { type: "text", text: "a b" },
        { type: "hardBreak" },
        { type: "text", text: "c-d" },
        { type: "text", text: "ef", marks: [{ type: "bold" }] },
      ],
    });
  });

  test.each([
    [`<w:b/>`, [{ type: "bold" }]],
    [`<w:b w:val="1"/>`, [{ type: "bold" }]],
    [`<w:b w:val="true"/>`, [{ type: "bold" }]],
    [`<w:b w:val="0"/>`, undefined],
    [`<w:b w:val="false"/>`, undefined],
    [`<w:bCs/><w:iCs/>`, undefined],
    [`<w:u w:val="single"/>`, [{ type: "underline" }]],
    [`<w:u w:val="none"/>`, undefined],
    [`<w:strike/>`, [{ type: "strike" }]],
    [`<w:b/><w:i/><w:u w:val="single"/><w:strike/>`, [{ type: "bold" }, { type: "italic" }, { type: "underline" }, { type: "strike" }]],
  ])("run properties %s", (rPr, marks) => {
    const [block] = parseDocx(docx(p("x", undefined, rPr))).blocks;
    expect(block).toEqual({ type: "paragraph", content: [{ type: "text", text: "x", ...(marks ? { marks } : {}) }] });
  });

  test("XML entities decode once; a reference outside Unicode is kept, not a crash", () => {
    const parsed = parseDocx(docx(p("&lt;b&gt; &quot;q&quot; &apos;a&apos; &#65;&#x42; &amp;lt; &#128512; İğ") + p("&#99999999999; &#xD800; &#x110000; ok")));
    expect(textOf(parsed.blocks[0])).toBe(`<b> "q" 'a' AB &lt; 😀 İğ`);
    expect(textOf(parsed.blocks[1])).toBe("&#99999999999; &#xD800; &#x110000; ok");
  });

  test("a huge document keeps every paragraph", () => {
    const body = Array.from({ length: 20000 }, (_, i) => p(`satır ${i}`)).join("");
    const { blocks } = parseDocx(docx(body));
    expect(blocks).toHaveLength(20000);
    expect(textOf(blocks[19999])).toBe("satır 19999");
  });
});

describe("Markdown: blocks", () => {
  const blocks = (source: string) => parseMarkdown(source).blocks;

  test.each([["#" + " ".repeat(1)], ["#   "], ["###\t"], ["## "], ["a\n# \nb"], ["> \n# "], ["- \n# "]])("a heading marker with no text (%j) neither hangs nor loses the other lines", (source) => {
    expect(() => parseMarkdown(source)).not.toThrow();
  });

  test("a heading marker with no text is body text, its neighbours stay", () => {
    expect(blocks("önce\n\n# \n\nsonra").map(textOf)).toEqual(["önce", "#", "sonra"]);
  });

  test.each([
    ["# Bir", 1],
    ["## Bir", 2],
    ["### Bir", 3],
    ["#### Bir", 3],
    ["###### Bir", 3],
  ])("%s is a level %i heading", (source, level) => {
    // After some text, so it is not taken for the writing's name.
    expect(blocks(`giriş\n\n${source}`)[1]).toEqual(heading(level, "Bir"));
  });

  test("closing hashes and surrounding spaces are dropped; no space after # means no heading; seven hashes is text", () => {
    expect(blocks("## Sis ##")).toEqual([heading(2, "Sis")]);
    expect(blocks("##   Sis   ")).toEqual([heading(2, "Sis")]);
    expect(blocks("#etiket")[0].type).toBe("paragraph");
    expect(blocks("####### yedi")[0].type).toBe("paragraph");
  });

  test("Setext headings: === underlines a top heading", () => {
    expect(blocks("giriş\n\nBaşlık\n=====\n\nmetin")).toEqual([para("giriş"), heading(1, "Başlık"), para("metin")]);
    expect(parseMarkdown("Başlık\n=====\n\nmetin").title).toBe("Başlık");
  });

  test.each([["---"], ["***"], ["___"], ["- - -"], ["* * *"], ["_ _ _ _"]])("%s is a horizontal rule", (rule) => {
    expect(blocks(`a\n\n${rule}\n\nb`).map((b) => b.type)).toEqual(["paragraph", "horizontalRule", "paragraph"]);
  });

  test.each([["- a\n- b"], ["* a\n* b"], ["+ a\n+ b"], ["1. a\n2. b"], ["1) a\n2) b"], ["  - a\n  - b"]])("list %j has two items", (source) => {
    const [list] = blocks(source);
    expect(list.type === "bulletList" && list.content.map((li) => textOf(li.content[0]))).toEqual(["a", "b"]);
  });

  test("a dash with no space after it is not a list", () => {
    expect(blocks("-a")[0].type).toBe("paragraph");
    expect(blocks("2024. yıl")[0].type).toBe("bulletList");
  });

  test("quotes: markers stripped, nested quotes nest, a quoted heading stays a heading", () => {
    const [q] = blocks("> bir\n>\n> > iç\n> # Başlık");
    expect(q.type).toBe("blockquote");
    const inner = q.type === "blockquote" ? q.content : [];
    expect(inner.map((b) => b.type)).toEqual(["paragraph", "blockquote", "heading"]);
  });

  test("a quote right after a paragraph line, and a heading right after one, start their own blocks", () => {
    expect(blocks("satır\n> alıntı").map((b) => b.type)).toEqual(["paragraph", "blockquote"]);
    expect(blocks("satır\n## Alt").map((b) => b.type)).toEqual(["paragraph", "heading"]);
  });

  test("a single top heading at the start is the title; two of them, or one later, are not", () => {
    expect(parseMarkdown("# Ad\n\nmetin").title).toBe("Ad");
    expect(parseMarkdown("# Ad\n\nmetin").blocks).toEqual([para("metin")]);
    const two = parseMarkdown("# Bir\n\nx\n\n# İki");
    expect(two.title).toBeNull();
    expect(two.blocks).toHaveLength(3);
    expect(parseMarkdown("giriş\n\n# Ad").title).toBeNull();
    expect(parseMarkdown("## Ad").title).toBeNull();
  });

  test("CRLF, lone CR and LF read the same", () => {
    const lf = "# A\n\nbir\niki\n\n- x\n- y";
    expect(parseMarkdown(lf.replace(/\n/g, "\r\n"))).toEqual(parseMarkdown(lf));
    expect(parseMarkdown(lf.replace(/\n/g, "\r"))).toEqual(parseMarkdown(lf));
  });

  test("empty and blank sources have no blocks", () => {
    for (const source of ["", "\n", "   \n\t\n  ", "\n\n\n"]) expect(parseMarkdown(source)).toEqual({ title: null, blocks: [] });
  });

  test("a soft wrap joins with a space, two trailing spaces or a backslash keep the break", () => {
    expect(blocks("bir\niki")).toEqual([{ type: "paragraph", content: [{ type: "text", text: "bir iki" }] }]);
    expect(blocks("bir  \niki")[0]).toEqual({ type: "paragraph", content: [{ type: "text", text: "bir" }, { type: "hardBreak" }, { type: "text", text: "iki" }] });
    expect(blocks("bir\\\niki")[0]).toEqual({ type: "paragraph", content: [{ type: "text", text: "bir" }, { type: "hardBreak" }, { type: "text", text: "iki" }] });
  });
});

describe("Markdown: inline", () => {
  const inlines = (source: string) => {
    const [block] = parseMarkdown(source).blocks;
    return block.type === "paragraph" ? block.content : [];
  };
  const marked = (text: string, ...types: string[]) => ({ type: "text", text, marks: types.map((type) => ({ type })) });

  test.each([
    ["**kalın**", [marked("kalın", "bold")]],
    ["__kalın__", [marked("kalın", "bold")]],
    ["*eğik*", [marked("eğik", "italic")]],
    ["_eğik_", [marked("eğik", "italic")]],
    ["~~üstü~~", [marked("üstü", "strike")]],
    ["**_ikisi_**", [marked("ikisi", "italic", "bold")]],
    ["***ikisi***", [marked("ikisi", "italic", "bold")]],
  ])("%s", (source, expected) => {
    expect(inlines(source)).toEqual(expected);
  });

  test("unmatched or spaced markers stay literal", () => {
    expect(inlines("2 * 3 * 4")).toEqual([{ type: "text", text: "2 * 3 * 4" }]);
    expect(inlines("yarım **kalın")).toEqual([{ type: "text", text: "yarım **kalın" }]);
    expect(inlines("tek * yıldız")).toEqual([{ type: "text", text: "tek * yıldız" }]);
  });

  test("Turkish letters inside marks keep their case exactly", () => {
    expect(inlines("**İĞNE** ve _ığdır_")).toEqual([marked("İĞNE", "bold"), { type: "text", text: " ve " }, marked("ığdır", "italic")]);
  });

  test("a very long line with many markers stays fast and keeps every word", () => {
    const source = Array.from({ length: 5000 }, (_, i) => `**k${i}** düz`).join(" ");
    const content = inlines(source) ?? [];
    expect(content.filter((n) => n.type === "text" && n.marks).length).toBe(5000);
    expect(textOf({ type: "paragraph", content })).toBe(Array.from({ length: 5000 }, (_, i) => `k${i} düz`).join(" "));
  });
});

describe("plain text: edge inputs", () => {
  test("empty, blank and whitespace-only sources have no blocks", () => {
    for (const source of ["", "\n\n\n", "  \n \t \n   "]) expect(parsePlainText(source)).toEqual({ title: null, blocks: [] });
  });

  test("CRLF and CR read like LF; paragraphs part on blank lines (even ones holding spaces); rows are trimmed", () => {
    const lf = "  bir  \n  iki\n \n\n\nüç\t";
    const expected = parsePlainText(lf);
    expect(expected.blocks.map(textOf)).toEqual(["bir\niki", "üç"]);
    expect(parsePlainText(lf.replace(/\n/g, "\r\n"))).toEqual(expected);
    expect(parsePlainText(lf.replace(/\n/g, "\r"))).toEqual(expected);
  });

  test("markdown syntax is not interpreted", () => {
    const { blocks } = parsePlainText("# not a heading\n\n**not bold**");
    expect(blocks.map(textOf)).toEqual(["# not a heading", "**not bold**"]);
    expect(blocks.every((b) => b.type === "paragraph")).toBe(true);
  });

  test("unicode and a huge source keep every paragraph", () => {
    const source = Array.from({ length: 20000 }, (_, i) => `İğ ${i} 😀`).join("\n\n");
    const { blocks } = parsePlainText(source);
    expect(blocks).toHaveLength(20000);
    expect(textOf(blocks[12345])).toBe("İğ 12345 😀");
  });
});

describe("chapter patterns", () => {
  const line = (text: string): Parsed => ({ title: null, blocks: [para(text), para("metin"), para(text), para("metin")] });
  const splits = (text: string) => guessSplit(line(text).blocks) === "pattern";

  test.each([
    "Bölüm 3",
    "BÖLÜM ÜÇ",
    "Bölüm İki",
    "BÖLÜM IŞIK",
    "Kısım 2",
    "Chapter IV",
    "CHAPTER 12",
    "Part 2",
    "Book One",
    "Bölüm 1: Giriş",
    "Bölüm 1 - Sis",
    "Chapter 3. The Sea",
    "Bölüm 7 — Final",
    "3.",
    "3",
    "123.",
    "III",
    "iv.",
    "  Bölüm 4  ",
  ])("%j starts a chapter", (text) => {
    expect(splits(text)).toBe(true);
  });

  test.each(["Bölüm", "Bir gün", "Chapter", "1234", "1234.", "bölüm 3 yarın", "Bölüm3", "Kitap 2", "12 Mart", "", "   ", "😀", "Bölüm 1: " + "x".repeat(60)])(
    "%j does not",
    (text) => {
      expect(splits(text)).toBe(false);
    },
  );

  test("the line may be 60 characters long and no more", () => {
    const at = (n: number) => "Bölüm 1:" + "x".repeat(n - "Bölüm 1:".length);
    expect(splits(at(60))).toBe(true);
    expect(splits(at(61))).toBe(false);
  });

  test("only headings and paragraphs can start a chapter, not list items or quotes", () => {
    const blocks: Block[] = [
      { type: "blockquote", content: [para("Bölüm 1")] },
      { type: "bulletList", content: [{ type: "listItem", content: [para("Bölüm 2")] }] },
      { type: "horizontalRule" },
    ];
    expect(guessSplit(blocks)).toBe("none");
  });
});

describe("guessSplit", () => {
  test("needs two splits at a level, and prefers h1 over h2 over patterns", () => {
    expect(guessSplit([])).toBe("none");
    expect(guessSplit([heading(1, "A"), para("x")])).toBe("none");
    expect(guessSplit([heading(1, "A"), heading(1, "B")])).toBe("h1");
    expect(guessSplit([heading(1, "A"), heading(2, "B"), heading(2, "C")])).toBe("h2");
    expect(guessSplit([heading(2, "A"), heading(3, "B"), heading(2, "C")])).toBe("h2");
    expect(guessSplit([heading(3, "A"), heading(3, "B")])).toBe("none");
    expect(guessSplit([heading(1, "A"), para("Bölüm 1"), para("Bölüm 2")])).toBe("pattern");
  });
});

describe("splitChapters", () => {
  test("nothing to split gives no chapters in every mode", () => {
    for (const mode of ["h1", "h2", "pattern", "none"] as const) expect(chaptersOf({ title: "Ad", blocks: [] }, mode)).toEqual([]);
  });

  test("none: one chapter named after the writing, or the untitled name", () => {
    expect(chaptersOf({ title: "Sisli Liman", blocks: [heading(1, "A"), para("a b c")] }, "none").map((c) => [c.title, c.words])).toEqual([["Sisli Liman", 4]]);
    expect(chaptersOf({ title: null, blocks: [para("x")] }, "none")[0].title).toBe("Adsız");
  });

  test("a mode with no heading of its kind is one numbered chapter", () => {
    expect(chaptersOf({ title: "Ad", blocks: [para("x"), para("y")] }, "h1").map((c) => c.title)).toEqual(["Bölüm 1"]);
  });

  test("h2 splits on level 1 and 2 headings; level 3 stays inside", () => {
    const parsed: Parsed = { title: null, blocks: [heading(1, "Bir"), para("a"), heading(3, "alt"), para("b"), heading(2, "İki"), para("c")] };
    const chapters = chaptersOf(parsed, "h2");
    expect(chapters.map((c) => c.title)).toEqual(["Bir", "İki"]);
    expect(bodyOf(chapters[0]).map((b) => b.type)).toEqual(["paragraph", "heading", "paragraph"]);
  });

  test("text before the first heading is an opening; with nothing before it there is none", () => {
    const parsed: Parsed = { title: null, blocks: [para("motto"), heading(1, "Bir"), para("a"), heading(1, "İki"), para("b")] };
    expect(chaptersOf(parsed, "h1").map((c) => c.title)).toEqual(["Başlangıç", "Bir", "İki"]);
    expect(chaptersOf({ title: null, blocks: parsed.blocks.slice(1) }, "h1").map((c) => c.title)).toEqual(["Bir", "İki"]);
  });

  test("a heading with no text after it is an empty chapter with one empty paragraph", () => {
    const [only, last] = chaptersOf({ title: null, blocks: [heading(1, "Boş"), heading(1, "Sonuncu")] }, "h1");
    expect(only).toEqual({ title: "Boş", content: JSON.stringify({ type: "doc", content: [{ type: "paragraph" }] }), words: 0 });
    expect(last.title).toBe("Sonuncu");
  });

  test("the chapter's name is its heading, trimmed, with the Turkish letters untouched", () => {
    const [c] = chaptersOf({ title: null, blocks: [heading(1, "  İSTANBUL ığdır  "), para("x")] }, "h1");
    expect(c.title).toBe("İSTANBUL ığdır");
  });

  test("word counts: whitespace-separated, unicode spaces count as spaces, blocks joined by a space", () => {
    const [c] = chaptersOf({ title: null, blocks: [para("bir\u00a0iki"), para("üç"), { type: "bulletList", content: [{ type: "listItem", content: [para("dört beş")] }] }] }, "none");
    expect(c.words).toBe(5);
    // A source of only blanks has no chapter to offer.
    expect(chaptersOf({ title: null, blocks: [para("   ")] }, "none")).toEqual([]);
  });

  test("invariants over many shapes: no text lost, none repeated, every chapter a valid document", () => {
    const pool: Block[] = [
      heading(1, "Bir"), heading(2, "İki"), heading(3, "Üç"), para("Bölüm 2"), para("III"), para("düz metin burada"),
      para("ğ ı İ"), { type: "horizontalRule" }, para(""), para("x"),
    ];
    let seed = 11;
    const next = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff);
    for (let n = 0; n < 200; n++) {
      const blocks = Array.from({ length: next() % 12 }, () => pool[next() % pool.length]);
      const parsed: Parsed = { title: "T", blocks };
      for (const mode of ["h1", "h2", "pattern", "none"] as const) {
        const chapters = chaptersOf(parsed, mode);
        const hasText = (b: Block) => textOf(b).trim() !== "";
        const kept = chapters.flatMap(bodyOf).filter(hasText);
        const splitters = chapters.length;
        // Every body block of every chapter comes from the input, in order.
        const flat = blocks.filter((b) => !(mode === "h1" && b.type === "heading" && b.attrs.level === 1) && !(mode === "h2" && b.type === "heading" && b.attrs.level <= 2));
        const body = mode === "pattern" ? flat.filter((b) => !(b.type === "paragraph" && /^(?:bölüm 2|iii)$/i.test(textOf(b)))) : flat;
        const expectedBody = body.filter(hasText);
        expect(kept, `${mode} ${JSON.stringify(blocks)}`).toEqual(expectedBody);
        for (const chapter of chapters) {
          expect(chapter.title.length).toBeGreaterThan(0);
          expect(bodyOf(chapter).length).toBeGreaterThan(0);
        }
        expect(splitters).toBeLessThanOrEqual(blocks.length + 1);
      }
    }
  });
});

describe("parseFile", () => {
  const file = (name: string, content: BlobPart) => new File([content], name);

  test.each([
    ["roman.md"], ["ROMAN.MD"], ["roman.markdown"],
  ])("%s is Markdown", async (name) => {
    expect((await parseFile(file(name, "# Ad\n\nmetin"))).title).toBe("Ad");
  });

  test("a .txt is plain text, whatever the case", async () => {
    const parsed = await parseFile(file("NOT.TXT", "# not heading"));
    expect(parsed.title).toBeNull();
    expect(parsed.blocks.map(textOf)).toEqual(["# not heading"]);
  });

  test("a .docx is read as Word", async () => {
    const parsed = await parseFile(file("Roman.DOCX", docx(p("merhaba"))));
    expect(parsed.blocks.map(textOf)).toEqual(["merhaba"]);
  });

  test("a .docx that is not Word says so", async () => {
    await expect(parseFile(file("x.docx", zipSync({ "a.txt": strToU8("x") })))).rejects.toThrow("Word");
  });

  test.each([["roman.doc"], ["roman.pdf"], ["roman"], ["roman.txt.exe"], [".md.bak"], ["epub"]])("%s is refused with a message that names what is accepted", async (name) => {
    await expect(parseFile(file(name, "x"))).rejects.toThrow(/\.docx.*\.md.*\.txt/);
  });

  test("UTF-8 Turkish text round-trips; a BOM is not part of the text; bad bytes don't throw", async () => {
    const text = "# İstanbul\n\nığdır ĞÜŞİÖÇ 😀";
    const utf8 = new TextEncoder().encode(text);
    expect(await parseFile(file("a.md", utf8))).toEqual(parseMarkdown(text));
    const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8]);
    expect((await parseFile(file("a.md", withBom))).title).toBe("İstanbul");
    const broken = await parseFile(file("a.txt", new Uint8Array([0x61, 0xff, 0xfe, 0x62])));
    expect(textOf(broken.blocks[0])).toBe("a\uFFFD\uFFFDb");
  });

  test("an empty file parses to nothing", async () => {
    expect(await parseFile(file("a.txt", ""))).toEqual({ title: null, blocks: [] });
    expect(await parseFile(file("a.md", ""))).toEqual({ title: null, blocks: [] });
  });
});

describe("guessLanguage: boundaries", () => {
  test.each([
    ["", "en"],
    ["   ", "en"],
    ["12345 !?", "en"],
    ["Merhaba dünya", "tr"],
    ["ğ", "tr"],
    ["İ", "en"],
    ["bu bir deneme", "tr"],
    ["the and of to is you that", "en"],
  ] as const)("%j is %s", (text, lang) => {
    expect(guessLanguage(text)).toBe(lang);
  });

  test("only the first 20000 characters are read", () => {
    const english = "the and of to is you that it was for ".repeat(600);
    expect(english.length).toBeGreaterThan(20000);
    expect(guessLanguage(english + "çöğüş ".repeat(100_000))).toBe("en");
    expect(guessLanguage("çöğüş ".repeat(100_000) + english)).toBe("tr");
  });

  test("a Turkish capital İ and dotless ı count as Turkish, an English I does not mislead short English", () => {
    expect(guessLanguage("IŞIK ĞÜŞ")).toBe("tr");
    expect(guessLanguage("I think it is the best of it")).toBe("en");
  });
});
