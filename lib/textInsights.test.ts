import { describe, expect, it } from "vitest";
import { textInsights } from "@/lib/textInsights";

describe("textInsights", () => {
  it("counts words, long sentences, and repeated words from editor JSON", () => {
    const content = JSON.stringify({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Deneme deneme deneme. Bu cümle kısa." }] }],
    });
    const result = textInsights(content);
    expect(result.words).toBe(6);
    expect(result.sentences).toBe(2);
    expect(result.repeats).toEqual([{ word: "deneme", count: 3 }]);
    expect(result.longSentences).toBe(0);
  });

  it("falls back to plain text when content is not JSON", () => {
    const result = textInsights("Bir iki üç dört.");
    expect(result.words).toBe(4);
    expect(result.sentences).toBe(1);
  });
});

const doc = (...paragraphs: unknown[][]) =>
  JSON.stringify({ type: "doc", content: paragraphs.map((content) => ({ type: "paragraph", content })) });
const text = (value: string, marks?: unknown[]) => ({ type: "text", text: value, ...(marks ? { marks } : {}) });

describe("textInsights: counting", () => {
  it("empty and blank input is all zero", () => {
    for (const input of ["", "   ", "\n\n", doc(), doc([]), JSON.stringify({ type: "doc" }), "{}", "[]"]) {
      expect(textInsights(input), JSON.stringify(input)).toEqual({ words: 0, sentences: 0, longSentences: 0, repeats: [] });
    }
  });

  it("plain text that is also valid JSON is still counted as text", () => {
    expect(textInsights("1984").words).toBe(1);
    expect(textInsights("null").words).toBe(1);
    expect(textInsights('"merhaba dünya"').words).toBe(2);
  });

  it("counts Turkish words with dotted and dotless i, ğ, ş, ç, ö, ü as one word each", () => {
    expect(textInsights("İstanbul'da ığdır ŞÜKRÜ ağaç çiçek öğüt").words).toBe(6);
  });

  it("an apostrophe or hyphen joins a word; a dash or number-only token is handled", () => {
    expect(textInsights("kar-yağışı can't Ali’nin").words).toBe(3);
    expect(textInsights("7 yıl, 1984 — 2024").words).toBe(4);
  });

  it("repeats are case-folded the Turkish way: İ→i, I→ı", () => {
    const r = textInsights("İSTANBUL istanbul İstanbul ISPARTA ısparta Isparta").repeats;
    expect(r).toEqual([
      // Tied counts sort in Turkish order, where ı comes before i.
      { word: "ısparta", count: 3 },
      { word: "istanbul", count: 3 },
    ]);
  });

  it("a word is only a repeat from three uses, and only from four letters", () => {
    expect(textInsights("kapı kapı").repeats).toEqual([]);
    expect(textInsights("kapı kapı kapı").repeats).toEqual([{ word: "kapı", count: 3 }]);
    expect(textInsights("ev ev ev ev ev").repeats).toEqual([]);
  });

  it("lists at most five repeats, the most used first, ties in Turkish alphabetical order", () => {
    const body = [
      ...Array(5).fill("zeytin"),
      ...["çilek", "armut", "incir", "ılgın", "yaprak"].flatMap((w) => Array(3).fill(w)),
    ].join(" ");
    const r = textInsights(body).repeats;
    expect(r).toHaveLength(5);
    expect(r[0]).toEqual({ word: "zeytin", count: 5 });
    // Same count: a, c, ı, i order of Turkish collation.
    expect(r.slice(1).map((x) => x.word)).toEqual(["armut", "çilek", "ılgın", "incir"]);
  });

  it("sentences split on . ! ? … only before a space or the end, so 3.5 and e.g. abbreviations in numbers stay whole", () => {
    expect(textInsights("Hava 3.5 derece. Soğuk!").sentences).toBe(2);
    expect(textInsights("Gerçekten mi?! Evet... Tamam").sentences).toBe(3);
    expect(textInsights("sonu noktasız").sentences).toBe(1);
    expect(textInsights("...").sentences).toBe(0);
  });

  it("a sentence is long only past 28 words", () => {
    const sentence = (n: number) => `${Array.from({ length: n }, (_, i) => `kelime${i}`).join(" ")}.`;
    expect(textInsights(sentence(28)).longSentences).toBe(0);
    expect(textInsights(sentence(29)).longSentences).toBe(1);
    expect(textInsights(`${sentence(29)} ${sentence(5)} ${sentence(40)}`)).toMatchObject({ sentences: 3, longSentences: 2 });
  });

  it("words in separate paragraphs are never glued together", () => {
    expect(textInsights(doc([text("bir")], [text("iki")])).words).toBe(2);
  });

  it("a line break inside a paragraph separates words", () => {
    const content = doc([text("satır"), { type: "hardBreak" }, text("sonu")]);
    expect(textInsights(content).words).toBe(2);
  });

  it("formatted pieces of one word stay one word", () => {
    const content = doc([text("mer"), text("haba", [{ type: "bold" }]), text(" dünya")]);
    expect(textInsights(content).words).toBe(2);
  });

  it("text inside headings, lists and quotes is read", () => {
    const content = JSON.stringify({
      type: "doc",
      content: [
        { type: "heading", content: [text("Başlık")] },
        { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [text("bir madde")] }] }] },
        { type: "blockquote", content: [{ type: "paragraph", content: [text("alıntı")] }] },
      ],
    });
    expect(textInsights(content).words).toBe(4);
  });

  it("is the same for a huge text and finishes quickly", () => {
    const big = "Kış geldi, kar yağdı. ".repeat(20_000);
    const started = performance.now();
    const r = textInsights(big);
    expect(r.words).toBe(80_000);
    expect(r.sentences).toBe(20_000);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
