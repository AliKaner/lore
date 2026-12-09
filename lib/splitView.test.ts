import { afterEach, describe, expect, test, vi } from "vitest";
import { readSplit, writeSplit } from "@/lib/splitView";
import { fakeStorage, stubWindow } from "@/lib/test-utils/fakeBrowser";

afterEach(() => vi.unstubAllGlobals());

describe("split view choice", () => {
  test("defaults to off", () => {
    stubWindow();
    expect(readSplit()).toBe("off");
  });

  test("side and stack round-trip", () => {
    stubWindow();
    for (const layout of ["side", "stack", "off"] as const) {
      writeSplit(layout);
      expect(readSplit()).toBe(layout);
    }
  });

  test("a stored value that is not a layout reads as off", () => {
    for (const junk of ["", "SIDE", "both", "true", "{}"]) {
      stubWindow(fakeStorage({ "booktion:ikinci-sayfa": junk }));
      expect(readSplit()).toBe("off");
    }
  });

  test("blocked storage reads as off, and writing to it does not throw", () => {
    stubWindow(fakeStorage({}, { failing: true }));
    expect(readSplit()).toBe("off");
    expect(() => writeSplit("side")).not.toThrow();
  });

  test("on the server (no window) it is off", () => {
    vi.stubGlobal("window", undefined);
    expect(readSplit()).toBe("off");
  });
});
