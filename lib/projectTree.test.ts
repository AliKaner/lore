import { describe, expect, test } from "vitest";
import { landing, pathOf, visibleRows, zoneOf, type TreeItem } from "./projectTree";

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
