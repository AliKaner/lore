import { describe, expect, test } from "vitest";
import { BADGES } from "@/convex/badges";
import { BADGE_OWL_MARKUP } from "@/lib/badgeOwls";
import { xmlProblem } from "@/lib/xmlCheck.testutil";

describe("badge owl artwork", () => {
  test("every badge the server can award has an owl, plus one for locked badges, and nothing else", () => {
    expect(Object.keys(BADGE_OWL_MARKUP).sort()).toEqual([...BADGES, "locked"].sort());
  });

  // The markup is injected with dangerouslySetInnerHTML, so it must stay
  // inert drawing instructions.
  test("markup is well-formed SVG parts with nothing active in it", () => {
    for (const [id, markup] of Object.entries(BADGE_OWL_MARKUP)) {
      expect(xmlProblem(`<svg>${markup}</svg>`), id).toBeNull();
      expect(markup, id).not.toMatch(/<script|<foreignObject|<iframe|<style|<image|<use|javascript:/iu);
      expect(markup, id).not.toMatch(/\son\w+\s*=/iu);
      expect(markup, id).not.toMatch(/\s(href|xlink:href)\s*=/iu);
    }
  });

  test("it carries no ids (several owls share a page) and no fixed colours (the theme paints them)", () => {
    for (const [id, markup] of Object.entries(BADGE_OWL_MARKUP)) {
      expect(markup, id).not.toMatch(/\sid="/u);
      expect(markup, id).not.toMatch(/(?:fill|stroke)="(?!none)[^"]*"/u);
      expect(markup, id).not.toMatch(/#[0-9a-f]{3,8}\b/iu);
    }
  });

  test("each owl is the mascot with its parts: body, wings and a prop layer", () => {
    for (const [id, markup] of Object.entries(BADGE_OWL_MARKUP)) {
      for (const part of ["prop-back", "owl", "body"]) expect(markup, `${id}: ${part}`).toContain(`data-part="${part}"`);
    }
  });

  test("the locked owl differs from every earned one", () => {
    const others = new Set(Object.entries(BADGE_OWL_MARKUP).filter(([id]) => id !== "locked").map(([, m]) => m));
    expect(others.has(BADGE_OWL_MARKUP.locked)).toBe(false);
  });
});
