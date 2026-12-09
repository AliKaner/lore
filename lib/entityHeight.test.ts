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

describe("parseHeightMeters: more shapes", () => {
  test.each([
    ["1,78", 1.78],
    ["1.78", 1.78],
    ["178", 1.78],
    ["178 CM", 1.78],
    ["1,78 M", 1.78],
    ["  1,78 m  ", 1.78],
    ["1,78\u00a0m", 1.78],
    ["boyu 1,80", 1.8],
    ["yaklaşık 190 cm civarı", 1.9],
    ["2,05 m", 2.05],
    ["30 cm", 0.3],
    ["0,3 m", 0.3],
    ["11", 0.11],
    ["1.5 metre", 1.5],
  ])("%s is %f m", (text, meters) => {
    expect(parseHeightMeters(text)).toBeCloseTo(meters, 6);
  });

  test("an explicit unit beats the guess for a bare number", () => {
    expect(parseHeightMeters("200 m")).toBe(200);
    expect(parseHeightMeters("5 cm")).toBeCloseTo(0.05);
  });

  test("the first number counts when there are several", () => {
    expect(parseHeightMeters("180 cm, 75 kg")).toBeCloseTo(1.8);
  });

  test("text with no digits is null, whatever the language", () => {
    for (const text of ["", " ", "çok uzun", "İĞÖŞ", "—", "m", "cm", "bir buçuk metre"]) expect(parseHeightMeters(text), text).toBeNull();
  });

  test("a number too big to be a number is nothing, not Infinity", () => {
    expect(parseHeightMeters("9".repeat(400))).toBeNull();
    expect(parseHeightMeters(`${"1".repeat(5000)} cm`)).toBeNull();
  });

  test("for every whole centimetre from 50 to 250 the bare, 'cm' and metre forms agree", () => {
    for (let cm = 50; cm <= 250; cm++) {
      const metres = cm / 100;
      expect(parseHeightMeters(`${cm}`), `${cm}`).toBeCloseTo(metres, 9);
      expect(parseHeightMeters(`${cm} cm`)).toBeCloseTo(metres, 9);
      expect(parseHeightMeters(`${String(metres).replace(".", ",")} m`)).toBeCloseTo(metres, 9);
    }
  });
});

describe("parseHeightMeters millimetres", () => {
  test("millimetres are not mistaken for metres", () => {
    expect(parseHeightMeters("1780 mm")).toBeCloseTo(1.78, 6);
    expect(parseHeightMeters("950mm")).toBeCloseTo(0.95, 6);
  });
});
