import { describe, expect, test } from "vitest";
import { clampInset, parseInset, stepInset } from "@/lib/useDraggable";

const box = { width: 200, height: 100, viewportWidth: 1000, viewportHeight: 600 };

describe("clampInset", () => {
  test("leaves a place that fits alone", () => {
    expect(clampInset({ right: 16, bottom: 16 }, box)).toEqual({ right: 16, bottom: 16 });
    expect(clampInset({ right: 400, bottom: 300 }, box)).toEqual({ right: 400, bottom: 300 });
  });

  test("keeps the box a margin away from every edge", () => {
    expect(clampInset({ right: -50, bottom: 0 }, box)).toEqual({ right: 8, bottom: 8 });
    expect(clampInset({ right: 5000, bottom: 5000 }, box)).toEqual({ right: 792, bottom: 492 });
  });

  test("a shrunken window pulls the box back on screen", () => {
    const small = { ...box, viewportWidth: 320, viewportHeight: 300 };
    expect(clampInset({ right: 700, bottom: 450 }, small)).toEqual({ right: 112, bottom: 192 });
  });

  test("a viewport too small for the box pins it to the margin", () => {
    expect(clampInset({ right: 40, bottom: 40 }, { ...box, viewportWidth: 150, viewportHeight: 90 })).toEqual({ right: 8, bottom: 8 });
  });
});

describe("parseInset", () => {
  test("reads what was saved", () => {
    expect(parseInset('{"right":120,"bottom":64}')).toEqual({ right: 120, bottom: 64 });
  });

  test("ignores anything unusable", () => {
    expect(parseInset(null)).toBeNull();
    expect(parseInset("")).toBeNull();
    expect(parseInset("not json")).toBeNull();
    expect(parseInset("null")).toBeNull();
    expect(parseInset('{"right":"1","bottom":2}')).toBeNull();
    expect(parseInset('{"right":1}')).toBeNull();
  });
});

describe("stepInset", () => {
  const at = { right: 100, bottom: 100 };

  test("arrows move the box that way, 16px or 64px with Shift", () => {
    expect(stepInset(at, "ArrowLeft", false)).toEqual({ right: 116, bottom: 100 });
    expect(stepInset(at, "ArrowRight", false)).toEqual({ right: 84, bottom: 100 });
    expect(stepInset(at, "ArrowUp", false)).toEqual({ right: 100, bottom: 116 });
    expect(stepInset(at, "ArrowDown", true)).toEqual({ right: 100, bottom: 36 });
  });

  test("other keys are not moves", () => {
    expect(stepInset(at, "Enter", false)).toBeNull();
  });
});

import { DEFAULT_INSET, EDGE_MARGIN } from "@/lib/useDraggable";

describe("clampInset: invariants", () => {
  const viewports = [{ viewportWidth: 1000, viewportHeight: 600 }, { viewportWidth: 320, viewportHeight: 480 }, { viewportWidth: 100, viewportHeight: 100 }];
  const sizes = [{ width: 50, height: 20 }, { width: 200, height: 100 }, { width: 400, height: 700 }];
  const values = [-1e9, -1, 0, 7, 8, 9, 16, 123.5, 400, 999, 1e9];

  test("the box is always as far inside as it can be, never past the margin, and the result is stable", () => {
    for (const vp of viewports) {
      for (const size of sizes) {
        const b = { ...size, ...vp };
        const maxRight = Math.max(EDGE_MARGIN, vp.viewportWidth - size.width - EDGE_MARGIN);
        const maxBottom = Math.max(EDGE_MARGIN, vp.viewportHeight - size.height - EDGE_MARGIN);
        for (const right of values) {
          for (const bottom of values) {
            const out = clampInset({ right, bottom }, b);
            expect(out.right).toBeGreaterThanOrEqual(EDGE_MARGIN);
            expect(out.right).toBeLessThanOrEqual(maxRight);
            expect(out.bottom).toBeGreaterThanOrEqual(EDGE_MARGIN);
            expect(out.bottom).toBeLessThanOrEqual(maxBottom);
            expect(clampInset(out, b)).toEqual(out);
            // A place that already fit is not moved.
            if (right >= EDGE_MARGIN && right <= maxRight) expect(out.right).toBe(right);
            if (bottom >= EDGE_MARGIN && bottom <= maxBottom) expect(out.bottom).toBe(bottom);
          }
        }
      }
    }
  });

  test("a custom margin is respected on every edge", () => {
    expect(clampInset({ right: 0, bottom: 0 }, box, 0)).toEqual({ right: 0, bottom: 0 });
    expect(clampInset({ right: 9999, bottom: 9999 }, box, 20)).toEqual({ right: 780, bottom: 480 });
  });

  test("the default corner fits an ordinary window", () => {
    expect(clampInset(DEFAULT_INSET, box)).toEqual(DEFAULT_INSET);
  });

  test("does not change the place it was given", () => {
    const place = { right: -5, bottom: 5000 };
    clampInset(place, box);
    expect(place).toEqual({ right: -5, bottom: 5000 });
  });
});

describe("parseInset: invariants", () => {
  test("a number that is not finite once parsed ('1e999') is refused", () => {
    expect(parseInset('{"right":1e999,"bottom":1}')).toBeNull();
    expect(parseInset('{"right":1,"bottom":-1e999}')).toBeNull();
  });

  test("other JSON shapes are refused", () => {
    for (const raw of ["[]", "[1,2]", "0", "true", '"{}"', "{}", '{"right":null,"bottom":1}', '{"right":"1","bottom":"2"}', '{"right":{},"bottom":1}', "{", "\u0000"]) {
      expect(parseInset(raw), raw).toBeNull();
    }
  });

  test("negative and fractional values are kept as saved (they are clamped when shown)", () => {
    expect(parseInset('{"right":-3.5,"bottom":0}')).toEqual({ right: -3.5, bottom: 0 });
  });

  test("extra keys are dropped", () => {
    expect(parseInset('{"right":1,"bottom":2,"evil":"x","__proto__":{"a":1}}')).toEqual({ right: 1, bottom: 2 });
  });

  test("round-trips what the hook saves", () => {
    for (const inset of [{ right: 0, bottom: 0 }, { right: 123.25, bottom: 8 }, { right: 1e6, bottom: -1e6 }]) {
      expect(parseInset(JSON.stringify(inset))).toEqual(inset);
    }
  });
});

describe("stepInset: invariants", () => {
  const at = { right: 100, bottom: 100 };

  test("opposite arrows undo each other, for both step sizes and any start", () => {
    for (const start of [at, { right: 0, bottom: 0 }, { right: -40, bottom: 3.5 }]) {
      for (const large of [false, true]) {
        expect(stepInset(stepInset(start, "ArrowLeft", large)!, "ArrowRight", large)).toEqual(start);
        expect(stepInset(stepInset(start, "ArrowUp", large)!, "ArrowDown", large)).toEqual(start);
      }
    }
  });

  test("an arrow moves only one axis, and the big step is four times the small one", () => {
    const small = stepInset(at, "ArrowLeft", false)!;
    const big = stepInset(at, "ArrowLeft", true)!;
    expect(small.bottom).toBe(at.bottom);
    expect(big.right - at.right).toBe(4 * (small.right - at.right));
    expect(stepInset(at, "ArrowDown", false)!.right).toBe(at.right);
  });

  test("keys that are not arrows are not moves: letters, Home, Escape, wrong case", () => {
    for (const key of ["a", "Home", "Escape", "Tab", " ", "", "arrowleft", "ARROWLEFT", "Left"]) expect(stepInset(at, key, false), key).toBeNull();
  });

  test("does not change the place it was given", () => {
    const place = { right: 1, bottom: 2 };
    stepInset(place, "ArrowLeft", false);
    expect(place).toEqual({ right: 1, bottom: 2 });
  });
});
