import { describe, expect, test } from "vitest";
import { isHere } from "@/components/HelpGuide";

describe("isHere", () => {
  test("a help link to the page the reader is on is the same page", () => {
    expect(isHere("/world", "/world")).toBe(true);
    expect(isHere("/world/", "/world")).toBe(true);
    expect(isHere("/world?tab=1", "/world")).toBe(true);
    expect(isHere("/world#kinds", "/world")).toBe(true);
    expect(isHere("/", "/")).toBe(true);
  });

  test("another page, or a page below it, is not", () => {
    expect(isHere("/world", "/worlds/abc")).toBe(false);
    expect(isHere("/world", "/world/abc")).toBe(false);
    expect(isHere("/my-writing", "/")).toBe(false);
  });
});
