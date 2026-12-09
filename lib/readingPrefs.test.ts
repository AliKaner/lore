import { afterEach, describe, expect, test, vi } from "vitest";
import { readPref, writePref } from "@/lib/readingPrefs";
import { fakeStorage, stubWindow } from "@/lib/test-utils/fakeBrowser";

const KEY = "booktion:okuma";
afterEach(() => vi.unstubAllGlobals());

describe("reading preferences", () => {
  test("an unset preference gives the caller's fallback", () => {
    stubWindow();
    expect(readPref("wpm", 220)).toBe(220);
    expect(readPref("bionic", false)).toBe(false);
  });

  test("a written preference is read back with its type", () => {
    stubWindow();
    writePref("wpm", 300);
    writePref("bionic", true);
    expect(readPref("wpm", 220)).toBe(300);
    expect(readPref("bionic", false)).toBe(true);
  });

  test("writing one preference keeps the others", () => {
    const { storage } = stubWindow();
    writePref("wpm", 300);
    writePref("names", false);
    writePref("wpm", 350);
    expect(JSON.parse(storage.data.get(KEY)!)).toEqual({ wpm: 350, names: false });
  });

  test("false and 0 are real values, not 'unset'", () => {
    stubWindow();
    writePref("names", false);
    writePref("wpm", 0);
    expect(readPref("names", true)).toBe(false);
    expect(readPref("wpm", 220)).toBe(0);
  });

  test("a value of the wrong type (hand-edited storage) gives the fallback", () => {
    stubWindow(fakeStorage({ [KEY]: JSON.stringify({ wpm: "fast", bionic: 1, names: null }) }));
    expect(readPref("wpm", 220)).toBe(220);
    expect(readPref("bionic", false)).toBe(false);
    expect(readPref("names", true)).toBe(true);
  });

  test("corrupt JSON gives the fallback, and the next write repairs the record", () => {
    const { storage } = stubWindow(fakeStorage({ [KEY]: "{broken" }));
    expect(readPref("wpm", 220)).toBe(220);
    writePref("wpm", 260);
    expect(JSON.parse(storage.data.get(KEY)!)).toEqual({ wpm: 260 });
  });

  test("blocked storage: reads fall back, writes do not throw", () => {
    stubWindow(fakeStorage({}, { failing: true }));
    expect(readPref("wpm", 220)).toBe(220);
    expect(() => writePref("wpm", 1)).not.toThrow();
  });

  test("on the server (no window) preferences are the fallbacks", () => {
    vi.stubGlobal("window", undefined);
    expect(readPref("wpm", 220)).toBe(220);
  });
});
