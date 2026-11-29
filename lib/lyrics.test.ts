import { describe, expect, test } from "vitest";
import { analyzeStanza } from "./poetry";
import { chordRanges, isSectionLine, sung } from "./lyrics";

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
