import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { FONTS } from "@/lib/fonts";
import { fakeStorage, stubWindow, withoutRenderer, type Subscriber } from "@/lib/test-utils/fakeBrowser";

const subscribers: Subscriber[] = [];
vi.mock("react", async (orig) => withoutRenderer(await orig<typeof import("react")>(), subscribers));

const KEY = "booktion:editoryal";

async function fresh(stored?: unknown, failing = false) {
  vi.resetModules();
  const raw: Record<string, string> = stored === undefined ? {} : { [KEY]: typeof stored === "string" ? stored : JSON.stringify(stored) };
  const storage = fakeStorage(raw, { failing });
  stubWindow(storage);
  return { mod: await import("@/lib/editorial"), storage };
}

beforeEach(() => void (subscribers.length = 0));
afterEach(() => vi.unstubAllGlobals());

describe("editorial defaults", () => {
  test("default faces are in the font catalog, so a fresh install renders", async () => {
    const { mod } = await fresh();
    const ids = FONTS.map((f) => f.id);
    expect(ids).toContain(mod.EDITORIAL_DEFAULTS.bodyFont);
    expect(ids).toContain(mod.EDITORIAL_DEFAULTS.titleFont);
    expect(mod.editorialFont(mod.EDITORIAL_DEFAULTS.bodyFont)).toMatch(/serif|sans-serif|monospace|cursive/u);
  });
});

describe("stored editorial settings", () => {
  test("nothing stored gives the defaults", async () => {
    const { mod } = await fresh();
    expect(mod.useEditorialSettings()[0]).toEqual(mod.EDITORIAL_DEFAULTS);
  });

  test("corrupt JSON or blocked storage give the defaults", async () => {
    expect((await fresh("{oops")).mod.useEditorialSettings()[0].fontSize).toBe(11);
    expect((await fresh(undefined, true)).mod.useEditorialSettings()[0].chapterBreak).toBe("page");
  });

  test("saved values override the defaults, the rest stay default", async () => {
    const { mod } = await fresh({ fontSize: 13, chapterBreak: "flow", openingOrnament: false });
    expect(mod.useEditorialSettings()[0]).toEqual({ ...mod.EDITORIAL_DEFAULTS, fontSize: 13, chapterBreak: "flow", openingOrnament: false });
  });

  test("a font that is no longer offered gives way to the default, only for that field", async () => {
    const { mod } = await fresh({ bodyFont: "comic-sans", titleFont: "mono", fontSize: 9 });
    const settings = mod.useEditorialSettings()[0];
    expect(settings.bodyFont).toBe(mod.EDITORIAL_DEFAULTS.bodyFont);
    expect(settings.titleFont).toBe("mono");
    expect(settings.fontSize).toBe(9);
  });

  test("a non-string font id is replaced too", async () => {
    const { mod } = await fresh({ bodyFont: 7, titleFont: null });
    const settings = mod.useEditorialSettings()[0];
    expect(settings.bodyFont).toBe(mod.EDITORIAL_DEFAULTS.bodyFont);
    expect(settings.titleFont).toBe(mod.EDITORIAL_DEFAULTS.titleFont);
  });
});

describe("changing editorial settings", () => {
  test("a patch merges onto the current settings and is saved", async () => {
    const { mod, storage } = await fresh({ fontSize: 12 });
    mod.useEditorialSettings()[1]({ lineHeight: 2 });
    expect(mod.useEditorialSettings()[0]).toMatchObject({ fontSize: 12, lineHeight: 2 });
    expect(JSON.parse(storage.data.get(KEY)!)).toMatchObject({ fontSize: 12, lineHeight: 2 });
  });

  test("listeners are notified once per change", async () => {
    const { mod } = await fresh();
    const listener = vi.fn();
    mod.useEditorialSettings();
    subscribers[0](listener);
    mod.useEditorialSettings()[1]({ closingOrnament: false });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test("with blocked storage the change still applies for this visit", async () => {
    const { mod } = await fresh(undefined, true);
    mod.useEditorialSettings()[1]({ fontSize: 14 });
    expect(mod.useEditorialSettings()[0].fontSize).toBe(14);
  });
});
