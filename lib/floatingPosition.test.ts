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

import { afterEach, vi } from "vitest";
import { anchorOfRange } from "@/lib/floatingPosition";

describe("placeFloating (boundaries and invariants)", () => {
  test("exactly the margin above still fits above; one pixel less goes below", () => {
    // aboveTop = y - gap - height = 8 → fits.
    expect(placeFloating(anchor(58, 78), size, viewport, "above", 10).side).toBe("above");
    expect(placeFloating(anchor(57, 77), size, viewport, "above", 10).side).toBe("below");
  });

  test("exactly the margin below still fits below; one pixel more goes above", () => {
    // belowTop + height = y + gap + 40 = 792 → fits.
    expect(placeFloating(anchor(700, 742), size, viewport, "below", 10).side).toBe("below");
    expect(placeFloating(anchor(700, 743), size, viewport, "below", 10).side).toBe("above");
  });

  test("when it fits on both sides the preferred side is kept, and a custom margin moves the limits", () => {
    expect(placeFloating(anchor(400, 420), size, viewport, "above", 10).side).toBe("above");
    expect(placeFloating(anchor(400, 420), size, viewport, "below", 10).side).toBe("below");
    expect(placeFloating(anchor(58, 78), size, viewport, "above", 10, 20).side).toBe("below");
    expect(placeFloating(anchor(58, 78), size, viewport, "above", 10, 20).left).toBe(100);
  });

  test("with no room on either side the preferred side is kept", () => {
    const tall = { width: 200, height: 780 };
    expect(placeFloating(anchor(400, 420), tall, viewport, "above", 10).side).toBe("above");
    expect(placeFloating(anchor(400, 420), tall, viewport, "below", 10).side).toBe("below");
  });

  test("a box above is centred on the first line, one below on the last line", () => {
    const a = { top: { x: 150, y: 300 }, bottom: { x: 250, y: 320 } };
    expect(placeFloating(a, size, viewport, "above", 10).left).toBe(50);
    expect(placeFloating(a, size, viewport, "below", 10).left).toBe(150);
  });

  test("over a grid of selections the box is always whole inside the viewport (when it can be)", () => {
    for (const w of [300, 400, 1280]) {
      for (const h of [200, 800]) {
        for (const boxSize of [{ width: 120, height: 30 }, { width: 280, height: 90 }]) {
          for (let x = -50; x <= w + 50; x += 37) {
            for (let y = -40; y <= h + 40; y += 29) {
              for (const prefer of ["above", "below"] as const) {
                const p = placeFloating(anchor(y, y + 18, x), boxSize, { width: w, height: h }, prefer, 12);
                expect(p.left).toBeGreaterThanOrEqual(8);
                expect(p.left + boxSize.width).toBeLessThanOrEqual(w - 8);
                expect(p.top).toBeGreaterThanOrEqual(8);
                expect(p.top + boxSize.height).toBeLessThanOrEqual(h - 8);
              }
            }
          }
        }
      }
    }
  });
});

describe("anchorOfRange", () => {
  afterEach(() => vi.unstubAllGlobals());
  const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height });
  const rangeOfRects = (rects: ReturnType<typeof rect>[]) => ({ getClientRects: () => rects }) as unknown as Range;

  test("is the middle of the first line's top and of the last line's bottom", () => {
    vi.stubGlobal("window", { innerHeight: 800 });
    const a = anchorOfRange(rangeOfRects([rect(100, 200, 300, 20), rect(0, 220, 80, 20), rect(0, 240, 120, 20)]));
    expect(a).toEqual({ top: { x: 250, y: 200 }, bottom: { x: 60, y: 260 } });
  });

  test("empty-width rects (line breaks) are ignored", () => {
    vi.stubGlobal("window", { innerHeight: 800 });
    const a = anchorOfRange(rangeOfRects([rect(5, 5, 0, 20), rect(100, 200, 100, 20), rect(300, 220, 0, 20)]));
    expect(a).toEqual({ top: { x: 150, y: 200 }, bottom: { x: 150, y: 220 } });
  });

  test("words that are not on screen have no anchor", () => {
    vi.stubGlobal("window", { innerHeight: 800 });
    expect(anchorOfRange(rangeOfRects([]))).toBeNull();
    expect(anchorOfRange(rangeOfRects([rect(0, 0, 0, 10)]))).toBeNull();
    // Scrolled above: the last line ends above the top edge.
    expect(anchorOfRange(rangeOfRects([rect(10, -50, 100, 20)]))).toBeNull();
    // Scrolled below: the first line starts under the bottom edge.
    expect(anchorOfRange(rangeOfRects([rect(10, 801, 100, 20)]))).toBeNull();
  });

  test("a line touching an edge still counts as on screen", () => {
    vi.stubGlobal("window", { innerHeight: 800 });
    expect(anchorOfRange(rangeOfRects([rect(10, -20, 100, 20)]))).not.toBeNull();
    expect(anchorOfRange(rangeOfRects([rect(10, 800, 100, 20)]))).not.toBeNull();
  });
});
