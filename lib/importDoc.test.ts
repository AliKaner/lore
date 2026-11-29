import { describe, expect, test } from "vitest";
import { strToU8, zipSync } from "fflate";
import { guessSplit, parseDocx, parseMarkdown, parsePlainText, splitChapters } from "./importDoc";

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
