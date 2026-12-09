import { describe, expect, test } from "vitest";
import { pickOccurrence, squash } from "@/lib/textAnchor";

describe("pickOccurrence", () => {
  const flat = squash("Gün batarken kapıyı açtı. Gün batarken yağmur başladı.");

  test("finds the first occurrence when nothing was before the words", () => {
    expect(pickOccurrence(flat, squash("Gün batarken"), "")).toBe(0);
  });

  test("picks the occurrence whose preceding words match", () => {
    const before = squash("kapıyı açtı.");
    const at = pickOccurrence(flat, squash("Gün batarken"), before);
    expect(at).toBe(flat.indexOf(squash("Gün batarken"), 1));
    expect(flat.slice(at - before.length, at)).toBe(before);
  });

  test("falls back to the first occurrence when the text before has changed", () => {
    expect(pickOccurrence(flat, squash("Gün batarken"), squash("silinmiş bir cümle"))).toBe(0);
  });

  test("an exact selection is found wherever its whitespace falls", () => {
    expect(pickOccurrence(flat, squash("açtı.\n\nGün"), "")).toBe(flat.indexOf(squash("açtı.Gün")));
  });

  test("a quote that is gone, or empty, is not found", () => {
    expect(pickOccurrence(flat, squash("hiç yazılmamış"), "")).toBe(-1);
    expect(pickOccurrence(flat, "", "")).toBe(-1);
  });
});
