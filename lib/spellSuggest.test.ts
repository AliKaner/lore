import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { asciify } from "./completion";
import { rankSuggestions } from "./spellSuggest";

describe("spelling suggestions", () => {
  test("missing Turkish marks and skipped letters come first", () => {
    expect(asciify("gideceğiz")).toBe("gidecegiz");
    expect(rankSuggestions("tr", "gidecegiz", ["giderdi", "gideceğiz"])[0]).toBe("gideceğiz");
    expect(rankSuggestions("tr", "Yarn", ["yara", "yarın"])[0]).toBe("Yarın");
    expect(rankSuggestions("tr", "alacagz", ["alamaz", "alacağız"])[0]).toBe("alacağız");
  });
});

describe("rankSuggestions: cleaning and ordering", () => {
  type Mods = { completion: typeof import("./completion"); spell: typeof import("./spellSuggest") };
  let mods: Mods;
  const load = async (lang: "tr" | "en", words: string[]) => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, text: async () => words.join("\n") })));
    await mods.completion.loadWords(lang);
  };
  const rank = (...args: Parameters<Mods["spell"]["rankSuggestions"]>) => mods.spell.rankSuggestions(...args);

  beforeEach(async () => {
    vi.resetModules();
    mods = { completion: await import("./completion"), spell: await import("./spellSuggest") };
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("with no word list the dictionary's order is kept within a rank, minus the word itself and repeats", () => {
    expect(rank("en", "teh", ["the", "tech", "ten", "the", "teh"])).toEqual(["tech", "the", "ten"]); // "tech" only skipped a letter
  });

  test("the limit caps the answer; the default is five", () => {
    const raw = ["a1", "b1", "c1", "d1", "e1", "f1", "g1"].map((w) => w.replace("1", "bc"));
    expect(rank("en", "zzz", raw)).toHaveLength(5);
    expect(rank("en", "zzz", raw, 2)).toHaveLength(2);
    expect(rank("en", "zzz", raw, 0)).toEqual([]);
    expect(rank("en", "zzz", [])).toEqual([]);
  });

  test("a capitalised word gets capitalised suggestions; a lowercase word keeps the dictionary's own case", () => {
    expect(rank("en", "Teh", ["the", "tech"])).toEqual(["Tech", "The"]);
    expect(rank("en", "teh", ["the", "Tech"])).toEqual(["Tech", "the"]);
  });

  test("a word in capitals asks for suggestions in capitals only on the first letter", () => {
    expect(rank("en", "TEH", ["the"])).toEqual(["The"]);
  });

  test("odd casing from the dictionary is dropped: all capitals, camel case, a capital in the middle", () => {
    expect(rank("en", "teh", ["THE", "tHe", "tEch", "iPhone", "NASA", "the"])).toEqual(["the"]);
    expect(rank("en", "teh", ["Ankara", "ankara"])).toEqual(["Ankara"]); // same word twice: first one wins
  });

  test("Turkish casing: repeats and the word itself are found when İ and I are lowered the Turkish way", () => {
    expect(rank("tr", "ışık", ["Işık", "ışık"])).toEqual([]); // both are the word itself
    expect(rank("tr", "ışıl", ["Işık", "ışık", "ışıldak"])).toEqual(["ışıldak", "Işık"]);
    expect(rank("tr", "İzmr", ["İzmir"])).toEqual(["İzmir"]);
  });

  test("the same word with its Turkish marks comes before the rest, then words that only skipped letters, then the rest", async () => {
    await load("tr", []);
    expect(rank("tr", "kitp", ["kalem", "kitap", "kitapçı", "kitabı"])).toEqual(["kitap", "kitapçı", "kalem", "kitabı"]);
    expect(rank("tr", "gidecegiz", ["giderdi", "gideceğiz"])[0]).toBe("gideceğiz");
  });

  test("among equals, words on the language's list come before those that are not", async () => {
    await load("tr", ["kalem", "masa"]);
    expect(rank("tr", "xyz", ["zorba", "masa", "kalem", "yaka"])).toEqual(["masa", "kalem", "zorba", "yaka"]);
  });

  test("common words the dictionary missed are added, with the writer's capital", async () => {
    await load("tr", ["yarın", "gideceğiz"]);
    expect(rank("tr", "Yarn", [])).toEqual(["Yarın"]);
    expect(rank("tr", "gidecegiz", [])).toEqual(["gideceğiz"]);
  });

  test("a suggestion never equals the misspelled word, and no two suggestions are the same word", async () => {
    await load("tr", ["yarın", "yara", "yarı"]);
    for (const word of ["yarn", "Yarn", "YARN", "yar", "yarın"]) {
      const out = rank("tr", word, ["yarın", "Yarın", "yara", "yarı", "yarı", "yarn"]);
      const keys = out.map((w) => w.toLocaleLowerCase("tr-TR"));
      expect(new Set(keys).size).toBe(keys.length);
      expect(keys).not.toContain(word.toLocaleLowerCase("tr-TR"));
    }
  });
});
