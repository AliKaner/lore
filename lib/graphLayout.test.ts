import { describe, expect, test } from "vitest";
import { fitView, layoutGraph, NODE_H, NODE_W, route, type Link, type Point } from "@/lib/graphLayout";

const apart = (points: Point[]) =>
  points.every((a, i) => points.every((b, j) => i === j || Math.abs(a.x - b.x) >= NODE_W || Math.abs(a.y - b.y) >= NODE_H));

describe("layoutGraph", () => {
  test("a child stands a row below the parent, a friend on the same row", () => {
    const pos = layoutGraph(
      ["sercan", "lutti", "barmen", "ali"],
      [
        { from: "sercan", to: "lutti", hierarchy: true },
        { from: "lutti", to: "barmen", hierarchy: false },
        { from: "barmen", to: "ali", hierarchy: false },
      ],
    );
    expect(pos.get("lutti")!.y).toBeGreaterThan(pos.get("sercan")!.y);
    expect(pos.get("barmen")!.y).toBe(pos.get("lutti")!.y);
    expect(pos.get("ali")!.y).toBe(pos.get("lutti")!.y);
    expect(apart([...pos.values()])).toBe(true);
  });

  test("no two cards overlap in a crowd, or among separate groups", () => {
    const ids = Array.from({ length: 24 }, (_, i) => `p${i}`);
    const links: Link[] = ids.slice(1, 14).map((id) => ({ from: "p0", to: id, hierarchy: false }));
    for (let i = 15; i < 20; i++) links.push({ from: "p14", to: ids[i], hierarchy: true });
    links.push({ from: "p20", to: "p21", hierarchy: false }, { from: "p22", to: "p23", hierarchy: true });
    const pos = layoutGraph(ids, links);
    expect(pos.size).toBe(ids.length);
    expect(apart([...pos.values()])).toBe(true);
  });

  test("a loop of parents still places everyone", () => {
    const pos = layoutGraph(
      ["a", "b"],
      [
        { from: "a", to: "b", hierarchy: true },
        { from: "b", to: "a", hierarchy: true },
      ],
    );
    expect(pos.size).toBe(2);
    expect(apart([...pos.values()])).toBe(true);
  });

  test("the fitted view keeps every card inside the frame", () => {
    const points = [...layoutGraph(["a", "b", "c"], [{ from: "a", to: "b", hierarchy: false }, { from: "b", to: "c", hierarchy: false }]).values()];
    const view = fitView(points, 400, 300);
    for (const p of points) {
      expect((p.x - NODE_W / 2) * view.k + view.x).toBeGreaterThanOrEqual(0);
      expect((p.x + NODE_W / 2) * view.k + view.x).toBeLessThanOrEqual(400);
    }
  });

  test("a tie that would cross a card arches over it", () => {
    const a = { x: 0, y: 0 };
    const between = { x: 240, y: 0 };
    const b = { x: 480, y: 0 };
    expect(route(a, b, 0, [between]).mid.y).toBeLessThan(-NODE_H / 2);
    expect(route(a, b, 0).mid.y).toBeCloseTo(0);
  });
});
