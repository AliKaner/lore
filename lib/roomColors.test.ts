import { describe, expect, test } from "vitest";
import { ROOM_COLORS, roomColor } from "@/lib/roomColors";

describe("roomColor", () => {
  test("five people at a table get five different colours", () => {
    const ids = ["a", "b", "c", "d", "e"];
    const colors = ids.map((id) => roomColor(id, ids));
    expect(new Set(colors).size).toBe(5);
  });

  test("the same person keeps their colour, and a leaver's words keep a colour from the palette", () => {
    const ids = ["a", "b"];
    expect(roomColor("b", ids)).toBe(roomColor("b", ids));
    expect(ROOM_COLORS).toContain(roomColor("gone", ids));
    expect(roomColor("gone", ids)).toBe(roomColor("gone", ids));
  });
});
