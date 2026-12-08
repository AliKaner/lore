import { describe, expect, test } from "vitest";
import { BIG_WRITING_WORDS, matchesPhrase } from "./TrashBookButton";

describe("matchesPhrase", () => {
  test("the writing's name, however it is cased or spaced at the ends", () => {
    expect(matchesPhrase("  ışık  ", "IŞIK")).toBe(true);
    expect(matchesPhrase("Kış Masalı", "kış masalı")).toBe(true);
  });
  test("anything else, or an empty name, does not", () => {
    expect(matchesPhrase("kış", "Kış Masalı")).toBe(false);
    expect(matchesPhrase("", "")).toBe(false);
  });
  test("long means more than a thousand words", () => {
    expect(BIG_WRITING_WORDS).toBe(1000);
  });
});
