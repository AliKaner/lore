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
