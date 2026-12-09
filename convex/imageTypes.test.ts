import { describe, expect, test } from "vitest";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, isImageType } from "./imageTypes";

describe("isImageType", () => {
  test.each(IMAGE_TYPES)("accepts %s", (type) => {
    expect(isImageType(type)).toBe(true);
  });

  test.each([
    "image/svg+xml",
    "text/html",
    "application/xhtml+xml",
    "application/javascript",
    "application/pdf",
    "image/",
    "image",
    "",
    "png",
    "image/x-icon",
    "image/tiff",
  ])("refuses %j", (type) => {
    expect(isImageType(type)).toBe(false);
  });

  test("matching is exact: no case folding, padding, parameters or prefix tricks", () => {
    for (const bad of ["IMAGE/PNG", "Image/Png", " image/png", "image/png ", "image/png; charset=utf-8", "image/png,text/html", "image/pngx", "image/png\n"]) {
      expect(isImageType(bad)).toBe(false);
    }
  });

  test("object prototype names are not types", () => {
    for (const bad of ["constructor", "toString", "length", "0"]) expect(isImageType(bad)).toBe(false);
  });

  test("the list has no duplicates, no script-capable type, and a 10 MiB cap", () => {
    expect(new Set(IMAGE_TYPES).size).toBe(IMAGE_TYPES.length);
    for (const type of IMAGE_TYPES) expect(type).toMatch(/^image\/[a-z]+$/);
    expect(MAX_IMAGE_BYTES).toBe(10 * 1024 * 1024);
  });
});
