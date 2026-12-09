import { describe, expect, test } from "vitest";
import { Schema, type Node as PMNode } from "@tiptap/pm/model";
import { lineContext, verseOf } from "./verse";

const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { group: "block", content: "inline*" },
    heading: { group: "block", content: "inline*" },
    poem: { group: "block", content: "paragraph+", attrs: { form: { default: null }, scheme: { default: null } } },
    text: { group: "inline" },
    hardBreak: { group: "inline", inline: true },
  },
});

const para = (text: string) => ({ type: "paragraph", content: text ? [{ type: "text", text }] : undefined });
const lines = (...texts: string[]) => texts.map(para);
const make = (...blocks: object[]): PMNode => schema.nodeFromJSON({ type: "doc", content: blocks });
const poem = (...texts: string[]) => ({ type: "poem", content: lines(...texts) });
const texts = (doc: PMNode, whole: boolean) => verseOf(doc, whole).stanzas.map((s) => s.lines.map((l) => l.text));

describe("verse in a document", () => {
  test("prose is not verse", () => {
    const doc = make(para("Bir zamanlar bir kasabada"), para("Yaşlı bir adam otururdu."));
    expect(texts(doc, false)).toEqual([]);
    expect(verseOf(doc, false).poems).toEqual([]);
  });

  test("a poem block is verse in the middle of prose; an empty line parts its stanzas", () => {
    const doc = make(
      para("Düzyazı bir paragraf."),
      poem("Bir kara gece", "Yine bir hece", "", "Gönlüm yine yandı", "Ateşe kandı"),
      para("Düzyazı sürüyor."),
    );
    expect(texts(doc, false)).toEqual([
      ["Bir kara gece", "Yine bir hece"],
      ["Gönlüm yine yandı", "Ateşe kandı"],
    ]);
    expect(verseOf(doc, false).poems).toHaveLength(1);
    // Where the whole text is verse (poetry writings), the prose around it counts as well.
    expect(texts(doc, true)).toHaveLength(4);
  });

  test("hard breaks inside a poem paragraph are lines too", () => {
    const doc = make({
      type: "poem",
      content: [{ type: "paragraph", content: [{ type: "text", text: "bir" }, { type: "hardBreak" }, { type: "text", text: "iki" }, { type: "hardBreak" }, { type: "hardBreak" }, { type: "text", text: "üç" }] }],
    });
    expect(texts(doc, false)).toEqual([["bir", "iki"], ["üç"]]);
  });

  test("lines remember where they are in the document", () => {
    const doc = make(para("Önce"), poem("ab", "cd"));
    const [stanza] = verseOf(doc, false).stanzas;
    const [first, second] = stanza.lines;
    expect(doc.textBetween(first.map[0], first.end + 1)).toBe("ab");
    expect(doc.textBetween(second.map[0], second.end)).toBe("cd");
    expect(first.map).toHaveLength(2);
  });

  test("in poetry writings the whole text is verse: hard breaks make a stanza, one-line paragraphs run on", () => {
    const doc = make(
      { type: "paragraph", content: [{ type: "text", text: "bir" }, { type: "hardBreak" }, { type: "text", text: "iki" }] },
      para("üç"),
      para("dört"),
      para(""),
      para("beş"),
      { type: "heading", content: [{ type: "text", text: "Başlık" }] },
      para("altı"),
    );
    expect(texts(doc, true)).toEqual([["bir", "iki"], ["üç", "dört"], ["beş"], ["altı"]]);
  });

  test("section labels part the stanzas", () => {
    const doc = make(poem("bir", "[Nakarat]", "iki"));
    expect(texts(doc, false)).toEqual([["bir"], ["iki"]]);
  });

  test("the caret's stanza: the lines above it, even on a line still empty", () => {
    const doc = make(para("Önce"), poem("ab", "cd", "", "ef"));
    // Find a position by its text.
    const at = (needle: string) => {
      let found = -1;
      doc.descendants((node, pos) => {
        if (node.isText && node.text === needle) found = pos;
      });
      return found;
    };
    const cd = at("cd");
    expect(lineContext(doc, cd + 2, false)?.before).toEqual(["ab"]);
    expect(lineContext(doc, at("ab") + 1, false)?.before).toEqual([]);
    expect(lineContext(doc, at("Önce") + 1, false)).toBeNull();
    // An empty line right under a stanza.
    const open = make(poem("ab", "cd", ""));
    let empty = -1;
    open.descendants((node, pos) => {
      if (node.type.name === "paragraph" && node.content.size === 0) empty = pos + 1;
    });
    expect(lineContext(open, empty, false)?.before).toEqual(["ab", "cd"]);
  });
});
