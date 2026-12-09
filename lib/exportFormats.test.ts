// @vitest-environment node
import { describe, expect, test } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { poemStanzas, slugify, toDocx, toMarkdown, type ExportData, type Node } from "./exportFormats";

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
