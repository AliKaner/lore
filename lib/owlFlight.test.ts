import { afterEach, describe, expect, test, vi } from "vitest";
import { boxOf, flightFrame, flightKeyframes, type Box } from "@/lib/owlFlight";

const VW = 1200;
const VH = 800;
const MARGIN = 14;

function inViewport() {
  vi.stubGlobal("window", { innerWidth: VW, innerHeight: VH });
}
afterEach(() => vi.unstubAllGlobals());

// translate(x px, y px) rotate(r deg) scale(sx, sy)
function parse(frame: Keyframe) {
  const m = /translate\((-?[\d.e+-]+)px, (-?[\d.e+-]+)px\) rotate\((-?[\d.e+-]+)deg\) scale\((-?[\d.e+-]+), (-?[\d.e+-]+)\)/u.exec(String(frame.transform));
  if (!m) throw new Error(`unparsable transform ${String(frame.transform)}`);
  const [x, y, rotate, sx, sy] = m.slice(1).map(Number);
  return { x, y, rotate, sx, sy };
}

const from: Box = { x: 100, y: 500, w: 80, h: 80 };
const to: Box = { x: 900, y: 200, w: 40, h: 40 };

describe("flightKeyframes", () => {
  test("41 keyframes with offsets 0..1 in order, every transform finite", () => {
    inViewport();
    const frames = flightKeyframes(from, to, 0.3);
    expect(frames).toHaveLength(41);
    expect(frames[0].offset).toBe(0);
    expect(frames[40].offset).toBe(1);
    for (let i = 1; i < frames.length; i++) expect(frames[i].offset as number).toBeGreaterThan(frames[i - 1].offset as number);
    for (const frame of frames) for (const value of Object.values(parse(frame))) expect(Number.isFinite(value)).toBe(true);
  });

  test("starts on the first box and lands centred on the second, at the second's size", () => {
    inViewport();
    const frames = flightKeyframes(from, to, 0.3);
    const first = parse(frames[0]);
    expect(first.x).toBeCloseTo(from.x, 6);
    expect(first.y).toBeCloseTo(from.y, 6);
    expect(Math.abs(first.sy)).toBeCloseTo(1, 6);
    const last = parse(frames[40]);
    // Element keeps its own size and is scaled about its centre: centre = translate + size/2.
    expect(last.x + from.w / 2).toBeCloseTo(to.x + to.w / 2, 4);
    expect(last.y + from.h / 2).toBeCloseTo(to.y + to.h / 2, 4);
    expect(last.sy).toBeCloseTo(to.w / from.w, 6);
  });

  test("faces the way it flies: left-bound flies with a positive x scale, right-bound mirrored", () => {
    inViewport();
    const right = flightKeyframes({ ...from, x: 100 }, { ...to, x: 900 }, 0.3);
    const left = flightKeyframes({ ...from, x: 900 }, { ...to, x: 100 }, 0.3);
    expect(parse(right[20]).sx).toBeLessThan(0);
    expect(parse(left[20]).sx).toBeGreaterThan(0);
  });

  test("it turns toward the side view mid-flight (narrower than at the ends), and pitch stays within ±26°", () => {
    inViewport();
    const frames = flightKeyframes(from, from, 0.3).map(parse);
    expect(Math.abs(frames[10].sx)).toBeLessThan(Math.abs(frames[0].sx));
    const swoop = flightKeyframes(from, { ...to, y: 0 }, 1.5).map(parse);
    for (const f of swoop) expect(Math.abs(f.rotate)).toBeLessThanOrEqual(26 + 1e-9);
  });

  test("every frame keeps the whole owl on screen, even for end points near or past the edges", () => {
    inViewport();
    const cases: [Box, Box][] = [
      [from, to],
      [{ x: -50, y: -50, w: 80, h: 80 }, { x: VW - 10, y: VH - 10, w: 60, h: 60 }],
      [{ x: VW - 80, y: 0, w: 80, h: 80 }, { x: 0, y: VH - 80, w: 80, h: 80 }],
      [{ x: 600, y: 0, w: 100, h: 100 }, { x: 650, y: 0, w: 100, h: 100 }],
    ];
    for (const [a, b] of cases) {
      for (const lift of [0, 0.3, 1]) {
        for (const frame of flightKeyframes(a, b, lift)) {
          const { x, y, sy } = parse(frame);
          const w = a.w * Math.abs(sy);
          const h = a.h * Math.abs(sy);
          const cx = x + a.w / 2;
          const cy = y + a.h / 2;
          expect(cx).toBeGreaterThanOrEqual(w / 2 + MARGIN - 1e-6);
          expect(cx).toBeLessThanOrEqual(VW - w / 2 - MARGIN + 1e-6);
          expect(cy).toBeGreaterThanOrEqual(h / 2 + MARGIN - 1e-6);
          expect(cy).toBeLessThanOrEqual(VH - h / 2 - MARGIN + 1e-6);
        }
      }
    }
  });

  test("a higher lift arcs higher between the same two points", () => {
    inViewport();
    const lowest = (lift: number) => Math.min(...flightKeyframes({ x: 100, y: 600, w: 60, h: 60 }, { x: 1000, y: 600, w: 60, h: 60 }, lift).map((f) => parse(f).y));
    expect(lowest(0.6)).toBeLessThan(lowest(0.1));
  });

  test("flying to the same spot does not produce NaN (zero distance)", () => {
    inViewport();
    for (const frame of flightKeyframes(from, from, 0.3)) for (const v of Object.values(parse(frame))) expect(Number.isNaN(v)).toBe(false);
  });
});

describe("flightFrame", () => {
  test("front-on at take-off and landing, side-on in between", () => {
    const D = 1000;
    expect(flightFrame(0, D)).toMatch(/^fly-/u);
    expect(flightFrame(119, D)).toMatch(/^fly-/u);
    expect(flightFrame(500, D)).toMatch(/^side-/u);
    expect(flightFrame(860, D)).toMatch(/^side-/u);
    expect(flightFrame(870, D)).toMatch(/^fly-/u);
    expect(flightFrame(1000, D)).toMatch(/^fly-/u);
  });

  test("the wings flap every 90ms: a then b then a", () => {
    const D = 10_000;
    expect(flightFrame(0, D)).toBe("fly-a");
    expect(flightFrame(89, D)).toBe("fly-a");
    expect(flightFrame(90, D)).toBe("fly-b");
    expect(flightFrame(180, D)).toBe("fly-a");
    expect(flightFrame(5000, D)).toBe("side-b"); // floor(5000/90) = 55, odd
    expect(flightFrame(5040, D)).toBe("side-a"); // 56, even
  });
});

describe("boxOf", () => {
  test("is the element's rectangle in x/y/w/h form", () => {
    const el = { getBoundingClientRect: () => ({ left: 12, top: 34, width: 56, height: 78 }) } as unknown as Element;
    expect(boxOf(el)).toEqual({ x: 12, y: 34, w: 56, h: 78 });
  });
});
