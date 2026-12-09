import { describe, expect, test } from "vitest";
import { placeFloating } from "@/lib/floatingPosition";

const viewport = { width: 400, height: 800 };
const size = { width: 200, height: 40 };
const anchor = (top: number, bottom: number, x = 200) => ({ top: { x, y: top }, bottom: { x, y: bottom } });

describe("placeFloating", () => {
  test("sits above the selection, centred on it", () => {
    expect(placeFloating(anchor(300, 320), size, viewport, "above", 10)).toEqual({ left: 100, top: 250, side: "above" });
  });

  test("goes below when there is no room above", () => {
    const placed = placeFloating(anchor(20, 40), size, viewport, "above", 10);
    expect(placed).toEqual({ left: 100, top: 50, side: "below" });
  });

  test("prefers below on touch, with a larger gap for the selection handles", () => {
    expect(placeFloating(anchor(300, 320), size, viewport, "below", 36)).toEqual({ left: 100, top: 356, side: "below" });
  });

  test("comes back above when below is off the screen", () => {
    expect(placeFloating(anchor(740, 760), size, viewport, "below", 36).side).toBe("above");
  });

  test("never leaves the viewport sideways", () => {
    expect(placeFloating(anchor(300, 320, 5), size, viewport, "above", 10).left).toBe(8);
    expect(placeFloating(anchor(300, 320, 395), size, viewport, "above", 10).left).toBe(192);
  });

  test("a box wider than the viewport pins to the left margin", () => {
    expect(placeFloating(anchor(300, 320), { width: 500, height: 40 }, viewport, "above", 10).left).toBe(8);
  });

  test("with room nowhere it stays on screen", () => {
    const placed = placeFloating(anchor(10, 790), { width: 200, height: 780 }, viewport, "above", 10);
    expect(placed.top).toBeGreaterThanOrEqual(8);
    expect(placed.top + 780).toBeLessThanOrEqual(792);
  });
});
