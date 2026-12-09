import { describe, expect, test } from "vitest";
import { TRASH_DAYS } from "@/lib/trash";
import { TRASH_DAYS as SERVER_TRASH_DAYS } from "@/convex/books";

describe("trash retention", () => {
  test("the number the interface promises is the number the server enforces", () => {
    expect(TRASH_DAYS).toBe(SERVER_TRASH_DAYS);
  });
  test("it is a whole, positive number of days", () => {
    expect(Number.isInteger(TRASH_DAYS)).toBe(true);
    expect(TRASH_DAYS).toBeGreaterThan(0);
  });
});
