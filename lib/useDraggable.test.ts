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
