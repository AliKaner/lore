import { describe, expect, test } from "vitest";
import { EN } from "@/lib/i18n/en";
import { intlLocale, translate } from "@/lib/translate";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale } from "@/lib/locale";

const placeholders = (text: string) => [...new Set([...text.matchAll(/\{(\w+)\}/gu)].map((m) => m[1]))].sort();

describe("translate: Turkish is the source text", () => {
  test("returns the text as is, filling {placeholders}", () => {
    expect(translate("tr", "Merhaba")).toBe("Merhaba");
    expect(translate("tr", "{n} kelime", { n: 3 })).toBe("3 kelime");
    expect(translate("tr", "{a} ve {a} ve {b}", { a: "x", b: 2 })).toBe("x ve x ve 2");
  });

  test("a placeholder without a value is left visible rather than becoming 'undefined'", () => {
    expect(translate("tr", "{n} kelime")).toBe("{n} kelime");
    expect(translate("tr", "{n} {m}", { n: 1 })).toBe("1 {m}");
  });

  test("zero and empty-string values are filled, not treated as missing", () => {
    expect(translate("tr", "{n} kelime", { n: 0 })).toBe("0 kelime");
    expect(translate("tr", "[{s}]", { s: "" })).toBe("[]");
  });

  test("values containing $ patterns or braces are inserted literally", () => {
    expect(translate("tr", "ad: {name}", { name: "$& $1 {n}" })).toBe("ad: $& $1 {n}");
  });

  test("Turkish never consults the English table", () => {
    expect(translate("tr", "Giriş yapmalısın.")).toBe("Giriş yapmalısın.");
  });
});

describe("translate: English", () => {
  test("uses the table entry and fills its placeholders", () => {
    expect(translate("en", "~1 dk")).toBe("~1 min");
    expect(translate("en", "~{n} dk", { n: 5 })).toBe("~5 min");
  });

  test("function entries get the variables (plurals)", () => {
    expect(translate("en", "{n} kelime", { n: 1 })).toBe("1 word");
    expect(translate("en", "{n} kelime", { n: 0 })).toBe("0 words");
    expect(translate("en", "{n} kelime", { n: "1" })).toBe("1 word");
  });

  test("a text missing from the table falls back to the Turkish text, still filled", () => {
    expect(translate("en", "Bu cümle sözlükte yok {n}", { n: 4 })).toBe("Bu cümle sözlükte yok 4");
  });

  test("a wrapped server error is unwrapped and matched by its own message", () => {
    const wrapped = "[CONVEX M(books:update)] [Request ID: abc] Server Error\nUncaught Error: Giriş yapmalısın.\n    at handler (../convex/x.ts:1:1)";
    expect(translate("en", wrapped)).toBe("You need to sign in.");
    // Unknown wrapped message: the bare Turkish message shows, not the stack.
    expect(translate("en", "Server Error\nUncaught Error: Bilinmeyen hata  \n  at x")).toBe("Bilinmeyen hata");
  });

  test("a wrapped message that is itself a table key is used whole first", () => {
    const key = Object.keys(EN).find((k) => typeof EN[k] === "string" && !k.includes("{"))!;
    expect(translate("en", key)).toBe(EN[key]);
  });

  test("does not read inherited object properties as translations", () => {
    for (const text of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
      expect(translate("en", text)).toBe(text);
    }
  });
});

describe("the English table, structurally", () => {
  const entries = Object.entries(EN);

  test("it is not empty and has no blank keys or values", () => {
    expect(entries.length).toBeGreaterThan(500);
    for (const [key, value] of entries) {
      expect(key.trim(), JSON.stringify(key)).not.toBe("");
      if (typeof value === "string") expect(value.trim(), key).not.toBe("");
    }
  });

  test("a string translation uses exactly the placeholders of its source", () => {
    const bad = entries
      .filter(([key, value]) => typeof value === "string" && placeholders(key).join() !== placeholders(value).join())
      .map(([key, value]) => `${key} -> ${value}`);
    expect(bad).toEqual([]);
  });

  test("a function translation returns text for the placeholders of its source", () => {
    const bad: string[] = [];
    for (const [key, value] of entries) {
      if (typeof value !== "function") continue;
      const names = placeholders(key);
      for (const sample of [0, 1, 2, 11]) {
        const vars = Object.fromEntries(names.map((n) => [n, sample]));
        const out = value(vars);
        if (typeof out !== "string" || out.trim() === "" || out.includes("undefined") || out.includes("NaN")) bad.push(`${key} (${sample}) -> ${String(out)}`);
      }
    }
    expect(bad).toEqual([]);
  });

  test("English keeps a Turkish-only letter (ç ğ ı ş İ) only in a name carried over from its source", () => {
    // A word like "Rıza" or the poem form "Koşma" stays; an untranslated phrase does not.
    const bad = entries
      .filter(([key, value]) => {
        if (typeof value !== "string") return false;
        const words = value.match(/[\p{L}]*[çğışÇĞİŞ][\p{L}]*/gu) ?? [];
        return words.some((word) => !key.includes(word));
      })
      .map(([key, value]) => `${key} -> ${value}`);
    expect(bad).toEqual([]);
  });
});

describe("locale helpers", () => {
  test("isLocale accepts only the two languages", () => {
    expect(isLocale("tr")).toBe(true);
    expect(isLocale("en")).toBe(true);
    for (const bad of ["EN", "de", "", null, undefined, 1, {}, "tr-TR"]) expect(isLocale(bad)).toBe(false);
  });

  test("the default language is a supported one and the cookie name is stable", () => {
    expect(isLocale(DEFAULT_LOCALE)).toBe(true);
    expect(LOCALE_COOKIE).toBe("booktion-dil");
  });

  test("intlLocale maps to a region the Intl APIs know", () => {
    expect(intlLocale("en")).toBe("en-GB");
    expect(intlLocale("tr")).toBe("tr-TR");
    for (const locale of ["en", "tr"] as const) expect(() => new Intl.NumberFormat(intlLocale(locale))).not.toThrow();
  });

  test("Turkish case mapping through intlLocale keeps dotted and dotless i apart", () => {
    expect("IĞDIR İSTANBUL".toLocaleLowerCase(intlLocale("tr"))).toBe("ığdır istanbul");
    expect("IĞDIR İSTANBUL".toLocaleLowerCase(intlLocale("en"))).not.toBe("ığdır istanbul");
  });
});
