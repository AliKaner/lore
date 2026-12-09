import { describe, expect, test } from "vitest";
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
