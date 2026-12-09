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

describe("verse: lines, positions and stanzas in more shapes", () => {
  const at = (doc: PMNode, needle: string) => {
    let found = -1;
    doc.descendants((node, pos) => {
      if (node.isText && node.text === needle) found = pos;
    });
    return found;
  };
  const withBreaks = (...parts: (string | null)[]) => ({
    type: "paragraph",
    content: parts.map((p) => (p === null ? { type: "hardBreak" } : { type: "text", text: p })),
  });

  test("no verse at all: an empty document, headings alone, a poem with only empty lines", () => {
    expect(verseOf(make(para("")), true).stanzas).toEqual([]);
    expect(verseOf(make({ type: "heading", content: [{ type: "text", text: "Başlık" }] }), true).stanzas).toEqual([]);
    const empty = make(poem("", "", ""));
    expect(verseOf(empty, false).stanzas).toEqual([]);
    expect(verseOf(empty, false).poems).toHaveLength(1);
  });

  test("whitespace-only lines are empty lines and part stanzas like empty ones", () => {
    expect(texts(make(poem("bir", "   ", "iki")), false)).toEqual([["bir"], ["iki"]]);
    expect(texts(make(para("bir"), para("  "), para("iki")), true)).toEqual([["bir"], ["iki"]]);
  });

  test("two poems are separate stanzas, each knowing its own poem block", () => {
    const doc = make(poem("a1", "a2"), para("düzyazı"), poem("b1", "b2"));
    const { stanzas, poems } = verseOf(doc, false);
    expect(poems).toHaveLength(2);
    expect(stanzas).toHaveLength(2);
    expect(stanzas[0].poem).toBe(poems[0].node);
    expect(stanzas[1].poem).toBe(poems[1].node);
    expect(poems.every((p) => doc.nodeAt(p.pos) === p.node)).toBe(true);
    expect(poems[0].pos).toBeLessThan(poems[1].pos);
  });

  test("a poem's lines are counted once when the whole text is verse, and prose stanzas have no poem", () => {
    const doc = make(para("önce"), poem("a1", "a2"), para("sonra"));
    const { stanzas } = verseOf(doc, true);
    const all = stanzas.flatMap((s) => s.lines.map((l) => l.text));
    expect(all).toHaveLength(4);
    expect(new Set(all)).toEqual(new Set(["a1", "a2", "önce", "sonra"]));
    expect(stanzas.filter((s) => s.poem === null).flatMap((s) => s.lines.map((l) => l.text))).toEqual(["önce", "sonra"]);
    expect(stanzas.filter((s) => s.poem !== null)).toHaveLength(1);
  });

  test("an empty poem line parts stanzas only inside the poem; the blank run between them is one break", () => {
    expect(texts(make(poem("a", "", "", "", "b")), false)).toEqual([["a"], ["b"]]);
  });

  test("a heading between prose lines splits the stanza in whole-text verse", () => {
    const doc = make(para("bir"), { type: "heading", content: [{ type: "text", text: "Başlık" }] }, para("iki"));
    expect(texts(doc, true)).toEqual([["bir"], ["iki"]]);
  });

  test("chords are not sung: they leave the text and the position map, and positions still point at the right characters", () => {
    const doc = make(poem("[Am]Gel [F]ya[Dm]nıma"));
    const [stanza] = verseOf(doc, false).stanzas;
    const [line] = stanza.lines;
    expect(line.text).toBe("Gel yanıma");
    expect(line.map).toHaveLength(line.text.length);
    expect([...line.text].every((ch, i) => doc.textBetween(line.map[i], line.map[i] + 1) === ch)).toBe(true);
    // The line ends where the document text does, chords at the end included.
    const tail = make(poem("Gel[F]"));
    const tailLine = verseOf(tail, false).stanzas[0].lines[0];
    expect(tailLine.text).toBe("Gel");
    expect(tailLine.end).toBe(at(tail, "Gel[F]") + "Gel[F]".length);
  });

  test("a line of nothing but chords is an empty line", () => {
    expect(texts(make(poem("bir", "[Am] [F]", "iki")), false)).toEqual([["bir"], ["iki"]]);
  });

  test("characters outside the basic plane take two positions each, as in the document", () => {
    const doc = make(poem("a😀b", "cd"));
    const [first] = verseOf(doc, false).stanzas[0].lines;
    expect(first.text).toBe("a😀b");
    expect(first.map).toHaveLength(4);
    for (let i = 1; i < first.map.length; i++) expect(first.map[i]).toBe(first.map[i - 1] + 1);
  });

  test("hard breaks: the end of each line is where its text stops, and an empty line is where it begins", () => {
    const doc = make({ type: "poem", content: [withBreaks("ab", null, "cd", null, null, "ef")] });
    const stanzas = verseOf(doc, false).stanzas;
    expect(stanzas.map((s) => s.lines.map((l) => l.text))).toEqual([["ab", "cd"], ["ef"]]);
    const [ab, cd] = stanzas[0].lines;
    expect(doc.textBetween(ab.map[0], ab.end)).toBe("ab");
    expect(doc.textBetween(cd.map[0], cd.end)).toBe("cd");
    expect(cd.end).toBeGreaterThan(ab.end);
  });

  test("a long poem is read in one pass", () => {
    const doc = make(poem(...Array.from({ length: 3000 }, (_, i) => (i % 4 === 3 ? "" : `satır ${i}`))));
    const { stanzas } = verseOf(doc, false);
    expect(stanzas).toHaveLength(750);
    expect(stanzas.every((s) => s.lines.length === 3)).toBe(true);
  });

  describe("the caret's stanza", () => {
    test("on any position of a line, from before its first letter to after its last, the lines above are returned", () => {
      const doc = make(poem("ab", "cd", "ef"));
      const ef = at(doc, "ef");
      const expectations: [number, string[]][] = [
        [at(doc, "ab"), []],
        [at(doc, "ab") + 2, []],
        [at(doc, "cd"), ["ab"]],
        [at(doc, "cd") + 1, ["ab"]],
        [at(doc, "cd") + 2, ["ab"]],
        [ef, ["ab", "cd"]],
        [ef + 2, ["ab", "cd"]],
      ];
      for (const [pos, before] of expectations) expect([pos, lineContext(doc, pos, false)?.before]).toEqual([pos, before]);
    });

    test("another stanza of the same poem only sees its own lines", () => {
      const doc = make(poem("ab", "cd", "", "ef", "gh"));
      expect(lineContext(doc, at(doc, "gh") + 1, false)?.before).toEqual(["ef"]);
      expect(lineContext(doc, at(doc, "ef") + 1, false)?.before).toEqual([]);
    });

    test("the poem block comes back with the stanza, and null poem in whole-text verse", () => {
      const inPoem = make(para("önce"), poem("ab", "cd"));
      const found = lineContext(inPoem, at(inPoem, "cd") + 1, false);
      expect(found?.poem).toBe(verseOf(inPoem, false).poems[0].node);
      const plain = make(para("ab"), para("cd"));
      const whole = lineContext(plain, at(plain, "cd") + 1, true);
      expect(whole).toEqual({ before: ["ab"], poem: null });
      expect(lineContext(plain, at(plain, "cd") + 1, false)).toBeNull();
    });

    test("an empty line under a stanza continues it; a second empty line, or one under a heading, does not", () => {
      const doc = make(poem("ab", "cd", "", ""));
      const empties: number[] = [];
      doc.descendants((node, pos) => {
        if (node.type.name === "paragraph" && node.content.size === 0) empties.push(pos + 1);
      });
      expect(empties).toHaveLength(2);
      expect(lineContext(doc, empties[0], false)?.before).toEqual(["ab", "cd"]);
      expect(lineContext(doc, empties[1], false)).toBeNull();
      const underHeading = make({ type: "heading", content: [{ type: "text", text: "Başlık" }] }, poem("ab"), para(""));
      let empty = -1;
      underHeading.descendants((node, pos) => {
        if (node.type.name === "paragraph" && node.content.size === 0 && pos > 0) empty = pos + 1;
      });
      // A paragraph outside a poem is not verse when only poems are.
      expect(lineContext(underHeading, empty, false)).toBeNull();
    });

    test("in whole-text verse the empty line under a run of lines continues it", () => {
      const doc = make(para("bir"), para("iki"), para(""));
      let empty = -1;
      doc.descendants((node, pos) => {
        if (node.type.name === "paragraph" && node.content.size === 0) empty = pos + 1;
      });
      expect(lineContext(doc, empty, true)?.before).toEqual(["bir", "iki"]);
    });

    test("a heading or a section label is not part of a stanza", () => {
      const doc = make({ type: "heading", content: [{ type: "text", text: "Başlık" }] }, para("bir"));
      expect(lineContext(doc, 3, true)).toBeNull();
      const label = make(para("bir"), para("[Nakarat]"), para("iki"));
      expect(lineContext(label, at(label, "[Nakarat]") + 2, true)).toBeNull();
      expect(lineContext(label, at(label, "iki") + 1, true)?.before).toEqual([]);
    });

    test("a hard-broken line sees the lines before it in the same paragraph", () => {
      const doc = make({ type: "poem", content: [withBreaks("ab", null, "cd", null, "ef")] });
      expect(lineContext(doc, at(doc, "ef") + 1, false)?.before).toEqual(["ab", "cd"]);
      expect(lineContext(doc, at(doc, "ab") + 1, false)?.before).toEqual([]);
    });
  });
});
