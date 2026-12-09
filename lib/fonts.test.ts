// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { FONT_GROUPS, FONTS, fontById, isFontId } from "@/lib/fonts";

const loaders = readFileSync(path.resolve(__dirname, "../app/fonts.ts"), "utf8");

describe("font catalog", () => {
  test("ids are unique and every face is in a known group", () => {
    expect(new Set(FONTS.map((font) => font.id)).size).toBe(FONTS.length);
    const groups = FONT_GROUPS.map((group) => group.id) as string[];
    for (const font of FONTS) expect(groups).toContain(font.group);
  });

  test("every loaded family is defined in app/fonts.ts and ends in a generic family", () => {
    for (const font of FONTS) {
      const variable = /var\((--font-[\w-]+)\)/u.exec(font.css)?.[1];
      if (variable) expect(loaders).toContain(`variable: "${variable}"`);
      expect(font.css).toMatch(/(serif|sans-serif|monospace|cursive)$/u);
    }
  });

  test("the choosable families are not preloaded, and carry latin-ext", () => {
    const calls = loaders.split(/\n(?=const \w+ = )/u).filter((block) => block.includes("preload: false"));
    expect(calls.length).toBe(FONTS.filter((font) => font.css.includes("var(--font-") && !["literata", "garamond"].includes(font.id)).length);
    for (const block of calls) expect(block).toContain('"latin-ext"');
  });

  test("an unknown id gives the fallback", () => {
    expect(isFontId("garamond")).toBe(true);
    expect(isFontId("comic-sans")).toBe(false);
    expect(fontById("comic-sans").id).toBe("literata");
    expect(fontById("comic-sans", "garamond").id).toBe("garamond");
  });
});
