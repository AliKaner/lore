import { describe, expect, it } from "vitest";
import { FREE_MARK_COLORS, MARK_COLORS, isPlusColor } from "./markColors";

describe("marking colours", () => {
  it("keeps the first four for everyone and the rest for Plus", () => {
    expect(FREE_MARK_COLORS.some(isPlusColor)).toBe(false);
    expect(MARK_COLORS.filter(isPlusColor)).toEqual(["coral", "teal", "violet", "crimson"]);
  });
});
