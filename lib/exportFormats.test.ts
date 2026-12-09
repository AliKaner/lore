// @vitest-environment node
import { afterEach, describe, expect, test, vi } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { chapterHeading, chaptersIn, download, parse, poemStanzas, slugify, toDocx, toMarkdown, type ExportData, type Node } from "./exportFormats";
import { xmlProblem } from "./xmlCheck.testutil";

const chapter = (
  title: string,
  content: object,
  extra: Partial<ExportData["chapters"][number]> = {},
): ExportData["chapters"][number] => ({
  _id: title as never,
  title,
  content: JSON.stringify(content),
  status: "published",
  depth: 0,
  onMainLine: true,
  byOwner: true,
  ...extra,
});

const data: ExportData = {
  book: {
    _id: "b" as never,
    title: "Kuzey Limanı",
    description: "Sisli bir liman kenti",
    kind: "book",
    visibility: "private",
    createdAt: 0,
    language: "tr",
    author: "yazar",
    coverUrl: null,
  },
  chapters: [
    chapter("Sis", {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Sabah" }] },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Selin " },
            { type: "text", text: "bekliyordu", marks: [{ type: "bold" }] },
            { type: "text", text: " ve " },
            {
              type: "text",
              text: "tekne dönmedi",
              marks: [{ type: "authorNote", attrs: { note: "tekne batmadı" } }],
            },
          ],
        },
        { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "Rüzgâr döndü." }] }] },
        {
          type: "bulletList",
          content: [
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "harita" }] }] },
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "pusula" }] }] },
          ],
        },
      ],
    }),
    chapter(
      "Başka yol",
      { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Dal metni" }] }] },
      { onMainLine: false, depth: 1, status: "draft" },
    ),
  ],
};

describe("markdown export", () => {
  test("keeps structure and formatting, main line only by default", () => {
    const md = toMarkdown(data, { scope: "main", includeNotes: false });
    expect(md).toContain("# Kuzey Limanı");
    expect(md).toContain("## Sis");
    expect(md).toContain("### Sabah");
    expect(md).toContain("Selin **bekliyordu** ve tekne dönmedi");
    expect(md).toContain("> Rüzgâr döndü.");
    expect(md).toContain("- harita\n- pusula");
    expect(md).not.toContain("Başka yol");
    expect(md).not.toContain("tekne batmadı");
  });

  test("the backup adds branches, drafts and notes as footnotes", () => {
    const md = toMarkdown(data, { scope: "all", includeNotes: true });
    expect(md).toContain("tekne dönmedi[^1]");
    expect(md).toContain("[^1]: Not: tekne batmadı");
    expect(md).toContain("## Dal · Başka yol (taslak)");
  });
});

describe("markdown titles", () => {
  test("stay on one line and keep Markdown syntax literal", () => {
    const book = {
      ...data,
      book: { ...data.book, title: "Kış\n# Sahte başlık" },
      chapters: [chapter("Bölüm *bir*\r\n- madde [x](y) _z_ <b>", { type: "doc", content: [] })],
    };
    const md = toMarkdown(book, { scope: "main", includeNotes: false });
    expect(md).toContain("# Kış \\# Sahte başlık\n");
    expect(md).toContain("## Bölüm \\*bir\\* - madde \\[x\\](y) \\_z\\_ \\<b\\>\n");
    // No title line break leaves a line that begins a block of its own.
    expect(md.split("\n").filter((line) => line.startsWith("# ") || line.startsWith("- "))).toEqual(["# Kış \\# Sahte başlık"]);
  });
});

describe("a poem block", () => {
  const line = (text: string): Node => ({ type: "paragraph", content: text ? [{ type: "text", text }] : undefined });
  const poem: Node = {
    type: "poem",
    content: [line("Bir kara gece"), line("Yine bir hece"), line(""), line("Gönlüm yine yandı"), line("Ateşe kandı")],
  };

  test("is stanzas of lines", () => {
    const stanzas = poemStanzas(poem);
    expect(stanzas).toHaveLength(2);
    expect(stanzas[0].map((n) => n.type)).toEqual(["text", "hardBreak", "text"]);
    expect(stanzas[1].filter((n) => n.type === "hardBreak")).toHaveLength(1);
    // A hard break inside a paragraph is a line end too; blank lines never end a stanza with a break.
    const broken: Node = { type: "poem", content: [{ type: "paragraph", content: [{ type: "text", text: "bir" }, { type: "hardBreak" }, { type: "text", text: "iki" }] }, line("   "), line("üç")] };
    expect(poemStanzas(broken).map((s) => s.map((n) => n.type))).toEqual([["text", "hardBreak", "text"], ["text"]]);
  });

  test("keeps its lines and stanzas in Markdown", () => {
    const book = { ...data, chapters: [chapter("Şiir", { type: "doc", content: [line("Önce"), poem, line("Sonra")] })] };
    const md = toMarkdown(book, { scope: "main", includeNotes: false });
    expect(md).toContain("Bir kara gece  \nYine bir hece\n\nGönlüm yine yandı  \nAteşe kandı\n");
    expect(md.indexOf("Önce")).toBeLessThan(md.indexOf("Bir kara gece"));
    expect(md.indexOf("Ateşe kandı")).toBeLessThan(md.indexOf("Sonra"));
  });

  test("is in the Word file too", async () => {
    const book = { ...data, chapters: [chapter("Şiir", { type: "doc", content: [poem] })] };
    const files = unzipSync(new Uint8Array(await (await toDocx(book, "main")).arrayBuffer()));
    const xml = strFromU8(files["word/document.xml"]);
    expect(xml).toContain("Bir kara gece");
    expect(xml).toContain("Ateşe kandı");
    expect(xml).toContain("<w:br/>");
  });
});

describe("word export", () => {
  test("produces a real .docx with the text in it", async () => {
    const blob = await toDocx(data, "main");
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    const xml = strFromU8(files["word/document.xml"]);
    expect(xml).toContain("Kuzey Limanı");
    expect(xml).toContain("bekliyordu");
    expect(xml).toContain("Rüzgâr döndü.");
    expect(xml).not.toContain("tekne batmadı");
    expect(xml).not.toContain("Dal metni");
  });
});

test("file names are readable ASCII", () => {
  expect(slugify("Kuzey Limanı: Şişli Günler!")).toBe("kuzey-limani-sisli-gunler");
  expect(slugify("???")).toBe("yazi");
});

const docOf = (...content: unknown[]) => ({ type: "doc", content });
const textNode = (text: string, ...marks: string[]) => ({ type: "text", text, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });
const paragraph = (...content: unknown[]) => ({ type: "paragraph", content });
const withChapters = (chapters: ExportData["chapters"], book: Partial<ExportData["book"]> = {}): ExportData => ({
  book: { ...data.book, ...book },
  chapters,
});
const md = (book: ExportData, scope: "main" | "all" = "main", includeNotes = false) => toMarkdown(book, { scope, includeNotes });

afterEach(() => vi.unstubAllGlobals());

describe("parse", () => {
  test("JSON documents come back as they are", () => {
    const doc = docOf(paragraph(textNode("a")));
    expect(parse(JSON.stringify(doc))).toEqual(doc);
  });

  test("old HTML chapters become one paragraph per block, tags dropped, entities decoded once", () => {
    const parsed = parse("<h2>Başlık</h2><p>Kuzey &amp; Güney</p><ul><li>bir</li><li>iki</li></ul><p>a<br/>b<BR>c</p><p>&lt;b&gt; &amp;amp; &nbsp;x</p>");
    expect((parsed.content ?? []).map((p) => p.content?.[0].text)).toEqual(["Başlık", "Kuzey & Güney", "bir", "iki", "a", "b", "c", "<b> &amp;  x"]);
  });

  test.each([["null"], ["42"], ['"just a string"'], ["true"]])("valid JSON that is no document (%s) is kept as text, not a crash", (raw) => {
    const parsed = parse(raw);
    expect(parsed.type).toBe("doc");
    expect(parsed.content).toHaveLength(1);
  });

  test.each([[""], ["   "], ["<p></p>"], ["{broken"]])("%j never throws and yields a doc", (raw) => {
    expect(parse(raw).type).toBeDefined();
  });

  test("an empty string is an empty document", () => {
    expect(parse("")).toEqual({ type: "doc", content: [] });
    expect(parse("<p> </p><p></p>")).toEqual({ type: "doc", content: [] });
  });
});

describe("chapter selection and headings", () => {
  const mixed = withChapters([
    chapter("A", {}),
    chapter("B", {}, { onMainLine: false }),
    chapter("C", {}, { status: "draft" }),
  ]);

  test("main keeps only the main line, all keeps everything in order", () => {
    expect(chaptersIn(mixed, "main").map((c) => c.title)).toEqual(["A", "C"]);
    expect(chaptersIn(mixed, "all").map((c) => c.title)).toEqual(["A", "B", "C"]);
    expect(chaptersIn(withChapters([]), "all")).toEqual([]);
  });

  test.each([
    [{ onMainLine: true, status: "published" }, "T"],
    [{ onMainLine: false, status: "published" }, "Dal · T"],
    [{ onMainLine: true, status: "draft" }, "T (taslak)"],
    [{ onMainLine: false, status: "draft" }, "Dal · T (taslak)"],
  ] as const)("heading for %j", (extra, expected) => {
    expect(chapterHeading(chapter("T", {}, extra))).toBe(expected);
  });
});

describe("markdown structure", () => {
  const one = (...content: unknown[]) => withChapters([chapter("K", docOf(...content))]);

  test.each([
    [1, "##"],
    [2, "###"],
    [3, "####"],
    [5, "######"],
    [6, "######"],
    [40, "######"],
  ])("a level %i heading is %s (never past six, below the chapter's own ##)", (level, hashes) => {
    const out = md(one({ type: "heading", attrs: { level }, content: [textNode("Alt")] }));
    expect(out).toContain(`\n${hashes} Alt\n`);
  });

  test("a heading without a level counts as level 2", () => {
    expect(md(one({ type: "heading", content: [textNode("Alt")] }))).toContain("\n### Alt\n");
  });

  test("marks: code, bold, italic and strike nest; hard breaks keep the line", () => {
    const out = md(one(paragraph(textNode("x", "code", "bold", "italic", "strike"), { type: "hardBreak" }, textNode("y"))));
    expect(out).toContain("~~_**`x`**_~~  \ny\n");
  });

  test("ordered lists number from 1, nested blocks stay inside their item", () => {
    const item = (...c: unknown[]) => ({ type: "listItem", content: c });
    const out = md(one({ type: "orderedList", content: [item(paragraph(textNode("a")), paragraph(textNode("a2"))), item(paragraph(textNode("b")))] }));
    expect(out).toContain("1. a\n   a2\n2. b\n");
  });

  test("quotes nest with one > per level, blank lines inside stay quoted", () => {
    const out = md(one({ type: "blockquote", content: [paragraph(textNode("a")), { type: "blockquote", content: [paragraph(textNode("b"))] }] }));
    expect(out).toContain("> a\n>\n> > b\n");
  });

  test("a horizontal rule and unknown wrappers' children come through", () => {
    const out = md(one({ type: "horizontalRule" }, { type: "wrapper", content: [paragraph(textNode("içerde"))] }));
    expect(out).toContain("\n---\n");
    expect(out).toContain("içerde");
  });

  test("the output has no run of 3+ newlines, no trailing blank lines, ends in exactly one newline", () => {
    const out = md(one(paragraph(), paragraph(), paragraph(textNode("x")), paragraph(), paragraph()), "all");
    expect(out).not.toMatch(/\n{3,}/);
    expect(out).toMatch(/[^\n]\n$/);
  });

  test("an empty book is just its title and kind", () => {
    expect(md(withChapters([], { description: undefined }))).toBe("# Kuzey Limanı\n\n_Kitap_\n");
  });

  test("description follows the kind line; an unknown kind has no kind line", () => {
    expect(md(withChapters([]))).toBe("# Kuzey Limanı\n\n_Kitap_\n\nSisli bir liman kenti\n");
    expect(md(withChapters([], { kind: "nope" as never, description: undefined }))).toBe("# Kuzey Limanı\n");
  });

  test.each([
    ["story", "Öykü"],
    ["poetry", "Şiir"],
    ["diary", "Günlük"],
  ])("kind %s is labelled %s", (kind, label) => {
    expect(md(withChapters([], { kind: kind as never }))).toContain(`\n_${label}_\n`);
  });

  test("footnotes number per chapter, in reading order; notes off leaves the plain words", () => {
    const note = (t: string, n: string) => ({ type: "text", text: t, marks: [{ type: "authorNote", attrs: { note: n } }] });
    const book = withChapters([
      chapter("Bir", docOf(paragraph(note("a", "n1"), textNode(" "), note("b", "n2")))),
      chapter("İki", docOf(paragraph(note("c", "n3")))),
    ]);
    const out = md(book, "main", true);
    expect(out).toContain("a[^1] b[^2]");
    expect(out).toContain("[^1]: Not: n1\n[^2]: Not: n2");
    expect(out).toContain("c[^1]");
    expect(out).toContain("[^1]: Not: n3");
    expect(md(book, "main", false)).not.toContain("[^");
    expect(md(book, "main", false)).not.toContain("n1");
  });

  test("an author note without text still numbers; chapters whose JSON is not a document do not crash", () => {
    const book = withChapters([chapter("n", {}), { ...chapter("x", {}), content: "null" }]);
    expect(() => md(book)).not.toThrow();
    expect(md(book)).toContain("## x\n\nnull\n");
  });

  test("Turkish text, İ/ı/ğ and emoji pass through unchanged", () => {
    const t = "İstanbul ığdır ĞÜŞİÖÇ 😀 ǅ";
    expect(md(one(paragraph(textNode(t))))).toContain(`\n${t}\n`);
  });

  test("a huge chapter exports every paragraph", () => {
    const paragraphs = Array.from({ length: 5000 }, (_, i) => paragraph(textNode(`p${i}`)));
    const out = md(one(...paragraphs));
    expect(out.match(/^p\d+$/gm)).toHaveLength(5000);
  });
});

describe("slugify (file names)", () => {
  test.each([
    ["İstanbul", "istanbul"],
    ["IĞDIR", "igdir"],
    ["ığdır", "igdir"],
    ["Çağlar Şükrü Öztürk", "caglar-sukru-ozturk"],
    ["âîû", "aiu"],
    ["  boşluk   çok  ", "bosluk-cok"],
    ["a_b-c  d", "a-b-c-d"],
    ["--x--", "x"],
    ["1984", "1984"],
    ["日本語", "yazi"],
    ["😀", "yazi"],
    ["", "yazi"],
    ["   ", "yazi"],
  ])("%j → %j", (input, expected) => {
    expect(slugify(input)).toBe(expected);
  });

  test("always safe: ASCII only, no leading or trailing dash, at most 60 characters, never empty", () => {
    const alphabet = ["a", "İ", "ı", "ğ", "Ş", " ", "-", "_", ".", "/", "\\", "?", "😀", "é", "\n", "\u0000", "9", "ß"];
    let seed = 7;
    const next = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff);
    for (let n = 0; n < 300; n++) {
      const input = Array.from({ length: next() % 120 }, () => alphabet[next() % alphabet.length]).join("");
      const slug = slugify(input);
      expect(slug, JSON.stringify(input)).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$|^yazi$/);
      expect(slug.length).toBeLessThanOrEqual(60);
      expect(slugify(slug)).toBe(slug);
    }
  });

  test("a long title is cut at 60 characters", () => {
    expect(slugify("a".repeat(500))).toHaveLength(60);
  });
});

describe("poem stanzas", () => {
  const line = (text: string): Node => ({ type: "paragraph", content: text ? [{ type: "text", text }] : undefined });

  test("an empty poem, blank-only poem, and no content give no stanzas", () => {
    expect(poemStanzas({ type: "poem" })).toEqual([]);
    expect(poemStanzas({ type: "poem", content: [line(""), line("  "), line("")] })).toEqual([]);
  });

  test("many blank lines in a row make one gap; leading and trailing blanks make none", () => {
    const stanzas = poemStanzas({ type: "poem", content: [line(""), line("a"), line(""), line(""), line(""), line("b"), line("")] });
    expect(stanzas.map((s) => s.map((n) => n.text ?? "|").join(""))).toEqual(["a", "b"]);
  });

  test("every non-blank line is in exactly one stanza, in order, with no break at stanza ends", () => {
    const words = ["ağ", "ışık", "İz", "ömür", "şu", "çağ"];
    let seed = 3;
    const next = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff);
    for (let n = 0; n < 100; n++) {
      const lines = Array.from({ length: next() % 15 }, () => (next() % 3 === 0 ? "" : words[next() % words.length]));
      const stanzas = poemStanzas({ type: "poem", content: lines.map(line) });
      const flat = stanzas.flatMap((s) => s.filter((x) => x.type === "text").map((x) => x.text));
      expect(flat).toEqual(lines.filter(Boolean));
      for (const s of stanzas) {
        expect(s[0].type).toBe("text");
        expect(s[s.length - 1].type).toBe("text");
      }
    }
  });
});

describe("docx package", () => {
  const unzipDocx = async (book: ExportData, scope: "main" | "all" = "main") =>
    unzipSync(new Uint8Array(await (await toDocx(book, scope)).arrayBuffer()));
  const paragraphsOf = (xml: string) =>
    [...xml.matchAll(/<w:p>([\s\S]*?)<\/w:p>|<w:p\/>/g)].map((m) => ({
      xml: m[0],
      text: [...(m[1] ?? "").matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map((t) => t[1]).join(""),
    }));

  test("is a package: content types declare the document, the root rels point to it, XML parts are well-formed", async () => {
    const files = await unzipDocx(data, "all");
    const types = strFromU8(files["[Content_Types].xml"]);
    expect(types).toMatch(/PartName="\/word\/document\.xml"/);
    expect(types).toContain("wordprocessingml.document.main+xml");
    const rels = strFromU8(files["_rels/.rels"]);
    expect(rels).toContain('Target="word/document.xml"');
    for (const [name, bytes] of Object.entries(files)) {
      if (/\.(?:xml|rels)$/.test(name)) expect(xmlProblem(strFromU8(bytes)), name).toBeNull();
    }
    // Every relationship target that is a package-relative file exists.
    for (const [relsName, bytes] of Object.entries(files)) {
      if (!relsName.endsWith(".rels")) continue;
      const base = relsName.replace(/_rels\/[^/]*$/, "");
      for (const m of strFromU8(bytes).matchAll(/Target="([^"]+)"/g)) {
        if (/^[a-z]+:/i.test(m[1])) continue;
        const target = m[1].startsWith("/") ? m[1].slice(1) : base + m[1];
        expect(files[target], `${relsName} → ${target}`).toBeDefined();
      }
    }
  });

  test("title, author and the document's own name go to the core properties, XML-escaped", async () => {
    const files = await unzipDocx(withChapters([], { title: `A & <B> "C"` }));
    const core = strFromU8(files["docProps/core.xml"]);
    expect(core).toContain("<dc:title>A &amp; &lt;B&gt; &quot;C&quot;</dc:title>");
    expect(core).toContain("<dc:creator>Booktions</dc:creator>");
  });

  test("text is XML-escaped in the document and the XML stays well-formed with hostile titles and text", async () => {
    const book = withChapters([chapter(`Kazan & <duman> "x"`, docOf(paragraph(textNode(`a & b < c > d "q" 'r'`, "bold"))))], { title: "T & <U>", description: "d && <e>" });
    const xml = strFromU8((await unzipDocx(book))["word/document.xml"]);
    expect(xmlProblem(xml)).toBeNull();
    const all = paragraphsOf(xml).map((p) => p.text);
    expect(all).toContain("T &amp; &lt;U&gt;");
    expect(all).toContain("d &amp;&amp; &lt;e&gt;");
    expect(all).toContain("Kazan &amp; &lt;duman&gt; &quot;x&quot;");
    expect(all.some((t) => t.includes("a &amp; b &lt; c &gt; d"))).toBe(true);
    expect(xml).not.toContain("<duman>");
  });

  test("control characters XML forbids never reach the document", async () => {
    const book = withChapters([chapter("S\u0001is", docOf(paragraph(textNode("a\u0000b\u000Bc\td"))))], { title: "K\u0008uzey" });
    const files = await unzipDocx(book);
    for (const [name, bytes] of Object.entries(files)) {
      if (/\.(?:xml|rels)$/.test(name)) expect(strFromU8(bytes), name).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/);
    }
  });

  test("chapters follow in order, each opening on a new page with a level-1 heading; branches only in scope all", async () => {
    const book = withChapters([
      chapter("Bir", docOf(paragraph(textNode("birinci")))),
      chapter("Dal", docOf(paragraph(textNode("dalın metni"))), { onMainLine: false, status: "draft" }),
      chapter("İki", docOf(paragraph(textNode("ikinci")))),
    ]);
    const main = paragraphsOf(strFromU8((await unzipDocx(book, "main"))["word/document.xml"]));
    const headings = main.filter((p) => p.xml.includes("<w:pageBreakBefore/>"));
    expect(headings.map((p) => p.text)).toEqual(["Bir", "İki"]);
    for (const h of headings) expect(h.xml).toContain('<w:pStyle w:val="Heading1"/>');
    expect(main.map((p) => p.text).join("|")).not.toContain("dalın metni");
    const all = paragraphsOf(strFromU8((await unzipDocx(book, "all"))["word/document.xml"]));
    expect(all.filter((p) => p.xml.includes("<w:pageBreakBefore/>")).map((p) => p.text)).toEqual(["Bir", "Dal · Dal (taslak)", "İki"]);
    const order = all.map((p) => p.text).filter((t) => ["birinci", "dalın metni", "ikinci"].includes(t));
    expect(order).toEqual(["birinci", "dalın metni", "ikinci"]);
  });

  test("title page: title, kind and description, in that order; no description leaves it out", async () => {
    const full = paragraphsOf(strFromU8((await unzipDocx(withChapters([])))["word/document.xml"])).map((p) => p.text).filter(Boolean);
    expect(full).toEqual(["Kuzey Limanı", "Kitap", "Sisli bir liman kenti"]);
    const bare = paragraphsOf(strFromU8((await unzipDocx(withChapters([], { description: undefined, kind: "nope" as never })))["word/document.xml"])).map((p) => p.text).filter(Boolean);
    expect(bare).toEqual(["Kuzey Limanı"]);
  });

  test("formatting: bold, italic (also all of a quote), strike; headings, lists and breaks", async () => {
    const book = withChapters([
      chapter(
        "K",
        docOf(
          paragraph(textNode("kalın", "bold"), textNode("eğik", "italic"), textNode("üstü", "strike"), { type: "hardBreak" }, textNode("düz")),
          { type: "blockquote", content: [paragraph(textNode("alıntı"))] },
          { type: "heading", attrs: { level: 3 }, content: [textNode("Alt")] },
          { type: "orderedList", content: [{ type: "listItem", content: [paragraph(textNode("bir"))] }, { type: "listItem", content: [paragraph(textNode("iki"))] }] },
          { type: "bulletList", content: [{ type: "listItem", content: [paragraph(textNode("madde"))] }] },
        ),
      ),
    ]);
    const ps = paragraphsOf(strFromU8((await unzipDocx(book))["word/document.xml"]));
    const bodyOf = (text: string) => ps.find((p) => p.text === text)!.xml;
    // Each run carries only its own formatting: the others say "false" explicitly.
    const runOf = (word: string) => ps.flatMap((p) => p.xml.split("<w:r>")).find((r) => r.includes(`>${word}</w:t>`))!;
    expect(runOf("kalın")).toMatch(/<w:b\/>/);
    expect(runOf("kalın")).not.toMatch(/<w:i\/>|<w:strike\/>/);
    expect(runOf("eğik")).toMatch(/<w:i\/>/);
    expect(runOf("eğik")).not.toMatch(/<w:b\/>|<w:strike\/>/);
    expect(runOf("üstü")).toMatch(/<w:strike\/>/);
    expect(runOf("düz")).not.toMatch(/<w:b\/>|<w:i\/>|<w:strike\/>/);
    expect(bodyOf("alıntı")).toContain("<w:i/>");
    expect(bodyOf("alıntı")).toContain("<w:ind");
    expect(ps.find((p) => p.text.startsWith("kalın"))!.xml).toContain("<w:strike/>");
    expect(ps.find((p) => p.text.startsWith("kalın"))!.xml).toContain("<w:br/>");
    expect(bodyOf("Alt")).toContain('<w:pStyle w:val="Heading2"/>');
    expect(ps.map((p) => p.text)).toEqual(expect.arrayContaining(["1. bir", "2. iki", "madde"]));
    expect(bodyOf("madde")).toContain("<w:numPr>");
    expect(bodyOf("1. bir")).not.toContain("<w:numPr>");
  });

  test("an empty chapter and invalid chapter JSON give a heading and no crash", async () => {
    const book = withChapters([chapter("Boş", docOf()), { ...chapter("Eski", {}), content: "<p>Eski &amp; yeni</p>" }, { ...chapter("Null", {}), content: "null" }]);
    const ps = paragraphsOf(strFromU8((await unzipDocx(book))["word/document.xml"]));
    const texts = ps.map((p) => p.text);
    expect(texts).toEqual(expect.arrayContaining(["Boş", "Eski", "Eski &amp; yeni", "Null", "null"]));
  });

  test("Turkish letters and emoji survive in the document", async () => {
    const t = "İstanbul ığdır ĞÜŞİÖÇ 😀";
    const xml = strFromU8((await unzipDocx(withChapters([chapter(t, docOf(paragraph(textNode(t))))], { title: t })))["word/document.xml"]);
    expect(xml.split(t).length - 1).toBe(3);
  });

  test("a huge book keeps every paragraph", async () => {
    const book = withChapters([chapter("büyük", docOf(...Array.from({ length: 3000 }, (_, i) => paragraph(textNode(`satır ${i}`)))))]);
    const xml = strFromU8((await unzipDocx(book))["word/document.xml"]);
    expect(xml.match(/<w:t[ >][^<]*satır \d+/g)).toHaveLength(3000);
  });
});

describe("download", () => {
  test("clicks a temporary link carrying the file name, then cleans up", async () => {
    vi.useFakeTimers();
    try {
      const clicks: { href: string; download: string }[] = [];
      const link = { href: "", download: "", click() { clicks.push({ href: this.href, download: this.download }); }, remove: vi.fn() };
      const body = { appendChild: vi.fn() };
      vi.stubGlobal("document", { createElement: vi.fn(() => link), body });
      vi.stubGlobal("window", { setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms) });
      const created = vi.fn(() => "blob:abc");
      const revoked = vi.fn();
      vi.stubGlobal("URL", { createObjectURL: created, revokeObjectURL: revoked });
      const blob = new Blob(["x"]);
      download(blob, "kuzey-limani.md");
      expect(created).toHaveBeenCalledWith(blob);
      expect(body.appendChild).toHaveBeenCalledWith(link);
      expect(clicks).toEqual([{ href: "blob:abc", download: "kuzey-limani.md" }]);
      expect(link.remove).toHaveBeenCalledTimes(1);
      // The address stays valid long enough for the download to start.
      expect(revoked).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1000);
      expect(revoked).toHaveBeenCalledWith("blob:abc");
    } finally {
      vi.useRealTimers();
    }
  });
});
