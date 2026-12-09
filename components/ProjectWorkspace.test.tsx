import { describe, expect, test } from "vitest";
import { parseTree } from "@/components/ProjectWorkspace";

// What the folders panel remembers on this device (open, dock side, width).
describe("folder panel saved state", () => {
  test("nothing saved: open, docked left, default width", () => {
    expect(parseTree(null)).toEqual({ open: true, side: "left", width: 288 });
  });

  test("a saved collapse, dock side and width come back as they were", () => {
    expect(parseTree(JSON.stringify({ open: false, side: "right", width: 300 }))).toEqual({ open: false, side: "right", width: 300 });
  });

  test("a saved width is held within the panel's range", () => {
    expect(parseTree(JSON.stringify({ width: 10 })).width).toBe(224);
    expect(parseTree(JSON.stringify({ width: 9999 })).width).toBe(448);
    expect(parseTree(JSON.stringify({ width: 300.6 })).width).toBe(301);
  });

  test("each bad field falls back on its own, keeping the good ones", () => {
    expect(parseTree(JSON.stringify({ open: "no", side: "up", width: "wide" }))).toEqual({ open: true, side: "left", width: 288 });
    expect(parseTree(JSON.stringify({ open: false, side: "up" }))).toEqual({ open: false, side: "left", width: 288 });
  });

  test("corrupt or non-object storage cannot break the page", () => {
    for (const raw of ["{", "null", "42", "\"x\"", ""]) {
      expect(parseTree(raw)).toEqual({ open: true, side: "left", width: 288 });
    }
  });
});
