import { describe, expect, test } from "vitest";
import { isInside, landing, pathOf, visibleRows, zoneOf, type TreeItem } from "./projectTree";

const item = (_id: string, parentId: string | null, type: TreeItem["type"], order: number): TreeItem => ({ _id, parentId, type, title: _id.toUpperCase(), order, words: 0 });
const items = [
  item("k", null, "folder", 1),
  item("a", "k", "doc", 1),
  item("b", "k", "doc", 2),
  item("i", "k", "folder", 3),
  item("c", "i", "doc", 1),
  item("z", null, "doc", 2),
];
const get = (id: string) => items.find((i) => i._id === id)!;

describe("visibleRows", () => {
  test("walks the tree in order, and skips what a folded folder holds", () => {
    expect(visibleRows(items, new Set()).map((r) => `${r.depth}${r.item._id}`)).toEqual(["0k", "1a", "1b", "1i", "2c", "0z"]);
    expect(visibleRows(items, new Set(["i"])).map((r) => r.item._id)).toEqual(["k", "a", "b", "i", "z"]);
  });
});

describe("pathOf", () => {
  test("names the folders a document is in", () => {
    expect(pathOf(items, "c")).toBe("K / I");
    expect(pathOf(items, "z")).toBe("");
  });
});

describe("zoneOf", () => {
  test("a folder has a middle to drop into; a document only halves", () => {
    expect(zoneOf(2, 40, true)).toBe("before");
    expect(zoneOf(20, 40, true)).toBe("into");
    expect(zoneOf(38, 40, true)).toBe("after");
    expect(zoneOf(10, 40, false)).toBe("before");
    expect(zoneOf(30, 40, false)).toBe("after");
  });
});

describe("landing", () => {
  test("before a row: its place, in its folder", () => {
    expect(landing(items, "z", get("b"), "before")).toEqual({ parentId: "k", beforeId: "b" });
  });
  test("after a row: before the next one, or last", () => {
    expect(landing(items, "z", get("a"), "after")).toEqual({ parentId: "k", beforeId: "b" });
    expect(landing(items, "z", get("i"), "after")).toEqual({ parentId: "k", beforeId: undefined });
  });
  test("into a folder: its end", () => {
    expect(landing(items, "z", get("i"), "into")).toEqual({ parentId: "i" });
  });
  test("never onto itself, into a document, or into its own folder", () => {
    expect(landing(items, "a", get("a"), "before")).toBeNull();
    expect(landing(items, "z", get("a"), "into")).toBeNull();
    expect(landing(items, "k", get("i"), "into")).toBeNull();
    expect(landing(items, "k", get("c"), "before")).toBeNull();
  });
});

describe("projectTree: ordering", () => {
  test("rows with the same order keep the order they came in", () => {
    const tied = [item("x", null, "doc", 1), item("y", null, "doc", 1), item("w", null, "doc", 1)];
    expect(visibleRows(tied, new Set()).map((r) => r.item._id)).toEqual(["x", "y", "w"]);
  });

  test("order is by number, not by input position, including negatives and fractions", () => {
    const mixed = [item("c", null, "doc", 10), item("a", null, "doc", -1), item("b", null, "doc", 2.5), item("d", null, "doc", 100)];
    expect(visibleRows(mixed, new Set()).map((r) => r.item._id)).toEqual(["a", "b", "c", "d"]);
  });

  test("does not reorder or change the list it is given", () => {
    const input = [item("b", null, "doc", 2), item("a", null, "doc", 1)];
    visibleRows(input, new Set());
    expect(input.map((i) => i._id)).toEqual(["b", "a"]);
  });

  test("every item appears exactly once, with a depth one more than its folder", () => {
    const rows = visibleRows(items, new Set());
    expect(rows.map((r) => r.item._id).sort()).toEqual(items.map((i) => i._id).sort());
    const depth = new Map(rows.map((r) => [r.item._id, r.depth]));
    for (const { item: it } of rows) expect(depth.get(it._id)).toBe(it.parentId ? depth.get(it.parentId)! + 1 : 0);
  });

  test("a folded folder hides everything below it, however deep; a folded document hides nothing", () => {
    expect(visibleRows(items, new Set(["k"])).map((r) => r.item._id)).toEqual(["k", "z"]);
    expect(visibleRows(items, new Set(["z", "a"])).map((r) => r.item._id)).toEqual(["k", "a", "b", "i", "c", "z"]);
  });
});

describe("projectTree: broken data", () => {
  const loop = [item("p", "q", "folder", 1), item("q", "p", "folder", 1), item("ok", null, "doc", 1)];

  test("a parent loop terminates everywhere, and the loop is never shown from the root", () => {
    expect(visibleRows(loop, new Set()).map((r) => r.item._id)).toEqual(["ok"]);
    expect(pathOf(loop, "p").split(" / ").length).toBeLessThanOrEqual(loop.length);
    expect(landing(loop, "ok", loop[0], "into")).toEqual({ parentId: "p" });
  });

  test("a loop that does not contain the ancestor is not inside it", () => {
    expect(isInside(loop, "ok", "p")).toBe(false);
    expect(isInside(loop, "p", "q")).toBe(true);
  });

  test("an item pointing at a parent that does not exist is not the child of anything real", () => {
    const orphan = [item("o", "gone", "doc", 1), item("r", null, "doc", 2)];
    expect(visibleRows(orphan, new Set()).map((r) => r.item._id)).toEqual(["r"]);
    expect(pathOf(orphan, "o")).toBe("");
  });

  test("a path to an unknown id is empty", () => {
    expect(pathOf(items, "nope")).toBe("");
    expect(pathOf([], "a")).toBe("");
  });

  test("an item that is its own parent terminates", () => {
    const self = [item("s", "s", "folder", 1)];
    expect(isInside(self, "x", "s")).toBe(false);
    expect(pathOf(self, "s").length).toBeLessThanOrEqual(2);
  });
});

describe("isInside", () => {
  test("an item is inside itself, its folder and every folder above, and nothing else", () => {
    expect(isInside(items, "c", "c")).toBe(true);
    expect(isInside(items, "i", "c")).toBe(true);
    expect(isInside(items, "k", "c")).toBe(true);
    expect(isInside(items, "z", "c")).toBe(false);
    expect(isInside(items, "c", "k")).toBe(false);
    expect(isInside(items, "k", null)).toBe(false);
  });
});

describe("zoneOf (boundaries)", () => {
  test("the folder thresholds sit exactly at a quarter and three quarters, both belonging to 'into'", () => {
    expect(zoneOf(10, 40, true)).toBe("into");
    expect(zoneOf(9.99, 40, true)).toBe("before");
    expect(zoneOf(30, 40, true)).toBe("into");
    expect(zoneOf(30.01, 40, true)).toBe("after");
    expect(zoneOf(20, 40, false)).toBe("after");
  });

  test("a row with no height is treated as being hit in the middle; a pointer outside the row still picks a side", () => {
    expect(zoneOf(0, 0, true)).toBe("into");
    expect(zoneOf(5, 0, false)).toBe("after");
    expect(zoneOf(-10, 40, true)).toBe("before");
    expect(zoneOf(500, 40, false)).toBe("after");
  });

  test("moving down a row never goes back to an earlier zone", () => {
    const rank = { before: 0, into: 1, after: 2 };
    for (const isFolder of [true, false]) {
      let last = 0;
      for (let offset = 0; offset <= 40; offset += 0.5) {
        const r = rank[zoneOf(offset, 40, isFolder)];
        expect(r).toBeGreaterThanOrEqual(last);
        last = r;
      }
    }
  });
});

describe("landing (invariants)", () => {
  const zones = ["before", "after", "into"] as const;

  test("a landing never puts an item inside itself, and its parent is a real folder or the root", () => {
    for (const drag of items) {
      for (const target of items) {
        for (const zone of zones) {
          const where = landing(items, drag._id, target, zone);
          if (!where) continue;
          expect(isInside(items, drag._id, where.parentId), `${drag._id} ${zone} ${target._id}`).toBe(false);
          if (where.parentId !== null) expect(get(where.parentId).type).toBe("folder");
          if (where.beforeId) {
            expect(get(where.beforeId).parentId).toBe(where.parentId);
            expect(where.beforeId).not.toBe(drag._id);
          }
        }
      }
    }
  });

  test("dropping after the row just above the item's own place leaves a valid slot (skips the item itself)", () => {
    // b is after a already; "after a" must point before the next row that is not b.
    expect(landing(items, "b", get("a"), "after")).toEqual({ parentId: "k", beforeId: "i" });
  });

  test("after the last row of the root puts the item at the very end", () => {
    expect(landing(items, "a", get("z"), "after")).toEqual({ parentId: null, beforeId: undefined });
  });

  test("a folder can move to the root, before or after another root row", () => {
    expect(landing(items, "i", get("z"), "before")).toEqual({ parentId: null, beforeId: "z" });
    expect(landing(items, "i", get("k"), "after")).toEqual({ parentId: null, beforeId: "z" });
  });

  test("into the folder it already sits in is allowed", () => {
    expect(landing(items, "a", get("k"), "into")).toEqual({ parentId: "k" });
  });
});
