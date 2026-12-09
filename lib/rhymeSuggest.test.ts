import { describe, expect, test } from "vitest";
import { rhymeOf, strong } from "./poetry";
import { endingWord, rhymePartners, rhymesFor } from "./rhymeSuggest";

describe("rhyme suggestions", () => {
  test("the last word of a line", () => {
    expect(endingWord("tr", "Gönlüm yine YANDI!")).toBe("yandı");
    expect(endingWord("en", "How I wonder what you are…")).toBe("are");
    expect(endingWord("tr", "  ")).toBe("");
  });

  test("Turkish words that rhyme, most common first, never the word itself", () => {
    const words = ["gece", "hece", "bilmece", "yandı", "kandı", "kapı", "nece", "bahçe"];
    expect(rhymesFor("tr", "gece", words)).toEqual(["hece", "bilmece", "nece"]);
    expect(rhymesFor("tr", "yandı", words)).toEqual(["kandı"]);
    expect(rhymesFor("tr", "gece", words, 2)).toEqual(["hece", "bilmece"]);
  });

  test("by ear: a final d is a t", () => {
    expect(rhymesFor("tr", "kitap", ["hesab", "hesap", "kalem"])).toEqual(["hesab", "hesap"]);
  });

  test("English words that rhyme", () => {
    expect(rhymesFor("en", "star", ["far", "car", "tree", "are", "star"])).toContain("far");
    expect(rhymesFor("en", "star", ["far", "car", "tree"])).not.toContain("tree");
  });

  test("a word too short to rhyme gets nothing", () => {
    expect(rhymesFor("tr", "a", ["ada", "kaba"])).toEqual([]);
  });

  test("without a scheme a line rhymes with the lines just above, nearest first", () => {
    expect(rhymePartners(0, null)).toEqual([]);
    expect(rhymePartners(1, null)).toEqual([0]);
    expect(rhymePartners(5, null)).toEqual([4, 3, 2]);
  });

  test("with a scheme: the earlier lines of the same letter", () => {
    expect(rhymePartners(2, "abab")).toEqual([0]);
    expect(rhymePartners(3, "abab")).toEqual([1]);
    expect(rhymePartners(1, "abab")).toEqual([]);
    expect(rhymePartners(1, "aabb")).toEqual([0]);
    expect(rhymePartners(3, "aaba")).toEqual([1, 0]);
    // x rhymes with nothing; the scheme repeats down the stanza.
    expect(rhymePartners(2, "aaxa")).toEqual([]);
    expect(rhymePartners(6, "abab")).toEqual([4]);
  });
});

describe("endingWord: edge cases", () => {
  test("only letters count: trailing marks, digits, symbols and dashes fall away", () => {
    const table: [string, string][] = [
      ["Gönlüm yine yandı...", "yandı"],
      ["yandı —", "yandı"],
      ["Sıcak güneş ☀", "güneş"],
      ["Yıl 2024", "yıl"],
      ["«Gel»", "gel"],
      ["(sus)", "sus"],
      ["", ""],
      ["!?...", ""],
      ["123", ""],
      ["tek", "tek"],
    ];
    for (const [line, word] of table) expect([line, endingWord("tr", line)]).toEqual([line, word]);
  });

  test("lowered the Turkish way: İ is i and I is ı, so the word still rhymes with its list", () => {
    expect(endingWord("tr", "KALBİN İNCİ")).toBe("inci");
    expect(endingWord("tr", "ISIK")).toBe("ısık");
    expect(endingWord("en", "THE END")).toBe("end");
  });

  test("a word is not cut by apostrophes of the line before it", () => {
    expect(endingWord("en", "I don't know")).toBe("know");
  });
});

describe("rhymesFor: boundaries and invariants", () => {
  const words = ["gece", "hece", "bilmece", "nece", "yandı", "kandı", "gül", "dal", "kal", "hilal", "hilâl", "yürek", "gerek", "bağ", "dağ", "kuşlar", "taşlar", "ad", "at"];

  test("the limit is a ceiling: zero gives none, one gives the first match, no more than asked", () => {
    expect(rhymesFor("tr", "gece", words, 0)).toEqual([]);
    expect(rhymesFor("tr", "gece", words, 1)).toEqual(["hece"]);
    expect(rhymesFor("tr", "gece", words, 3)).toEqual(["hece", "bilmece", "nece"]);
    expect(rhymesFor("tr", "gece", words, 100)).toEqual(["hece", "bilmece", "nece"]);
  });

  test("every suggestion is a real rhyme: strong, not just a repeated word or a shared suffix, in the list's order", () => {
    for (const word of ["gece", "yandı", "gül", "kal", "dağ", "kuşlar", "ad", "yürek"]) {
      const found = rhymesFor("tr", word, words);
      expect(found).not.toContain(word);
      expect(found.every((w) => w.length >= 3)).toBe(true);
      expect(found).toEqual(words.filter((w) => found.includes(w)));
      for (const w of found) {
        const r = rhymeOf("tr", word, w)!;
        expect([word, w, strong(r) && r.kind !== "redif"]).toEqual([word, w, true]);
      }
    }
  });

  test("a word is not its own suggestion, whatever its case", () => {
    expect(rhymesFor("tr", "GECE", words)).not.toContain("gece");
    expect(rhymesFor("tr", "Hece", words)).toEqual(["gece", "bilmece", "nece"]);
  });

  test("Turkish casing: İ and I are lowered to i and ı before rhyming", () => {
    expect(rhymesFor("tr", "KALİN", ["alin", "dalin", "ölçü"])).toEqual(["alin", "dalin"]);
    expect(rhymesFor("tr", "KAPI", ["çapı", "sapı", "kapi"])).toEqual(["çapı", "sapı"]);
  });

  test("by ear: â and î sound plain, and the hard ending is the same", () => {
    expect(rhymesFor("tr", "hilâl", words)).toEqual(["dal", "kal"]); // "hilal" sounds the same: a pun, not a rhyme
    expect(rhymesFor("tr", "ad", ["at", "ad", "bat"])).toEqual(["bat"]); // "at" is too short; ad/bat rhyme as at/bat
  });

  test("a single letter or an empty word has no rhymes; two letters can", () => {
    expect(rhymesFor("tr", "", ["ada"])).toEqual([]);
    expect(rhymesFor("en", "a", ["ada"])).toEqual([]);
    expect(rhymesFor("tr", "ay", ["kay", "bay", "yay"])).toEqual(["kay", "bay", "yay"]);
  });

  test("candidates shorter than three letters are never offered", () => {
    expect(rhymesFor("en", "star", ["ar", "far"])).toEqual(["far"]);
  });

  test("works on any iterable, and not just an array: a Set keeps its frequency order", () => {
    expect(rhymesFor("tr", "gece", new Set(["nece", "hece"]))).toEqual(["nece", "hece"]);
    expect(rhymesFor("tr", "gece", [])).toEqual([]);
  });

  test("English: a silent e is not heard", () => {
    expect(rhymesFor("en", "stone", ["bone", "alone", "stone", "stop", "tone"])).toEqual(["bone", "alone", "tone"]);
    expect(rhymesFor("en", "cat", ["hat", "cut", "bat", "dog"])).toEqual(["hat", "bat"]);
  });
});

describe("rhymePartners: boundaries and invariants", () => {
  test("a negative or first index has no partners", () => {
    expect(rhymePartners(-1, null)).toEqual([]);
    expect(rhymePartners(-5, "abab")).toEqual([]);
    expect(rhymePartners(0, "abab")).toEqual([]);
  });

  test("without a scheme the three lines just above are offered, nearest first, never going above the stanza", () => {
    expect(rhymePartners(2, null)).toEqual([1, 0]);
    expect(rhymePartners(3, null)).toEqual([2, 1, 0]);
    expect(rhymePartners(4, null)).toEqual([3, 2, 1]);
    expect(rhymePartners(100, null)).toEqual([99, 98, 97]);
  });

  test("an empty target is no target", () => {
    for (const index of [0, 1, 2, 7]) expect(rhymePartners(index, "")).toEqual(rhymePartners(index, null));
  });

  test("with a scheme the first line of each repetition has no partners, even many stanzas down", () => {
    for (const target of ["aa", "aabb", "abab", "abba", "aaxa"]) {
      for (let rep = 0; rep < 4; rep++) expect(rhymePartners(rep * target.length, target)).toEqual([]);
    }
    expect(rhymePartners(0, "a")).toEqual([]);
    expect(rhymePartners(5, "a")).toEqual([]);
  });

  test("partners are earlier lines of the same repetition with the same letter, nearest first", () => {
    for (const target of ["aa", "aabb", "abab", "abba", "aaxa", "aaaa", "abcabc"]) {
      for (let index = 0; index < 3 * target.length; index++) {
        const partners = rhymePartners(index, target);
        const start = index - (index % target.length);
        expect(partners).toEqual([...partners].sort((a, b) => b - a));
        for (const p of partners) {
          expect(p).toBeLessThan(index);
          expect(p).toBeGreaterThanOrEqual(start);
          expect(target[p - start]).toBe(target[index - start]);
        }
        // Every earlier line of that letter is offered.
        const all = Array.from({ length: index - start }, (_, k) => k).filter((k) => target[k] === target[index - start]);
        expect(partners).toHaveLength(all.length);
      }
    }
  });

  test("a free x line has no partners, and no x line is ever a partner", () => {
    expect(rhymePartners(2, "aaxa")).toEqual([]);
    expect(rhymePartners(3, "xxxx")).toEqual([]);
    expect(rhymePartners(3, "xaxa")).toEqual([1]);
  });
});
