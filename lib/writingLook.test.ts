// @vitest-environment node
import { describe, expect, test } from "vitest";
import { LOOK_DEFAULTS, isDefaultLook, lookStyle } from "@/lib/writingLook";

describe("writing look", () => {
  test("the default look is the sheet as it always was", () => {
    expect(isDefaultLook(LOOK_DEFAULTS)).toBe(true);
    const style = lookStyle(LOOK_DEFAULTS) as Record<string, string>;
    expect(style["--look-width"]).toBe("42rem");
    expect(style["--look-leading"]).toBe("1.9");
    // The book typeface is the page's own, so none is forced.
    expect(style["--look-font"]).toBeUndefined();
  });

  test("a chosen typeface and size become variables, scaled to the face", () => {
    const style = lookStyle({ ...LOOK_DEFAULTS, font: "mono", size: 20, width: "wide", align: "justify" }) as Record<string, string>;
    expect(style["--look-font"]).toContain("monospace");
    expect(style["--look-size"]).toBe(`${(20 * 0.9) / 16}rem`);
    expect(style["--look-width"]).toBe("54rem");
    expect(style["--look-align"]).toBe("justify");
    expect(isDefaultLook({ ...LOOK_DEFAULTS, size: 20 })).toBe(false);
  });
});
