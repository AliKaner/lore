// @vitest-environment node
import { describe, expect, test } from "vitest";
import { LOOK_DEFAULTS, isDefaultLook, lookColumnWidth, lookStyle } from "@/lib/writingLook";

describe("writing look", () => {
  test("the default look is the sheet as it always was", () => {
    expect(isDefaultLook(LOOK_DEFAULTS)).toBe(true);
    const style = lookStyle(LOOK_DEFAULTS) as Record<string, string>;
    expect(style["--look-width"]).toBe("42rem");
    expect(style["--look-leading"]).toBe("1.9");
    // The book typeface is the page's own, so none is forced.
    expect(style["--look-font"]).toBeUndefined();
  });

  test("a chosen typeface and size become variables, scaled to the face", () => {
    const style = lookStyle({ ...LOOK_DEFAULTS, font: "mono", size: 20, width: "wide", align: "justify" }) as Record<string, string>;
    expect(style["--look-font"]).toContain("monospace");
    expect(style["--look-size"]).toBe(`${(20 * 0.9) / 16}rem`);
    expect(style["--look-width"]).toBe("54rem");
    expect(style["--look-align"]).toBe("justify");
    expect(isDefaultLook({ ...LOOK_DEFAULTS, size: 20 })).toBe(false);
  });

  test("a full-width column has no limit, or runs from board to board", () => {
    const full = { ...LOOK_DEFAULTS, width: "full" as const };
    expect((lookStyle(full) as Record<string, string>)["--look-width"]).toBe("none");
    expect((lookStyle(full, 1250) as Record<string, string>)["--look-width"]).toBe("1250px");
    expect(lookColumnWidth(full, 1890, true)).toBe(1250);
    expect(lookColumnWidth(full, 1890, false)).toBe(1890);
    expect(lookColumnWidth(full, 1000, true)).toBe(480);
  });

  test("a limited column is its width, but never wider than the window", () => {
    expect(lookColumnWidth(LOOK_DEFAULTS, 1890, true)).toBe(672);
    expect(lookColumnWidth({ ...LOOK_DEFAULTS, width: "wide" }, 500, false)).toBe(500);
  });

  test("the boards stand at the edges unless the writer asks for them beside the page", () => {
    expect(LOOK_DEFAULTS.boards).toBe("edges");
    expect(isDefaultLook({ ...LOOK_DEFAULTS, boards: "paper" })).toBe(false);
  });
});

import { afterEach, beforeEach, vi } from "vitest";
import { fakeStorage, stubWindow } from "@/lib/test-utils/fakeBrowser";
import { FONTS } from "@/lib/fonts";

// useSyncExternalStore without a renderer: hand back the current snapshot and
// remember the subscriber, so the store's own logic can be driven directly.
const subscribers: { subscribe: (listener: () => void) => () => void }[] = [];
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useSyncExternalStore: (subscribe: (listener: () => void) => () => void, getSnapshot: () => unknown) => {
    subscribers.push({ subscribe });
    return getSnapshot();
  },
}));

const KEY = "booktion:yazma-gorunum";
type Mod = typeof import("@/lib/writingLook");

async function fresh(stored?: string | object, failing = false) {
  vi.resetModules();
  const storage = fakeStorage(stored === undefined ? {} : { [KEY]: typeof stored === "string" ? stored : JSON.stringify(stored) }, { failing });
  stubWindow(storage);
  const mod: Mod = await import("@/lib/writingLook");
  return { mod, storage };
}

beforeEach(() => {
  subscribers.length = 0;
});
afterEach(() => vi.unstubAllGlobals());

describe("stored writing look", () => {
  test("nothing stored, corrupt JSON or blocked storage all give the defaults", async () => {
    for (const [stored, failing] of [[undefined, false], ["{nope", false], ["null", false], ['"x"', false], [undefined, true]] as const) {
      const { mod } = await fresh(stored, failing);
      expect(mod.useWritingLook()[0], String(stored)).toEqual(mod.LOOK_DEFAULTS);
    }
  });

  test("a stored look is kept when it is valid", async () => {
    const look = { font: "mono", size: 24, leading: "airy", width: "wide", paragraph: "indent", align: "justify", boards: "paper" };
    const { mod } = await fresh(look);
    expect(mod.useWritingLook()[0]).toEqual(look);
  });

  test("typefaces saved before the shared catalog become their successors", async () => {
    expect((await fresh({ font: "book" })).mod.useWritingLook()[0].font).toBe("literata");
    expect((await fresh({ font: "classic" })).mod.useWritingLook()[0].font).toBe("garamond");
  });

  test("a typeface that no longer exists falls back to the default, every catalog face is kept", async () => {
    expect((await fresh({ font: "comic-sans" })).mod.useWritingLook()[0].font).toBe("literata");
    expect((await fresh({ font: 7 })).mod.useWritingLook()[0].font).toBe("literata");
    // Inherited object keys are not legacy names.
    expect((await fresh({ font: "constructor" })).mod.useWritingLook()[0].font).toBe("literata");
    expect((await fresh({ font: "__proto__" })).mod.useWritingLook()[0].font).toBe("literata");
    for (const f of FONTS) expect((await fresh({ font: f.id })).mod.useWritingLook()[0].font).toBe(f.id);
  });

  test("size is rounded and held between 15 and 30; anything else is the default", async () => {
    const sizeOf = async (size: unknown) => (await fresh({ size })).mod.useWritingLook()[0].size;
    expect(await sizeOf(14)).toBe(15);
    expect(await sizeOf(15)).toBe(15);
    expect(await sizeOf(30)).toBe(30);
    expect(await sizeOf(31)).toBe(30);
    expect(await sizeOf(-100)).toBe(15);
    expect(await sizeOf(1e9)).toBe(30);
    expect(await sizeOf(18.4)).toBe(18);
    expect(await sizeOf(18.6)).toBe(19);
    for (const bad of ["20", null, NaN, "abc", {}, [], true]) expect(await sizeOf(bad), String(bad)).toBe(19);
  });

  test("an unknown leading, width, paragraph or align is the default for that one only", async () => {
    const { mod } = await fresh({ leading: "huge", width: "enormous", paragraph: "block", align: "right", boards: "floating", size: 22, font: "sans" });
    expect(mod.useWritingLook()[0]).toEqual({ ...mod.LOOK_DEFAULTS, size: 22, font: "sans" });
  });

  test("a stored look that is not a plain object is harmless", async () => {
    for (const raw of ["[]", "[1,2]", "42", "true"]) {
      expect((await fresh(raw)).mod.useWritingLook()[0], raw).toEqual((await fresh()).mod.LOOK_DEFAULTS);
    }
  });
});

describe("changing the look", () => {
  test("a change is saved and seen by the next read; the rest stays as it was", async () => {
    const { mod, storage } = await fresh({ font: "mono", size: 20 });
    mod.useWritingLook()[1]({ align: "justify" });
    expect(JSON.parse(storage.data.get(KEY)!)).toMatchObject({ font: "mono", size: 20, align: "justify" });
    expect(mod.useWritingLook()[0]).toMatchObject({ font: "mono", size: 20, align: "justify" });
  });

  test("a changed size is clamped before it is saved, so the stored look is always valid", async () => {
    const { mod, storage } = await fresh();
    mod.useWritingLook()[1]({ size: 999 });
    expect(JSON.parse(storage.data.get(KEY)!).size).toBe(30);
    mod.useWritingLook()[1]({ size: -3 });
    expect(JSON.parse(storage.data.get(KEY)!).size).toBe(15);
    mod.useWritingLook()[1]({ size: 17.5 });
    expect(mod.useWritingLook()[0].size).toBe(18);
  });

  test("an invalid choice in a change is replaced by the default, not saved", async () => {
    const { mod, storage } = await fresh({ width: "wide" });
    mod.useWritingLook()[1]({ width: "gigantic" as never });
    expect(mod.useWritingLook()[0].width).toBe("medium");
    expect(JSON.parse(storage.data.get(KEY)!).width).toBe("medium");
  });

  test("reset goes back to the defaults, and the result is the default look", async () => {
    const { mod } = await fresh({ font: "mono", size: 28, align: "justify" });
    mod.useWritingLook()[2]();
    const look = mod.useWritingLook()[0];
    expect(look).toEqual(mod.LOOK_DEFAULTS);
    expect(mod.isDefaultLook(look)).toBe(true);
  });

  test("a look read back after saving is exactly the one saved (round trip)", async () => {
    const { mod } = await fresh();
    for (const patch of [{ font: "playfair" }, { size: 27 }, { leading: "tight" }, { width: "narrow" }, { paragraph: "indent" }, { align: "justify" }] as const) {
      mod.useWritingLook()[1](patch);
    }
    const saved = mod.useWritingLook()[0];
    const again = await fresh(saved);
    expect(again.mod.useWritingLook()[0]).toEqual(saved);
  });

  test("subscribers hear about each change and can unsubscribe", async () => {
    const { mod } = await fresh();
    const change = mod.useWritingLook()[1];
    const listener = vi.fn();
    const unsubscribe = subscribers[0].subscribe(listener);
    change({ size: 20 });
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    change({ size: 21 });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test("when storage is blocked the choice still applies for this visit", async () => {
    const { mod } = await fresh(undefined, true);
    mod.useWritingLook()[1]({ font: "mono", size: 22 });
    expect(mod.useWritingLook()[0]).toMatchObject({ font: "mono", size: 22 });
  });

  test("a change made elsewhere to the stored value is picked up on the next read", async () => {
    const { mod, storage } = await fresh({ size: 20 });
    expect(mod.useWritingLook()[0].size).toBe(20);
    storage.setItem(KEY, JSON.stringify({ size: 26 }));
    expect(mod.useWritingLook()[0].size).toBe(26);
  });
});

describe("lookStyle and isDefaultLook: more", () => {
  test("every leading and width has its own value, widening with the choice", async () => {
    const { mod } = await fresh();
    const lead = (leading: "tight" | "normal" | "airy") => Number((mod.lookStyle({ ...mod.LOOK_DEFAULTS, leading }) as Record<string, string>)["--look-leading"]);
    expect(lead("tight")).toBeLessThan(lead("normal"));
    expect(lead("normal")).toBeLessThan(lead("airy"));
    const wide = (width: "narrow" | "medium" | "wide") => parseFloat((mod.lookStyle({ ...mod.LOOK_DEFAULTS, width }) as Record<string, string>)["--look-width"]);
    expect(wide("narrow")).toBeLessThan(wide("medium"));
    expect(wide("medium")).toBeLessThan(wide("wide"));
  });

  test("the size is scaled by the face for every face, and a left align is plain 'left'", async () => {
    const { mod } = await fresh();
    for (const f of FONTS) {
      const style = mod.lookStyle({ ...mod.LOOK_DEFAULTS, font: f.id, size: 20 }) as Record<string, string>;
      expect(parseFloat(style["--look-size"]), f.id).toBeCloseTo((20 * f.scale) / 16, 9);
      expect(style["--look-align"]).toBe("left");
      // Only the page's own face is left unforced.
      expect(style["--look-font"] === undefined, f.id).toBe(f.id === "literata");
    }
  });

  test("a look with an unknown face still produces a usable style", async () => {
    const { mod } = await fresh();
    const style = mod.lookStyle({ ...mod.LOOK_DEFAULTS, font: "gone" as never }) as Record<string, string>;
    expect(parseFloat(style["--look-size"])).toBeGreaterThan(0);
  });

  test("a look is default only when every field is", async () => {
    const { mod } = await fresh();
    expect(mod.isDefaultLook({ ...mod.LOOK_DEFAULTS })).toBe(true);
    for (const patch of [{ font: "mono" }, { size: 20 }, { leading: "tight" }, { width: "narrow" }, { paragraph: "indent" }, { align: "justify" }] as const) {
      expect(mod.isDefaultLook({ ...mod.LOOK_DEFAULTS, ...patch }), JSON.stringify(patch)).toBe(false);
    }
  });
});
