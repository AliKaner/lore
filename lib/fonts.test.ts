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

describe("font catalog rules", () => {
  test("every group has at least one face, and the reading group can set body text in every face", () => {
    for (const group of FONT_GROUPS) {
      expect(FONTS.filter((font) => font.group === group.id).length, group.id).toBeGreaterThan(0);
    }
    for (const font of FONTS.filter((f) => f.group === "reading")) expect(font, font.id).not.toHaveProperty("titleOnly");
  });

  test("ids and labels are unique, every face has css and a sane scale", () => {
    expect(new Set(FONTS.map((f) => f.label)).size).toBe(FONTS.length);
    for (const font of FONTS) {
      expect(font.css.trim(), font.id).not.toBe("");
      expect(font.scale, font.id).toBeGreaterThanOrEqual(0.7);
      expect(font.scale, font.id).toBeLessThanOrEqual(1.3);
    }
  });

  test("the faces used as defaults for body text are never title-only", async () => {
    const { LOOK_DEFAULTS } = await import("@/lib/writingLook");
    const { EDITORIAL_DEFAULTS } = await import("@/lib/editorial");
    for (const id of [LOOK_DEFAULTS.font, EDITORIAL_DEFAULTS.bodyFont, "literata"]) {
      expect(fontById(id)).not.toHaveProperty("titleOnly");
    }
    // The editorial title face may be ornate, but must exist.
    expect(isFontId(EDITORIAL_DEFAULTS.titleFont)).toBe(true);
  });

  test("title-only faces are the display ones (script, gothic or wide display), never the reading group", () => {
    const titleOnly = FONTS.filter((f) => "titleOnly" in f);
    expect(titleOnly.length).toBeGreaterThan(0);
    for (const font of titleOnly) expect(font.group, font.id).not.toBe("reading");
  });

  test("ids from inherited object properties or non-strings are not fonts", () => {
    for (const bad of ["constructor", "toString", "__proto__", "", null, undefined, 3, {}]) {
      expect(isFontId(bad)).toBe(false);
      expect(fontById(bad).id).toBe("literata");
    }
  });

  test("fontById gives the requested fallback for an unknown id and ignores it for a known one", () => {
    expect(fontById("nope", "mono").id).toBe("mono");
    expect(fontById("sans", "mono").id).toBe("sans");
  });
});
