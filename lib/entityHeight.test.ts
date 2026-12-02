import { describe, expect, test } from "vitest";
import { parseHeightMeters } from "./entityHeight";

describe("parseHeightMeters", () => {
  test("reads metres with a comma or dot decimal", () => {
    expect(parseHeightMeters("1,78 m")).toBeCloseTo(1.78);
    expect(parseHeightMeters("1.78m")).toBeCloseTo(1.78);
    expect(parseHeightMeters("2m")).toBeCloseTo(2);
  });

  test("reads centimetres", () => {
    expect(parseHeightMeters("190 cm")).toBeCloseTo(1.9);
    expect(parseHeightMeters("190cm")).toBeCloseTo(1.9);
  });

  test("guesses centimetres for a bare number over 10", () => {
    expect(parseHeightMeters("180")).toBeCloseTo(1.8);
  });

  test("reads a bare small number as metres", () => {
    expect(parseHeightMeters("2")).toBeCloseTo(2);
  });

  test("returns null for empty or unreadable text", () => {
    expect(parseHeightMeters(undefined)).toBeNull();
    expect(parseHeightMeters("")).toBeNull();
    expect(parseHeightMeters("uzun boylu")).toBeNull();
  });
});
