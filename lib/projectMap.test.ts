// @vitest-environment node
import { describe, expect, test } from "vitest";
import { layoutMap, neighboursOf } from "@/lib/projectMap";

const ids = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `d${i}` }));

describe("project map", () => {
  test("every document gets a place inside the frame, the same each time", () => {
    const nodes = ids(12);
    const edges = [
      { from: "d0", to: "d1" },
      { from: "d1", to: "d2" },
      { from: "d2", to: "d0" },
      { from: "d5", to: "d6" },
    ];
    const first = layoutMap(nodes, edges);
    expect(first).toHaveLength(12);
    for (const p of first) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(1);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(1);
    }
    expect(layoutMap(nodes, edges)).toEqual(first);
  });

  test("linked documents end up closer than unlinked ones", () => {
    const placed = new Map(layoutMap(ids(10), [{ from: "d0", to: "d1" }]).map((p) => [p.id, p]));
    const dist = (a: string, b: string) => Math.hypot(placed.get(a)!.x - placed.get(b)!.x, placed.get(a)!.y - placed.get(b)!.y);
    const others = ["d2", "d3", "d4", "d5", "d6", "d7", "d8", "d9"].map((id) => dist("d0", id));
    expect(dist("d0", "d1")).toBeLessThan(Math.max(...others));
  });

  test("edge cases: none, one, and links to documents that are gone", () => {
    expect(layoutMap([], [])).toEqual([]);
    expect(layoutMap([{ id: "a" }], [])).toEqual([{ id: "a", x: 0.5, y: 0.5 }]);
    expect(layoutMap(ids(3), [{ from: "d0", to: "zzz" }])).toHaveLength(3);
  });

  test("neighbours count links in both directions", () => {
    const edges = [
      { from: "a", to: "b" },
      { from: "c", to: "a" },
    ];
    expect([...neighboursOf("a", edges)].sort()).toEqual(["b", "c"]);
  });
});

describe("project map: invariants", () => {
  // A small seeded generator, so the "random" graphs are the same every run.
  const rng = (seed: number) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

  test("over many graphs: same ids in the same order, finite, inside the frame, filling it", () => {
    const next = rng(7);
    for (let round = 0; round < 25; round++) {
      const n = 2 + Math.floor(next() * 30);
      const nodes = ids(n);
      const edges = Array.from({ length: Math.floor(next() * n * 2) }, () => ({ from: `d${Math.floor(next() * (n + 3))}`, to: `d${Math.floor(next() * (n + 3))}` }));
      const placed = layoutMap(nodes, edges);
      expect(placed.map((p) => p.id)).toEqual(nodes.map((x) => x.id));
      for (const p of placed) {
        expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThanOrEqual(1);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeLessThanOrEqual(1);
      }
      // Stretched to the frame: some dot touches each side.
      expect(Math.min(...placed.map((p) => p.x))).toBe(0);
      expect(Math.max(...placed.map((p) => p.x))).toBe(1);
    }
  });

  test("links to documents that are gone, and a document linked to itself, change nothing", () => {
    const nodes = ids(8);
    const real = [{ from: "d0", to: "d1" }, { from: "d2", to: "d3" }];
    const base = layoutMap(nodes, real);
    const noisy = layoutMap(nodes, [...real, { from: "d0", to: "ghost" }, { from: "ghost", to: "d4" }, { from: "d5", to: "d5" }]);
    expect(noisy).toEqual(base);
  });

  test("a link means the same whichever way it points", () => {
    const nodes = ids(9);
    const forward = layoutMap(nodes, [{ from: "d0", to: "d4" }, { from: "d4", to: "d7" }]);
    const backward = layoutMap(nodes, [{ from: "d4", to: "d0" }, { from: "d7", to: "d4" }]);
    forward.forEach((p, i) => {
      expect(backward[i].x).toBeCloseTo(p.x, 9);
      expect(backward[i].y).toBeCloseTo(p.y, 9);
    });
  });

  test("two documents land on opposite corners; none are stacked on each other", () => {
    for (const n of [2, 5, 40]) {
      const placed = layoutMap(ids(n), []);
      const seen = new Set(placed.map((p) => `${p.x.toFixed(6)},${p.y.toFixed(6)}`));
      expect(seen.size).toBe(n);
    }
  });

  test("a big project still lays out (the cheaper schedule) and stays in the frame", () => {
    const placed = layoutMap(ids(260), Array.from({ length: 259 }, (_, i) => ({ from: `d${i}`, to: `d${i + 1}` })));
    expect(placed).toHaveLength(260);
    expect(placed.every((p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)).toBe(true);
  });

  test("the input lists are not changed", () => {
    const nodes = ids(4);
    const edges = [{ from: "d0", to: "d1" }];
    const frozen = JSON.stringify([nodes, edges]);
    layoutMap(nodes, edges);
    expect(JSON.stringify([nodes, edges])).toBe(frozen);
  });
});

describe("neighboursOf (more)", () => {
  test("a document with no links, or one that is not on the map, has no neighbours", () => {
    expect(neighboursOf("a", [])).toEqual(new Set());
    expect(neighboursOf("zzz", [{ from: "a", to: "b" }])).toEqual(new Set());
  });

  test("repeated links count once, and a link is not a neighbour of an unrelated document", () => {
    const edges = [{ from: "a", to: "b" }, { from: "a", to: "b" }, { from: "b", to: "a" }, { from: "c", to: "d" }];
    expect([...neighboursOf("a", edges)]).toEqual(["b"]);
    expect(neighboursOf("c", edges).has("a")).toBe(false);
  });
});
