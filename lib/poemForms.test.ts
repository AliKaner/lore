import { describe, expect, test } from "vitest";
import { FREE_FORM, POEM_FORMS, POEM_SCHEMES, formById, schemeById, stanzaHtml } from "./poemForms";
import { analyzeStanza, schemeMisses } from "./poetry";

describe("poem forms", () => {
  test("a form saved in a poem block is found by its id; an unknown one reads as free verse", () => {
    expect(formById("haiku").meter("tr")).toEqual([5, 7, 5]);
    expect(formById("sonnet").meter("en")).toEqual([10]);
    expect(formById("sonnet").meter("tr")).toEqual([11]);
    expect(formById(null)).toBe(FREE_FORM);
    expect(formById("from-the-future")).toBe(FREE_FORM);
  });

  test("a form's stanza as html", () => {
    expect(stanzaHtml(formById("haiku"))).toBe("<p><br><br></p>");
    expect(POEM_FORMS.every((form) => form.lines > 0)).toBe(true);
  });

  test("rhyme scheme targets are letters, with x for a free line", () => {
    for (const scheme of POEM_SCHEMES) expect(scheme.id).toMatch(/^[a-dx]+$/u);
    expect(schemeById("abab")?.label).toBe("Çapraz uyak");
    expect(schemeById("nonsense")).toBeNull();
    expect(schemeById(null)).toBeNull();
  });
});

describe("poem forms: invariants", () => {
  test("ids are unique and every form is found by its own id", () => {
    const ids = POEM_FORMS.map((form) => form.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const form of POEM_FORMS) expect(formById(form.id)).toBe(form);
  });

  test("a missing, empty or odd id reads as free verse, never throws", () => {
    for (const id of [undefined, null, "", " ", "HAIKU", "haiku ", "__proto__", "constructor", "toString"]) expect(formById(id)).toBe(FREE_FORM);
  });

  test("free verse has no meter; the others ask for positive whole syllable counts that divide the stanza", () => {
    expect(FREE_FORM.meter("tr")).toBeNull();
    expect(FREE_FORM.meter("en")).toBeNull();
    for (const form of POEM_FORMS.filter((f) => f !== FREE_FORM)) {
      for (const lang of ["tr", "en"] as const) {
        const meter = form.meter(lang)!;
        expect(meter.length).toBeGreaterThan(0);
        for (const n of meter) expect(Number.isInteger(n) && n > 0).toBe(true);
        expect([form.id, lang, form.lines % meter.length]).toEqual([form.id, lang, 0]);
      }
    }
  });

  test("only the sonnet's meter depends on the language: ten in English, eleven in Turkish", () => {
    for (const form of POEM_FORMS) {
      if (form.id === "sonnet") expect(form.meter("en")).not.toEqual(form.meter("tr"));
      else expect(form.meter("en")).toEqual(form.meter("tr"));
    }
    expect(formById("koshma").meter("tr")).toEqual([11]);
    expect(formById("quatrain").meter("tr")).toEqual([8]);
    expect(formById("ghazal").meter("tr")).toEqual([11]);
    expect(formById("sonnet").lines).toBe(14);
  });

  test("a form's stanza has one line break fewer than lines, and starts and ends in one paragraph", () => {
    for (const form of POEM_FORMS) {
      const html = stanzaHtml(form);
      expect(html.match(/<br>/gu) ?? []).toHaveLength(form.lines - 1);
      expect(html.startsWith("<p>") && html.endsWith("</p>")).toBe(true);
      expect(html.replace(/<\/?p>|<br>/gu, "")).toBe("");
    }
    expect(stanzaHtml({ ...formById("haiku"), lines: 1 })).toBe("<p></p>");
  });
});

describe("poem rhyme schemes: invariants", () => {
  test("ids are unique, and a scheme is found by its own id only", () => {
    const ids = POEM_SCHEMES.map((scheme) => scheme.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const scheme of POEM_SCHEMES) expect(schemeById(scheme.id)).toBe(scheme);
    for (const id of ["", "ABAB", "abab ", "__proto__", undefined]) expect(schemeById(id)).toBeNull();
  });

  test("letters appear in order from a, with no gaps", () => {
    for (const scheme of POEM_SCHEMES) {
      const letters = [...new Set(scheme.id.replace(/x/gu, ""))];
      expect([scheme.id, letters.join("")]).toEqual([scheme.id, "abcdefgh".slice(0, letters.length)]);
    }
  });

  test("a scheme fits the lines of a stanza: its length divides the lines of the quatrain-like forms", () => {
    for (const scheme of POEM_SCHEMES) expect(formById("quatrain").lines % scheme.id.length).toBe(0);
  });

  test("a stanza that follows a scheme is named for it by the poetry aid and has no misses", () => {
    const A = ["Gönlüm yine yandı", "Ateşe kandı"];
    const B = ["Bir kara gece", "Yine bir hece"];
    const stanzas: Record<string, string[]> = {
      aa: A,
      aabb: [...A, ...B],
      abab: [A[0], B[0], A[1], B[1]],
      abba: [A[0], B[0], B[1], A[1]],
    };
    for (const scheme of POEM_SCHEMES.filter((s) => s.id !== "aaxa")) {
      const info = analyzeStanza("tr", stanzas[scheme.id]);
      expect([scheme.id, info.scheme]).toEqual([scheme.id, scheme.id]);
      expect([scheme.id, info.name]).toEqual([scheme.id, scheme.label.toLocaleLowerCase("tr-TR")]);
      expect(schemeMisses(scheme.id, info)).toEqual([]);
    }
    // The mani/rubai scheme: the third line is free.
    const aaxa = analyzeStanza("tr", ["Çıkayım yüksek dağa", "Seslenirim ben bağa", "Gönlüm çok yorgun bugün", "Hasret kalmışım yağa"]);
    expect(schemeMisses("aaxa", aaxa)).toEqual([]);
    expect(schemeMisses("abab", aaxa)).not.toEqual([]);
  });
});
