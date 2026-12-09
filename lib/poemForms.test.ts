import { describe, expect, test } from "vitest";
import { FREE_FORM, POEM_FORMS, POEM_SCHEMES, formById, schemeById, stanzaHtml } from "./poemForms";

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
