import { describe, expect, test } from "vitest";
import { FREE_THEMES, isFreeTheme, themeValidator } from "./themes";

function literalsOf(validator: { kind: string; value?: unknown; members?: unknown[] }): string[] {
  if (validator.kind === "literal") return [String(validator.value)];
  expect(validator.kind).toBe("union");
  return (validator.members as (typeof validator)[]).flatMap(literalsOf);
}

describe("themes", () => {
  const all = literalsOf(themeValidator);

  test("theme ids are unique, lowercase slugs", () => {
    expect(new Set(all).size).toBe(all.length);
    for (const id of all) expect(id).toMatch(/^[a-z]+$/);
  });

  test("free themes are valid ids, without duplicates, and include the default", () => {
    for (const id of FREE_THEMES) expect(all).toContain(id);
    expect(new Set(FREE_THEMES).size).toBe(FREE_THEMES.length);
    expect(isFreeTheme("booktion")).toBe(true);
    expect(FREE_THEMES.sort()).toEqual(["booktion", "karanlik"]);
  });

  test("every other theme is Plus-only", () => {
    const paid = all.filter((id) => !isFreeTheme(id as "booktion"));
    expect(paid.length).toBe(all.length - FREE_THEMES.length);
    expect(paid).toContain("cilek");
    expect(isFreeTheme("terminal")).toBe(false);
  });
});
