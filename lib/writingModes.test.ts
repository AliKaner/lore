import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { fakeStorage, stubWindow, withoutRenderer, type Subscriber } from "@/lib/test-utils/fakeBrowser";

const subscribers: Subscriber[] = [];
vi.mock("react", async (orig) => withoutRenderer(await orig<typeof import("react")>(), subscribers));

const KEY = "booktion:yazma-modu";
type Mod = typeof import("@/lib/writingModes");

async function fresh(stored?: string | object, failing = false) {
  vi.resetModules();
  const storage = fakeStorage(stored === undefined ? {} : { [KEY]: typeof stored === "string" ? stored : JSON.stringify(stored) }, { failing });
  stubWindow(storage);
  const mod: Mod = await import("@/lib/writingModes");
  return { mod, storage };
}

beforeEach(() => {
  subscribers.length = 0;
});
afterEach(() => vi.unstubAllGlobals());

describe("sound catalog", () => {
  test("ids are unique, 'none' is free, and only Plus sounds are flagged", async () => {
    const { mod } = await fresh();
    const ids = mod.SOUNDS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("none");
    expect(mod.isPlusSound("none")).toBe(false);
    expect(mod.isPlusSound("daktilo")).toBe(false);
    expect(mod.isPlusSound("mekanik")).toBe(true);
    expect(mod.isPlusSound("glitch")).toBe(true);
    // An id that is not in the catalog is never "Plus".
    expect(mod.isPlusSound("bogus" as never)).toBe(false);
  });
});

describe("stored writing modes", () => {
  test("nothing stored gives the defaults", async () => {
    const { mod } = await fresh();
    const [modes] = mod.useWritingModes();
    expect(modes).toMatchObject({ typewriter: false, focus: false, sound: "none", complete: true, spell: true, poetry: true, arcade: false, editorial: false, zen: false });
    expect(modes.volume).toBeGreaterThan(0);
  });

  test("corrupt or blocked storage falls back to the defaults instead of throwing", async () => {
    for (const raw of ["{not json", "null", '"text"']) {
      const { mod } = await fresh(raw);
      const [modes] = mod.useWritingModes();
      expect(modes.sound).toBe("none");
      expect(modes.complete).toBe(true);
    }
    const { mod } = await fresh(undefined, true);
    expect(mod.useWritingModes()[0].spell).toBe(true);
  });

  test("a partial record keeps the other defaults", async () => {
    const { mod } = await fresh({ sound: "kalem", volume: 0.2 });
    const [modes] = mod.useWritingModes();
    expect(modes).toMatchObject({ sound: "kalem", volume: 0.2, complete: true, spell: true });
  });

  test("stored modes that exclude each other are cleaned on read, by precedence", async () => {
    const all = { typewriter: true, focus: true, arcade: true, editorial: true, zen: true };
    expect((await fresh(all)).mod.useWritingModes()[0]).toMatchObject({ editorial: true, typewriter: false, focus: false, arcade: false, zen: false });
    expect((await fresh({ ...all, editorial: false })).mod.useWritingModes()[0]).toMatchObject({ zen: true, typewriter: false, focus: false, arcade: false, editorial: false });
    expect((await fresh({ ...all, editorial: false, zen: false })).mod.useWritingModes()[0]).toMatchObject({ arcade: true, typewriter: false, focus: false, editorial: false, zen: false });
    expect((await fresh({ typewriter: true, focus: true })).mod.useWritingModes()[0]).toMatchObject({ focus: true, typewriter: false });
  });

  test("typewriter alone stays on, and is compatible with sound, spell and poetry", async () => {
    const { mod } = await fresh({ typewriter: true, sound: "daktilo", spell: false });
    expect(mod.useWritingModes()[0]).toMatchObject({ typewriter: true, sound: "daktilo", spell: false });
  });
});

describe("the typewriter's stage", () => {
  test("nothing stored gives the night scene and a 15 minute session", async () => {
    const { mod } = await fresh();
    expect(mod.useWritingModes()[0]).toMatchObject({ stage: "night", stageMinutes: 15 });
  });

  test("a stored scene and length are kept", async () => {
    const { mod } = await fresh({ stage: "dusk", stageMinutes: 25 });
    expect(mod.useWritingModes()[0]).toMatchObject({ stage: "dusk", stageMinutes: 25 });
  });

  test("a scene or length that is not offered gives the default", async () => {
    const { mod } = await fresh({ stage: "noon", stageMinutes: 7 });
    expect(mod.useWritingModes()[0]).toMatchObject({ stage: "night", stageMinutes: 15 });
    const bad = await fresh({ stage: 4, stageMinutes: "15" });
    expect(bad.mod.useWritingModes()[0]).toMatchObject({ stage: "night", stageMinutes: 15 });
  });

  test("changing the scene or the length is saved, and leaves the mode alone", async () => {
    const { mod, storage } = await fresh({ typewriter: true });
    mod.useWritingModes()[1]({ stage: "day", stageMinutes: 45 });
    expect(mod.useWritingModes()[0]).toMatchObject({ typewriter: true, stage: "day", stageMinutes: 45 });
    expect(JSON.parse(storage.data.get(KEY)!)).toMatchObject({ stage: "day", stageMinutes: 45 });
  });

  test("a change to something that is not offered is dropped, not stored", async () => {
    const { mod, storage } = await fresh({ typewriter: true });
    mod.useWritingModes()[1]({ stage: "midnight" as never, stageMinutes: 3 });
    expect(mod.useWritingModes()[0]).toMatchObject({ stage: "night", stageMinutes: 15 });
    expect(JSON.parse(storage.data.get(KEY)!)).toMatchObject({ stage: "night", stageMinutes: 15 });
  });
});

describe("changing modes", () => {
  test("a change is saved to storage and seen by the next read", async () => {
    const { mod, storage } = await fresh();
    const [, change] = mod.useWritingModes();
    change({ sound: "mekanik", volume: 0.3 });
    expect(JSON.parse(storage.data.get(KEY)!)).toMatchObject({ sound: "mekanik", volume: 0.3, complete: true });
    expect(mod.useWritingModes()[0]).toMatchObject({ sound: "mekanik", volume: 0.3 });
  });

  test("turning one exclusive mode on turns the competing ones off, in storage too", async () => {
    const { mod, storage } = await fresh({ typewriter: true });
    mod.useWritingModes()[1]({ zen: true });
    expect(mod.useWritingModes()[0]).toMatchObject({ zen: true, typewriter: false });
    expect(JSON.parse(storage.data.get(KEY)!)).toMatchObject({ zen: true, typewriter: false });
    // Editorial outranks zen: switching it on drops zen.
    mod.useWritingModes()[1]({ editorial: true });
    expect(mod.useWritingModes()[0]).toMatchObject({ editorial: true, zen: false });
  });

  test("turning a mode off leaves the rest alone", async () => {
    const { mod } = await fresh({ arcade: true, sound: "arcade" });
    mod.useWritingModes()[1]({ arcade: false });
    expect(mod.useWritingModes()[0]).toMatchObject({ arcade: false, sound: "arcade" });
  });

  test("subscribers are told about a change and can unsubscribe", async () => {
    const { mod } = await fresh();
    const [, change] = mod.useWritingModes();
    const listener = vi.fn();
    const unsubscribe = subscribers[0](listener);
    change({ complete: false });
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    change({ complete: true });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test("when storage is blocked the choice still applies for this visit", async () => {
    const { mod } = await fresh(undefined, true);
    mod.useWritingModes()[1]({ focus: true });
    expect(mod.useWritingModes()[0].focus).toBe(true);
  });
});
