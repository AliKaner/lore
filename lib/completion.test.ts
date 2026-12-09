import { describe, expect, test } from "vitest";
import { buildIndex, completeWord, personalWords } from "./completion";

const tr = buildIndex(["gelecek", "geldi", "istiyorum", "ışığı", "için"]);
const en = buildIndex(["something", "should", "there"]);

describe("completion", () => {
  test("completes from the word list, most frequent first", () => {
    expect(completeWord("tr", "Yarın gel", tr, [])).toBe("ecek");
    expect(completeWord("tr", "Ben ist", tr, [])).toBe("iyorum");
    expect(completeWord("en", "I want som", en, [])).toBe("ething");
  });

  test("needs three letters and at least two to add", () => {
    expect(completeWord("tr", "ge", tr, [])).toBeNull();
    expect(completeWord("tr", "geldi", tr, [])).toBeNull();
    expect(completeWord("tr", "gelec", tr, [])).toBe("ek");
    expect(completeWord("tr", "gelece", tr, [])).toBeNull();
  });

  test("Turkish casing: I/ı and İ/i", () => {
    expect(completeWord("tr", "Işı", tr, [])).toBe("ğı");
    expect(completeWord("tr", "İst", tr, [])).toBe("iyorum");
    expect(completeWord("tr", "İSTİ", tr, [])).toBe("YORUM");
  });

  test("the writer's own words come first", () => {
    const own = personalWords("tr", "Gelincik yola çıktı. Gelincik durdu.", ["Selin Aras"]);
    expect(own).toEqual(["Selin", "Aras", "Gelincik"]);
    expect(completeWord("tr", "Bir gün Gel", tr, own)).toBe("incik");
    expect(completeWord("tr", "sonra Sel", tr, own)).toBe("in");
  });

  test("nothing without a word at the end", () => {
    expect(completeWord("tr", "geldi ", tr, [])).toBeNull();
    expect(completeWord("tr", "", tr, [])).toBeNull();
  });
});

import { afterEach, beforeEach, vi } from "vitest";
import { asciify, isSubsequence, lowerIn } from "./completion";

describe("lowerIn and asciify", () => {
  test("Turkish lowering: I is ı and İ is i; English: I is i", () => {
    expect(lowerIn("tr", "IĞDIR İZMİR")).toBe("ığdır izmir");
    expect(lowerIn("en", "IĞDIR")).toBe("iğdir");
    expect(lowerIn("tr", "")).toBe("");
  });

  test("Turkish marks come off: every marked letter has a plain twin, other characters are kept", () => {
    expect(asciify("çğıöşüâîû")).toBe("cgiosuaiu");
    expect(asciify("gideceğiz, ışığın öğle şükür")).toBe("gidecegiz, isigin ogle sukur");
    expect(asciify("abc xyz 123 ?!")).toBe("abc xyz 123 ?!");
    expect(asciify("")).toBe("");
  });

  test("it keeps the length and is idempotent", () => {
    for (const w of ["çağrı", "mûsiki", "ŞEKER", "Işık", "plain", "ğğğ"]) {
      expect(asciify(w)).toHaveLength(w.length);
      expect(asciify(asciify(w))).toBe(asciify(w));
    }
  });
});

describe("isSubsequence", () => {
  test("the letters of the short word in order inside the long one", () => {
    const table: [string, string, boolean][] = [
      ["", "", true], ["", "abc", true], ["abc", "abc", true], ["abc", "aXbXc", true], ["abc", "ab", false],
      ["abc", "cba", false], ["abc", "acb", false], ["aab", "ab", false], ["aab", "axab", true], ["a", "", false],
      ["yarn", "yarın", true], ["yarın", "yarn", false],
    ];
    for (const [short, long, expected] of table) expect([short, long, isSubsequence(short, long)]).toEqual([short, long, expected]);
  });
});

describe("buildIndex", () => {
  test("words are bucketed by their first three letters, in the order given; words of three letters or fewer are left out", () => {
    const index = buildIndex(["gelecek", "geldi", "gel", "ge", "", "gece", "güzel", "geri"]);
    expect([...index.keys()].sort()).toEqual(["gec", "gel", "ger", "güz"]);
    expect(index.get("gel")).toEqual(["gelecek", "geldi"]);
    expect(index.get("gec")).toEqual(["gece"]);
    expect(buildIndex([]).size).toBe(0);
  });

  test("a word of exactly four letters is kept", () => {
    expect(buildIndex(["abcd", "abc"]).get("abc")).toEqual(["abcd"]);
  });
});

describe("completeWord: more boundaries", () => {
  const index = buildIndex(["gelecek", "geldi", "istiyorum", "ışığı", "için", "something", "Istanbul", "şarkı", "şarkısı"]);

  test("the typed letters keep their case; capitals shout the rest back", () => {
    expect(completeWord("tr", "Yarın GELE", index, [])).toBe("CEK");
    expect(completeWord("tr", "Yarın Gele", index, [])).toBe("cek");
    expect(completeWord("tr", "yarın gele", index, [])).toBe("cek");
    expect(completeWord("en", "SOM", buildIndex(["something"]), [])).toBe("ETHING");
    // Shouting uses Turkish capitals: ı -> I, i -> İ.
    expect(completeWord("tr", "IŞI", index, [])).toBe("ĞI");
    expect(completeWord("tr", "İST", index, [])).toBe("İYORUM");
    expect(completeWord("tr", "İst", index, [])).toBe("iyorum");
  });

  test("only the characters being typed count: the word before is ignored, and non-letters end the word", () => {
    expect(completeWord("tr", "Yarın gelecek gele", index, [])).toBe("cek");
    expect(completeWord("tr", "gel.", index, [])).toBeNull();
    expect(completeWord("tr", "gel ", index, [])).toBeNull();
    expect(completeWord("tr", "gele1", index, [])).toBeNull();
    expect(completeWord("tr", "(gele", index, [])).toBe("cek");
    expect(completeWord("tr", "«gele", index, [])).toBe("cek");
    expect(completeWord("tr", "gel-gele", index, [])).toBe("cek");
  });

  test("no list loaded: only the writer's own words complete", () => {
    expect(completeWord("tr", "gele", null, [])).toBeNull();
    expect(completeWord("tr", "Sel", null, ["Selin"])).toBe("in");
  });

  test("a word that adds only one letter, or nothing, is not offered; two letters are", () => {
    const own = ["abcde"];
    expect(completeWord("tr", "abcde", null, own)).toBeNull();
    expect(completeWord("tr", "abcd", null, own)).toBeNull();
    expect(completeWord("tr", "abc", null, own)).toBe("de");
  });

  test("the writer's words win over the list, even when the list word is more common; the first that fits is used", () => {
    expect(completeWord("tr", "gel", index, ["gelincik", "gelişme"])).toBe("incik");
    expect(completeWord("tr", "gel", index, ["çiçek"])).toBe("ecek");
  });

  test("the writer's own word is matched without regard to case, and returned the way it is written", () => {
    expect(completeWord("tr", "sel", null, ["Selin"])).toBe("in");
    expect(completeWord("tr", "ıST", null, ["Istakoz"])).toBe("akoz");
    expect(completeWord("tr", "İzm", null, ["İzmir"])).toBe("ir");
  });

  test("every prefix of a listed word completes it, until fewer than two letters are left", () => {
    const words = ["gelecek", "istiyorum", "ışığı", "şarkısı", "güneş", "öğretmen", "çocuk", "Ağrı".toLocaleLowerCase("tr-TR")];
    const idx = buildIndex(words);
    for (const word of words) {
      for (let n = 1; n <= word.length; n++) {
        const typed = word.slice(0, n);
        const rest = completeWord("tr", `Bir ${typed}`, idx, []);
        if (n >= 3 && word.length - n >= 2) {
          expect([typed, rest]).toEqual([typed, word.slice(n)]);
          expect(typed + rest).toBe(word);
        } else {
          expect([typed, rest]).toEqual([typed, null]);
        }
      }
    }
  });

  test("a very long word typed is simply not found", () => {
    expect(completeWord("tr", "a".repeat(100000), index, [])).toBeNull();
  });
});

describe("personalWords: more boundaries", () => {
  test("only words of five or more letters used at least twice, most used first; ties in order of first use", () => {
    const text = "kırmızı mavi kırmızı sarı mavi yeşil yeşil yeşil kırmızı kuşlar kuşlar";
    expect(personalWords("tr", text, [])).toEqual(["kırmızı", "yeşil", "kuşlar"]);
    // four letters never count, nor does one use
    expect(personalWords("tr", "gece gece gece tekil", [])).toEqual([]);
    expect(personalWords("tr", "abcde abcde", [])).toEqual(["abcde"]);
    expect(personalWords("tr", "abcd abcd abcd", [])).toEqual([]);
  });

  test("names are split into words; words of three letters or fewer, and words with other characters, are dropped", () => {
    expect(personalWords("tr", "", ["Ali Yılmaz", "Selin", "Ay Işık-Su", "Ece", "Ada Lovelace"])).toEqual(["Yılmaz", "Selin", "Lovelace"]);
    expect(personalWords("tr", "", ["Zeki", "Bob"])).toEqual(["Zeki"]);
  });

  test("a name comes first and once, even when the text uses it; case doesn't make a second entry (Turkish İ and I included)", () => {
    expect(personalWords("tr", "gitti Selin geldi Selin", ["Selin"])).toEqual(["Selin"]);
    expect(personalWords("tr", "IŞIKLI IŞIKLI ışıklı ışıklı", ["Işıklı"])).toEqual(["Işıklı"]);
    expect(personalWords("tr", "", ["İzmir", "izmir", "IZMIR"])).toEqual(["İzmir", "IZMIR"]);
    expect(personalWords("tr", "sonra sonra Selin Selin", ["Selin"])).toEqual(["Selin", "sonra"]);
  });

  test("nothing in, nothing out", () => {
    expect(personalWords("tr", "", [])).toEqual([]);
    expect(personalWords("en", "   ", ["", "   "])).toEqual([]);
  });

  test("a huge text is counted in one pass", () => {
    const text = "merhaba dünya ".repeat(50000);
    expect(personalWords("tr", text, [])).toEqual(["merhaba", "dünya"]);
  });
});

describe("the word list: loading, once, and failing softly", () => {
  type Completion = typeof import("./completion");
  let mod: Completion;
  let fetchMock: ReturnType<typeof vi.fn>;
  const respond = (body: string, ok = true, status = 200) => ({ ok, status, text: async () => body });

  beforeEach(async () => {
    vi.resetModules();
    mod = await import("./completion");
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("before anything is loaded nothing is known", () => {
    expect(mod.loadedWords("tr")).toBeNull();
    expect(mod.knownWords("tr")).toBeNull();
    expect(mod.isCommonWord("tr", "gelecek")).toBe(false);
    expect(mod.nearCommonWords("tr", "yarn")).toEqual([]);
  });

  test("the list is fetched from the language's own file and read line by line, blanks and CRLF dropped, order kept", async () => {
    fetchMock.mockResolvedValue(respond("gelecek\r\ngeldi\n\n\nistiyorum\n"));
    const index = await mod.loadWords("tr");
    expect(fetchMock).toHaveBeenCalledWith("/words/tr.txt");
    expect(index?.get("gel")).toEqual(["gelecek", "geldi"]);
    expect([...mod.knownWords("tr")!]).toEqual(["gelecek", "geldi", "istiyorum"]);
    expect(mod.loadedWords("tr")).toBe(index);
    expect(mod.isCommonWord("tr", "geldi")).toBe(true);
    expect(mod.isCommonWord("tr", "Geldi")).toBe(false); // the list is lowercase: callers lower first
    expect(mod.isCommonWord("tr", "gelmedi")).toBe(false);
    // The other language is untouched.
    expect(mod.isCommonWord("en", "geldi")).toBe(false);
    expect(mod.loadedWords("en")).toBeNull();
  });

  test("a loaded list completes words", async () => {
    fetchMock.mockResolvedValue(respond("gelecek\ngeldi\n"));
    const index = await mod.loadWords("tr");
    expect(mod.completeWord("tr", "Yarın gel", index, [])).toBe("ecek");
  });

  test("asking again, even at the same moment, fetches once", async () => {
    fetchMock.mockResolvedValue(respond("gelecek\n"));
    const [a, b] = await Promise.all([mod.loadWords("tr"), mod.loadWords("tr")]);
    const c = await mod.loadWords("tr");
    expect(a).toBe(b);
    expect(a).toBe(c);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("each language is fetched on its own", async () => {
    fetchMock.mockImplementation(async (url: string) => respond(url.includes("/tr.") ? "gelecek\n" : "something\n"));
    await mod.loadWords("tr");
    await mod.loadWords("en");
    expect(fetchMock.mock.calls.map((c) => c[0]).sort()).toEqual(["/words/en.txt", "/words/tr.txt"]);
    expect(mod.isCommonWord("en", "something")).toBe(true);
    expect(mod.isCommonWord("tr", "something")).toBe(false);
  });

  test("an error status gives null and the next call tries again", async () => {
    fetchMock.mockResolvedValueOnce(respond("", false, 404)).mockResolvedValueOnce(respond("gelecek\n"));
    expect(await mod.loadWords("tr")).toBeNull();
    expect(mod.loadedWords("tr")).toBeNull();
    expect(mod.isCommonWord("tr", "gelecek")).toBe(false);
    const index = await mod.loadWords("tr");
    expect(index?.get("gel")).toEqual(["gelecek"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test("a network failure gives null and the next call tries again", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("offline")).mockResolvedValueOnce(respond("gelecek\n"));
    expect(await mod.loadWords("tr")).toBeNull();
    expect(await mod.loadWords("tr")).not.toBeNull();
  });

  test("an empty list loads as an empty index", async () => {
    fetchMock.mockResolvedValue(respond(""));
    const index = await mod.loadWords("tr");
    expect(index?.size).toBe(0);
    expect(mod.knownWords("tr")?.size).toBe(0);
  });

  describe("nearCommonWords", () => {
    beforeEach(async () => {
      fetchMock.mockResolvedValue(respond(["yarın", "yarım", "gideceğiz", "alacağız", "kitap", "kitaplık", "kitaplıklar", "kalem", "ağır", "agir"].join("\n")));
      await mod.loadWords("tr");
    });

    test("the same word written with its Turkish letters comes first", () => {
      expect(mod.nearCommonWords("tr", "gidecegiz")).toEqual(["gideceğiz"]);
      expect(mod.nearCommonWords("tr", "alacagiz")).toEqual(["alacağız"]);
      expect(mod.nearCommonWords("tr", "Gidecegiz")).toEqual(["gideceğiz"]);
    });

    test("a word with a letter or two skipped is found; three skipped, or a different start, is not", () => {
      expect(mod.nearCommonWords("tr", "yarn")).toEqual(["yarın"]); // yarım has no n
      expect(mod.nearCommonWords("tr", "ktap")).toEqual([]); // starts differently
      expect(mod.nearCommonWords("tr", "kitp")).toEqual(["kitap"]); // kitaplık: four letters more
      expect(mod.nearCommonWords("tr", "kit")).toEqual(["kitap"]); // two letters more is the most
      expect(mod.nearCommonWords("tr", "agir")).toEqual(["ağır", "agir"]);
    });

    test("the limit caps the answer", () => {
      expect(mod.nearCommonWords("tr", "yarn", 1)).toEqual(["yarın"]);
      expect(mod.nearCommonWords("tr", "yarn", 0)).toEqual([]);
    });

    test("nothing close gives nothing", () => {
      expect(mod.nearCommonWords("tr", "zzzz")).toEqual([]);
      expect(mod.nearCommonWords("en", "yarn")).toEqual([]);
    });
  });
});
