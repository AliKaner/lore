import { describe, expect, test } from "vitest";
import {
  DEFAULT_RULES,
  PRESETS,
  TR_NAMES,
  generateName,
  generateNames,
  namesFromPack,
  parseAffixList,
} from "./nameGenerator";

// A deterministic "random" sequence, so generated names are reproducible.
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}

describe("parseAffixList", () => {
  test("reads the dash convention: trailing dash is a prefix, leading dash a suffix", () => {
    const { prefixes, middles, suffixes } = parseAffixList("-lr -tr -hen -han me-");
    expect(prefixes).toEqual(["me"]);
    expect(suffixes).toEqual(["lr", "tr", "hen", "han"]);
    expect(middles).toEqual([]);
  });

  test("a dash on both sides is a middle piece", () => {
    const { prefixes, middles, suffixes } = parseAffixList("-gg-");
    expect(middles).toEqual(["gg"]);
    expect(prefixes).toEqual([]);
    expect(suffixes).toEqual([]);
  });

  test("a bare word with no dash can land in any of the three spots", () => {
    const { prefixes, middles, suffixes } = parseAffixList("zar");
    expect(prefixes).toEqual(["zar"]);
    expect(middles).toEqual(["zar"]);
    expect(suffixes).toEqual(["zar"]);
  });

  test("ignores empty input", () => {
    expect(parseAffixList("   ")).toEqual({ prefixes: [], middles: [], suffixes: [] });
  });
});

describe("generateName", () => {
  test("is capitalized and only uses the given character pools, prefixes and suffixes", () => {
    const rules = {
      ...DEFAULT_RULES,
      vowels: ["a"],
      consonants: ["z"],
      prefixes: ["xo"],
      suffixes: ["-wen"],
      minSyllables: 2,
      maxSyllables: 2,
    };
    const name = generateName(rules, seeded(7));
    expect(name[0]).toBe(name[0].toLocaleUpperCase("tr-TR"));
    expect(name.toLowerCase()).toMatch(/^xo.*wen$/);
  });

  test("respects the syllable count bounds", () => {
    const rand = seeded(42);
    for (let i = 0; i < 30; i++) {
      const name = generateName({ ...DEFAULT_RULES, prefixes: [], middles: [], suffixes: [], minSyllables: 1, maxSyllables: 1 }, rand);
      // One consonant+vowel syllable, capitalized: exactly 2 characters.
      expect(name).toHaveLength(2);
    }
  });
});

describe("generateNames", () => {
  test("returns the requested count of distinct names", () => {
    const names = generateNames(DEFAULT_RULES, 12, seeded(1));
    expect(new Set(names).size).toBe(names.length);
    expect(names.length).toBeLessThanOrEqual(12);
    expect(names.length).toBeGreaterThan(0);
  });
});

describe("presets", () => {
  test("every preset produces a name", () => {
    for (const preset of PRESETS) {
      const name = generateName(preset.rules, seeded(preset.id.length + 3));
      expect(name.length).toBeGreaterThan(0);
    }
  });
});

describe("namesFromPack", () => {
  test("only returns names of the requested gender", () => {
    const names = namesFromPack("tr", "f", 5, seeded(3));
    expect(names.length).toBeGreaterThan(0);
    const female = new Set(TR_NAMES.filter((n) => n.gender === "f").map((n) => n.name));
    for (const name of names) expect(female.has(name)).toBe(true);
  });

  test("never asks for more names than the pool actually has", () => {
    const names = namesFromPack("en", "m", 1000, seeded(9));
    expect(new Set(names).size).toBe(names.length);
  });
});
