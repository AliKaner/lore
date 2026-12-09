import { describe, expect, test } from "vitest";
import {
  DEFAULT_RULES,
  EN_NAMES,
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

// A "random" that plays back the given numbers, then repeats the last.
const scripted = (...values: number[]) => {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
};

describe("generateName: exact shape from a scripted random", () => {
  const base = { ...DEFAULT_RULES, vowels: ["a", "e"], consonants: ["b", "k"], prefixes: [], middles: [], suffixes: [], minSyllables: 2, maxSyllables: 2 };

  test("syllables alternate a consonant then a vowel, each picked by its own roll", () => {
    // roll order: syllable count, then (consonant, vowel) per syllable
    expect(generateName(base, scripted(0, 0, 0, 0.99, 0.99))).toBe("Bake");
    expect(generateName(base, scripted(0, 0.99, 0.99, 0, 0))).toBe("Keba");
  });

  test("the syllable count spans min to max across the roll, both ends included", () => {
    const rules = { ...base, vowels: ["a"], consonants: ["b"], minSyllables: 2, maxSyllables: 4 };
    expect(generateName(rules, scripted(0))).toBe("Baba");
    expect(generateName(rules, scripted(0.34))).toBe("Bababa");
    expect(generateName(rules, scripted(0.999999))).toBe("Babababa");
  });

  test("a middle piece lands after the first half of the core when the coin says so, and is skipped otherwise", () => {
    const rules = { ...base, vowels: ["a"], consonants: ["b"], middles: ["XY"] };
    // rolls: count, 4 picks, coin, middle pick
    expect(generateName(rules, scripted(0, 0, 0, 0, 0, 0.1, 0))).toBe("BaXYba");
    expect(generateName(rules, scripted(0, 0, 0, 0, 0, 0.5, 0))).toBe("Baba");
    expect(generateName(rules, scripted(0, 0, 0, 0, 0, 0.9, 0))).toBe("Baba");
  });

  test("an odd-length core puts the middle after its longer half", () => {
    const rules = { ...base, vowels: ["a", "e"], consonants: ["th"], middles: ["-"], minSyllables: 1, maxSyllables: 1 };
    // core "tha" has 3 characters: the middle goes after 2
    expect(generateName(rules, scripted(0, 0, 0, 0.1, 0))).toBe("Th-a");
  });

  test("prefix first, suffix last, and only the first character is capitalised", () => {
    const rules = { ...base, vowels: ["a"], consonants: ["b"], prefixes: ["mor", "nav"], suffixes: ["ok", "VEX"] };
    expect(generateName(rules, scripted(0, 0, 0, 0, 0, 0, 0))).toBe("Morbabaok");
    expect(generateName(rules, scripted(0, 0, 0, 0, 0, 0.99, 0.99))).toBe("NavbabaVEX");
  });

  test("capitalisation is Turkish: a leading i is İ and a leading ı is I", () => {
    const rules = { ...base, vowels: ["a"], consonants: ["b"], minSyllables: 1, maxSyllables: 1 };
    expect(generateName({ ...rules, prefixes: ["ilk"] }, scripted(0))).toBe("İlkba");
    expect(generateName({ ...rules, prefixes: ["ışık"] }, scripted(0))).toBe("Işıkba");
    expect(generateName({ ...rules, prefixes: ["ğ"] }, scripted(0))).toBe("Ğba");
    expect(generateName({ ...rules, prefixes: [], consonants: ["i"], vowels: ["ı"] }, scripted(0))).toBe("İı");
  });

  test("pools may hold digraphs and unusual characters; they are used whole", () => {
    const rules = { ...base, vowels: ["ai", "ö"], consonants: ["zz", "'"], minSyllables: 1, maxSyllables: 1 };
    expect(generateName(rules, scripted(0, 0, 0))).toBe("Zzai");
    expect(generateName(rules, scripted(0, 0.99, 0.99))).toBe("'ö");
  });
});

describe("generateName: rules that are out of order or empty", () => {
  test("empty vowel or consonant pools fall back to the defaults", () => {
    const name = generateName({ ...DEFAULT_RULES, vowels: [], consonants: [], minSyllables: 3, maxSyllables: 3 }, seeded(5));
    expect(name).toMatch(/^[BCDFGHJKLMNPRSTVYZ][aeiou]([bcdfghjklmnprstvyz][aeiou]){2}$/u);
  });

  test("min above max is read the other way round; a count below one is one; equal bounds are exact", () => {
    const rules = { ...DEFAULT_RULES, vowels: ["a"], consonants: ["b"] };
    const length = (min: number, max: number, seed: number) => generateName({ ...rules, minSyllables: min, maxSyllables: max }, seeded(seed)).length / 2;
    for (let seed = 1; seed <= 40; seed++) {
      expect(length(0, 0, seed)).toBe(1);
      expect(length(-3, -1, seed)).toBe(1);
      expect(length(3, 3, seed)).toBe(3);
      const swapped = length(4, 2, seed);
      expect(swapped >= 2 && swapped <= 4).toBe(true);
    }
  });

  test("no empty name ever, for any bounds or seed", () => {
    for (let seed = 1; seed <= 30; seed++) {
      for (const [min, max] of [[0, 0], [1, 1], [1, 5], [5, 1], [-2, 2], [0, 1]]) {
        const name = generateName({ ...DEFAULT_RULES, minSyllables: min, maxSyllables: max }, seeded(seed));
        expect(name.length).toBeGreaterThan(0);
        expect(name).not.toMatch(/undefined|NaN/u);
      }
    }
  });

  test("the same seed gives the same name; the rules passed in are not touched", () => {
    const rules = { ...DEFAULT_RULES, prefixes: ["mor"], middles: ["gr"], suffixes: ["ok"] };
    const copy = JSON.parse(JSON.stringify(rules));
    expect(generateName(rules, seeded(11))).toBe(generateName(rules, seeded(11)));
    expect(rules).toEqual(copy);
    expect(DEFAULT_RULES.vowels).toEqual(["a", "e", "i", "o", "u"]);
  });

  test("with no random given it still makes a name from the pools", () => {
    const name = generateName({ ...DEFAULT_RULES, vowels: ["a"], consonants: ["z"], minSyllables: 2, maxSyllables: 2 });
    expect(name).toBe("Zaza");
  });
});

describe("generateNames: invariants", () => {
  test("a count of zero gives none; the count is a ceiling", () => {
    expect(generateNames(DEFAULT_RULES, 0, seeded(1))).toEqual([]);
    for (const count of [1, 2, 7, 50]) {
      const names = generateNames(DEFAULT_RULES, count, seeded(count));
      expect(names.length).toBeLessThanOrEqual(count);
      expect(new Set(names).size).toBe(names.length);
    }
  });

  test("rules that allow few names return those few and stop", () => {
    const names = generateNames({ ...DEFAULT_RULES, vowels: ["a"], consonants: ["b"], minSyllables: 1, maxSyllables: 1 }, 5, seeded(2));
    expect(names).toEqual(["Ba"]);
    const two = generateNames({ ...DEFAULT_RULES, vowels: ["a", "e"], consonants: ["b"], minSyllables: 1, maxSyllables: 1 }, 10, seeded(2));
    expect(new Set(two)).toEqual(new Set(["Ba", "Be"]));
  });

  test("the same seed gives the same list", () => {
    expect(generateNames(DEFAULT_RULES, 10, seeded(99))).toEqual(generateNames(DEFAULT_RULES, 10, seeded(99)));
    expect(generateNames(DEFAULT_RULES, 10, seeded(99))).not.toEqual(generateNames(DEFAULT_RULES, 10, seeded(100)));
  });

  test("a generous count with plenty of room is filled", () => {
    expect(generateNames(DEFAULT_RULES, 20, seeded(3))).toHaveLength(20);
  });
});

describe("presets: invariants", () => {
  test("ids and labels are unique; rules are usable", () => {
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length);
    expect(new Set(PRESETS.map((p) => p.label)).size).toBe(PRESETS.length);
    for (const { id, rules } of PRESETS) {
      for (const pool of [rules.vowels, rules.consonants, rules.prefixes, rules.middles, rules.suffixes]) {
        expect([id, pool.every((piece) => piece.length > 0)]).toEqual([id, true]);
      }
      expect(rules.vowels.length).toBeGreaterThan(0);
      expect(rules.consonants.length).toBeGreaterThan(0);
      expect(rules.minSyllables).toBeGreaterThanOrEqual(1);
      expect(rules.maxSyllables).toBeGreaterThanOrEqual(rules.minSyllables);
    }
  });

  test("every name a preset makes uses only the characters of its own pieces (a middle may cut a digraph in two)", () => {
    for (const { id, rules } of PRESETS) {
      const chars = new Set([...rules.vowels, ...rules.consonants, ...rules.prefixes, ...rules.middles, ...rules.suffixes].join("").toLocaleLowerCase("tr-TR"));
      for (let seed = 1; seed <= 25; seed++) {
        const name = generateName(rules, seeded(seed * 7 + id.length));
        expect([id, name, [...name.toLocaleLowerCase("tr-TR")].every((ch) => chars.has(ch))]).toEqual([id, name, true]);
        expect([id, rules.prefixes.some((p) => name.toLocaleLowerCase("tr-TR").startsWith(p))]).toEqual([id, true]);
        expect([id, rules.suffixes.some((s) => name.endsWith(s))]).toEqual([id, true]);
      }
    }
  });

  test("a name is within the preset's syllable bounds before affixes: its length is at least min syllables of one consonant and one vowel", () => {
    for (const { id, rules } of PRESETS) {
      const shortest = (pool: string[]) => Math.min(...pool.map((p) => p.length));
      const floor = rules.minSyllables * (shortest(rules.consonants) + shortest(rules.vowels));
      for (let seed = 1; seed <= 25; seed++) {
        expect([id, generateName(rules, seeded(seed)).length >= floor]).toEqual([id, true]);
      }
    }
  });
});

describe("name packs: data and sampling", () => {
  test("every entry has a name and a gender; names are capitalised, and each gender is represented", () => {
    for (const pack of [EN_NAMES, TR_NAMES]) {
      for (const { name, gender } of pack) {
        expect(["f", "m"]).toContain(gender);
        expect(name).toMatch(/^\p{Lu}[\p{L}]*$/u);
      }
      expect(pack.some((n) => n.gender === "f")).toBe(true);
      expect(pack.some((n) => n.gender === "m")).toBe(true);
    }
  });

  test("the Turkish pack really has Turkish letters and no duplicates", () => {
    const names = TR_NAMES.map((n) => n.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names.some((n) => /[ığüşöçİ]/u.test(n))).toBe(true);
  });

  test("'all' draws from both genders; a count of zero gives none", () => {
    const names = namesFromPack("tr", "all", 40, seeded(4));
    const all = new Map(TR_NAMES.map((n) => [n.name, n.gender]));
    for (const name of names) expect(all.has(name)).toBe(true);
    expect(new Set(names.map((n) => all.get(n))).size).toBe(2);
    expect(namesFromPack("en", "all", 0, seeded(4))).toEqual([]);
  });

  test("names come back distinct, no more than asked, never from the other gender, in either pack", () => {
    for (const [pack, source] of [["en", EN_NAMES], ["tr", TR_NAMES]] as const) {
      for (const gender of ["f", "m"] as const) {
        const own = new Set(source.filter((n) => n.gender === gender).map((n) => n.name));
        for (const count of [1, 5, 1000]) {
          const names = namesFromPack(pack, gender, count, seeded(count + 1));
          expect(names.length).toBeLessThanOrEqual(count);
          expect(names.length).toBeLessThanOrEqual(own.size);
          expect(new Set(names).size).toBe(names.length);
          for (const n of names) expect(own.has(n)).toBe(true);
        }
      }
    }
  });

  test("the roll picks the entry in order: low rolls the first of the pool, high rolls the last", () => {
    const females = TR_NAMES.filter((n) => n.gender === "f").map((n) => n.name);
    expect(namesFromPack("tr", "f", 1, scripted(0))).toEqual([females[0]]);
    expect(namesFromPack("tr", "f", 1, scripted(0.999999))).toEqual([females[females.length - 1]]);
  });

  test("the same seed gives the same names", () => {
    expect(namesFromPack("en", "all", 8, seeded(12))).toEqual(namesFromPack("en", "all", 8, seeded(12)));
  });

  test("a rolled-over pool does not loop forever when the roll never changes", () => {
    const names = namesFromPack("tr", "f", 10, () => 0);
    expect(names).toHaveLength(1);
  });
});
