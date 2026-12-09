import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { fakeStorage, stubWindow, withoutRenderer, type Subscriber } from "@/lib/test-utils/fakeBrowser";

const subscribers: Subscriber[] = [];
vi.mock("react", async (orig) => withoutRenderer(await orig<typeof import("react")>(), subscribers));

const KEY = "booktion:sayfa";

async function fresh(stored?: string, failing = false) {
  vi.resetModules();
  const storage = fakeStorage(stored === undefined ? {} : { [KEY]: stored }, { failing });
  stubWindow(storage);
  return { mod: await import("@/lib/paper"), storage };
}

beforeEach(() => void (subscribers.length = 0));
afterEach(() => vi.unstubAllGlobals());

describe("paper catalog geometry", () => {
  test("ids are unique and lookups find each paper by id", async () => {
    const { mod } = await fresh();
    expect(new Set(mod.PAPERS.map((p) => p.id)).size).toBe(mod.PAPERS.length);
    for (const paper of mod.PAPERS) expect(mod.paperById(paper.id)).toBe(paper);
  });

  test("paperById is null for anything not in the catalog", async () => {
    const { mod } = await fresh();
    for (const id of [null, "", "A4", "letter", "toString", "__proto__"]) expect(mod.paperById(id)).toBeNull();
  });

  test("standard sizes: A4 is 210 x 297 mm and the A series halves like ISO 216", async () => {
    const { mod } = await fresh();
    const a4 = mod.paperById("a4")!;
    expect([a4.width, a4.height]).toEqual([210, 297]);
    const a3 = mod.paperById("a3")!;
    // A3 is two A4 pages side by side: height 420 = 2 x 210, width 297.
    expect(a3.width).toBe(a4.height);
    expect(a3.height).toBe(a4.width * 2);
    const a5 = mod.paperById("a5")!;
    expect(a5.height).toBe(a4.width);
  });

  test("every page is portrait with an ISO-ish ratio, and the list grows in area, type and margins", async () => {
    const { mod } = await fresh();
    let previous = { area: 0, fontPt: 0 };
    for (const paper of mod.PAPERS) {
      expect(paper.height).toBeGreaterThan(paper.width);
      expect(paper.height / paper.width).toBeGreaterThan(1.40);
      expect(paper.height / paper.width).toBeLessThan(1.43);
      const area = paper.width * paper.height;
      expect(area, paper.id).toBeGreaterThan(previous.area);
      expect(paper.fontPt, paper.id).toBeGreaterThanOrEqual(previous.fontPt);
      previous = { area, fontPt: paper.fontPt };
    }
  });

  test("margins leave a text block of positive size, at least half of each dimension", async () => {
    const { mod } = await fresh();
    for (const p of mod.PAPERS) {
      const textWidth = p.width - 2 * p.marginX;
      const textHeight = p.height - p.marginTop - p.marginBottom;
      expect(textWidth, p.id).toBeGreaterThan(p.width / 2);
      expect(textHeight, p.id).toBeGreaterThan(p.height / 2);
    }
  });

  test("unit constants convert millimetres and points to CSS pixels", async () => {
    const { mod } = await fresh();
    expect(210 * mod.MM).toBeCloseTo(793.7, 1); // A4 width at 96 dpi
    expect(12 * mod.PT).toBe(16);
  });
});

describe("remembered paper choice", () => {
  test("nothing, junk or blocked storage means no paper", async () => {
    expect((await fresh()).mod.usePaperChoice()[0]).toBeNull();
    expect((await fresh("a6")).mod.usePaperChoice()[0]).toBeNull();
    expect((await fresh("b5", true)).mod.usePaperChoice()[0]).toBeNull();
  });

  test("a stored id gives that paper", async () => {
    expect((await fresh("b5")).mod.usePaperChoice()[0]?.id).toBe("b5");
  });

  test("choosing stores it, choosing null clears it, and listeners hear both", async () => {
    const { mod, storage } = await fresh();
    const [, choose] = mod.usePaperChoice();
    const listener = vi.fn();
    subscribers[0](listener);
    choose("a3");
    expect(storage.data.get(KEY)).toBe("a3");
    expect(mod.usePaperChoice()[0]?.id).toBe("a3");
    choose(null);
    expect(storage.data.has(KEY)).toBe(false);
    expect(mod.usePaperChoice()[0]).toBeNull();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  test("choosing with blocked storage does not throw", async () => {
    const { mod } = await fresh(undefined, true);
    expect(() => mod.usePaperChoice()[1]("a4")).not.toThrow();
  });
});
