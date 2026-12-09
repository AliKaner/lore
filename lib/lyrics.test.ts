import { describe, expect, test } from "vitest";
import { Schema, type Node as PMNode } from "@tiptap/pm/model";
import { EditorState, type Plugin } from "@tiptap/pm/state";
import type { DecorationSet } from "@tiptap/pm/view";
import { analyzeStanza } from "./poetry";
import { LyricsMarks, chordRanges, isSectionLine, sung } from "./lyrics";

describe("lyrics", () => {
  test("chords in brackets are found, Latin and solfège names alike; words in brackets aren't chords", () => {
    expect(chordRanges("[Am]Gel [F#m7]yanıma [G/B]")).toEqual([
      [0, 4],
      [8, 14],
      [21, 26],
    ]);
    expect(chordRanges("[Lam]Sen [Sol]gidince")).toHaveLength(2);
    expect(chordRanges("[not] [Ahmet]")).toEqual([]);
    expect(sung("[Am]Gel [F]yanıma")).toBe("Gel yanıma");
  });

  test("section labels on their own line, in Turkish and English, with numbers and repeats", () => {
    for (const label of ["[Nakarat]", "[KITA 2]", "[Köprü]", "[Chorus]", "[verse 1]", "[Nakarat x2]", " [Ön nakarat] "]) {
      expect(isSectionLine(label)).toBe(true);
    }
    expect(isSectionLine("[Nakarat] ve sonra")).toBe(false);
    expect(isSectionLine("[Am]")).toBe(false);
  });

  test("chords don't change a line's syllables or rhyme", () => {
    const plain = analyzeStanza("tr", ["Gel yanıma gel", "Sevdiğim güzel"]);
    const chorded = analyzeStanza("tr", [sung("[Am]Gel ya[F]nıma gel"), sung("Sev[C]diğim [G]güzel")]);
    expect(chorded.lines.map((l) => l.syllables)).toEqual(plain.lines.map((l) => l.syllables));
    expect(chorded.scheme).toBe(plain.scheme);
  });
});

describe("chord tokens: names and boundaries", () => {
  test("Latin and solfège chords, with accidentals, qualities, extensions and slash basses", () => {
    for (const chord of ["C", "G", "Bb", "F#", "F♯m", "B♭", "Am", "Cmaj7", "Dm7", "Dsus4", "Gadd9", "Csus2", "Em9", "C/E", "Am/C", "D/F#", "Do", "Re", "Mi", "Fa", "Sol", "La", "Si", "Lam", "Sim", "Sol7", "Fa#", "Do/Sol", "Cdim", "Caug", "Cmin7", "CM7"]) {
      expect([chord, chordRanges(`[${chord}]`)]).toEqual([chord, [[0, chord.length + 2]]]);
    }
  });

  test("not chords: unknown notes, lowercase, spaces, empty and unclosed brackets", () => {
    for (const text of ["[H]", "[a]", "[am]", "[ Am ]", "[]", "[Am", "Am]", "(Am)", "[Ab c]", "[Hm]", "[Solo]", "[Bridge]", "[Dim]", "[Add]", "[Sola]", "[X]", "[C#m7b5]", "[A-m]", "[1]"]) {
      expect([text, chordRanges(text)]).toEqual([text, []]);
    }
  });

  test("ranges are [start, end) pairs of the bracketed text, in order, without overlap", () => {
    const text = "[Am][F]Gel [C]ya[G]nıma";
    const ranges = chordRanges(text);
    expect(ranges).toEqual([[0, 4], [4, 7], [11, 14], [16, 19]]);
    expect(ranges.map(([a, b]) => text.slice(a, b))).toEqual(["[Am]", "[F]", "[C]", "[G]"]);
    for (let i = 1; i < ranges.length; i++) expect(ranges[i][0]).toBeGreaterThanOrEqual(ranges[i - 1][1]);
  });

  test("asking twice gives the same answer (the shared regex keeps no position)", () => {
    const text = "[Am]Gel [F]yanıma";
    expect(chordRanges(text)).toEqual(chordRanges(text));
    expect(sung(text)).toBe(sung(text));
    expect(sung(text)).toBe("Gel yanıma");
  });

  test("sung removes exactly the chords: its length is the text less the chord ranges, and it is stable", () => {
    const samples = ["", "[Am]", "[Am][F][C]", "Gel [Am]yanıma[F]", "[Am]Işık[Bb]ğı [Do]İçin", "[not]a[Ahmet]chord", "[C]😀[G]😀", "ğ[Am]ğ".repeat(1000)];
    for (const text of samples) {
      const removed = chordRanges(text).reduce((n, [a, b]) => n + (b - a), 0);
      expect(sung(text)).toHaveLength(text.length - removed);
      expect(sung(sung(text))).toBe(sung(text));
      expect(chordRanges(sung(text))).toEqual([]);
    }
    expect(sung("[not]a[Ahmet]chord")).toBe("[not]a[Ahmet]chord");
  });
});

describe("section labels: names and boundaries", () => {
  test("Turkish and English labels, with numbers, repeats and spacing", () => {
    const labels = ["[Nakarat]", "[nakarat]", "[NAKARAT]", "[Ön nakarat]", "[ÖN NAKARAT]", "[Kıta]", "[KITA 2]", "[Köprü]", "[KÖPRÜ]", "[Giriş]", "[GİRİŞ]", "[Çıkış]", "[ÇIKIŞ]", "[Ara]", "[Son]", "[Tekrar]", "[Solo]",
      "[Verse]", "[verse 1]", "[Pre-Chorus]", "[Chorus]", "[Bridge]", "[Intro]", "[Outro]", "[Hook]", "[Refrain]", "[Interlude]", "[Rap]",
      "[Nakarat x2]", "[Nakarat ×2]", "[Chorus 2 x3]", "[Verse 12]", "[ Nakarat ]", "  [Nakarat]  ", "[Nakarat]\t", "[Nakarat 1x2]"];
    for (const label of labels) expect([label, isSectionLine(label)]).toEqual([label, true]);
  });

  test("anything else on the line, or a name that isn't a section, makes it a lyric line", () => {
    const lines = ["", " ", "[]", "[Nakarat", "Nakarat", "Nakarat]", "[Nakarat] ve sonra", "ve [Nakarat]", "[Nakarat][Kıta]", "[Nakarat 2x]", "[Nakarat x]", "[Nakarat x2 x3]",
      "[Nakarat\nKıta]", "[Gel yanıma]", "[Am]", "[Verses]", "[Chorusx]", "[Köprüler]", "[Nakarat 2 3]", "(Nakarat)", "[Pre chorus]"];
    for (const line of lines) expect([line, isSectionLine(line)]).toEqual([line, false]);
  });

  test("Turkish casing: İ and I in capitals are found by lowering them the Turkish way", () => {
    // /i alone would not fold İ to i or I to ı.
    for (const label of ["[GİRİŞ]", "[ÇIKIŞ]", "[KITA]", "[KÖPRÜ]", "[ÖN NAKARAT]"]) expect(isSectionLine(label)).toBe(true);
  });

  test("no section name is also a chord, so a label is never read as chords", () => {
    const names = "nakarat|ön nakarat|kıta|köprü|giriş|çıkış|ara|son|tekrar|solo|verse|pre-chorus|chorus|bridge|intro|outro|hook|refrain|interlude|rap".split("|");
    for (const name of names) {
      for (const text of [name, name[0].toUpperCase() + name.slice(1), name.toUpperCase()]) {
        expect([text, chordRanges(`[${text}]`)]).toEqual([text, []]);
      }
    }
  });
});

describe("lyrics marks in the editor", () => {
  const schema = new Schema({
    nodes: {
      doc: { content: "block+" },
      paragraph: { group: "block", content: "inline*" },
      heading: { group: "block", content: "inline*" },
      text: { group: "inline" },
    },
  });
  const doc = (...blocks: [string, string][]) =>
    schema.nodeFromJSON({ type: "doc", content: blocks.map(([type, text]) => ({ type, content: text ? [{ type: "text", text }] : undefined })) });
  // [from, to, kind, text under it]
  const marks = (d: PMNode, reading: boolean) => {
    const plugin = (LyricsMarks.config.addProseMirrorPlugins as (this: unknown) => Plugin[]).call({ options: { reading } })[0];
    const state = EditorState.create({ doc: d, plugins: [plugin] });
    const set = plugin.getState(state) as DecorationSet;
    return set
      .find()
      .map((m) => [m.from, m.to, (m as unknown as { type: { attrs: { class: string } } }).type.attrs.class, d.textBetween(m.from, m.to)] as const)
      .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  };

  test("writing: a chord is one tag, brackets included; a label marks its whole line", () => {
    const d = doc(["paragraph", "[Am]Gel [F]yanıma"], ["paragraph", "[Nakarat]"]);
    const found = marks(d, false);
    expect(found.filter((m) => m[2] === "lyric-chord").map((m) => m[3])).toEqual(["[Am]", "[F]"]);
    expect(found.filter((m) => m[2] === "lyric-section")).toHaveLength(1);
    expect(found.some((m) => m[2] === "lyric-bracket")).toBe(false);
  });

  test("reading: the chord name floats on its own and its brackets are set apart", () => {
    const found = marks(doc(["paragraph", "[Am]Gel yanıma"]), true);
    expect(found.filter((m) => m[2] === "lyric-chord").map((m) => m[3])).toEqual(["Am"]);
    expect(found.filter((m) => m[2] === "lyric-bracket").map((m) => m[3])).toEqual(["[", "]"]);
  });

  test("reading: a section label loses its brackets and keeps its name", () => {
    const found = marks(doc(["paragraph", "[Nakarat x2]"]), true);
    expect(found.filter((m) => m[2] === "lyric-bracket").map((m) => m[3])).toEqual(["[", "]"]);
    expect(found.filter((m) => m[2] === "lyric-section")).toHaveLength(1);
  });

  test("words in brackets, chords in headings and lines without chords are left alone; a label inside a heading is not a section", () => {
    expect(marks(doc(["paragraph", "Gel [yanıma] sev"], ["paragraph", "düz satır"]), false)).toEqual([]);
    const inHeading = marks(doc(["heading", "[Nakarat]"]), false);
    expect(inHeading.filter((m) => m[2] === "lyric-section")).toEqual([]);
  });

  test("a chord on every line and line positions line up with the document", () => {
    const d = doc(["paragraph", "[C]bir"], ["paragraph", "iki[G]"], ["paragraph", ""], ["paragraph", "[Dm][Em]"]);
    const chords = marks(d, false).filter((m) => m[2] === "lyric-chord");
    expect(chords.map((m) => m[3])).toEqual(["[C]", "[G]", "[Dm]", "[Em]"]);
  });

  test("marks follow the text as it is edited: a chord typed in appears, one removed goes", () => {
    const plugin = (LyricsMarks.config.addProseMirrorPlugins as (this: unknown) => Plugin[]).call({ options: { reading: false } })[0];
    let state = EditorState.create({ doc: doc(["paragraph", "Gel yanıma"]), plugins: [plugin] });
    const chords = () => (plugin.getState(state) as DecorationSet).find().map((m) => state.doc.textBetween(m.from, m.to));
    expect(chords()).toEqual([]);
    state = state.apply(state.tr.insertText("[Am]", 1));
    expect(chords()).toEqual(["[Am]"]);
    state = state.apply(state.tr.delete(1, 5));
    expect(chords()).toEqual([]);
  });
});
