import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { fakeStorage, stubWindow, withoutRenderer, type Subscriber } from "@/lib/test-utils/fakeBrowser";

// The reader's remembered colour for underlines and the bookmark look: both
// read the device's storage on every render and tell their listeners on a
// change.
const subscribers: Subscriber[] = [];
vi.mock("react", async (orig) => withoutRenderer(await orig<typeof import("react")>(), subscribers));

beforeEach(() => void (subscribers.length = 0));
afterEach(() => vi.unstubAllGlobals());

const cases = [
  { name: "mark colour", module: "@/lib/markColors", hook: "useMarkColor", key: "booktion:isaret-rengi", fallback: "caramel", values: ["caramel", "sapphire", "rose", "sage"] },
  { name: "bookmark style", module: "@/lib/bookmarkStyle", hook: "useBookmarkStyle", key: "booktion:ayrac-stili", fallback: "ribbon", values: ["ribbon", "flag", "star", "heart", "feather"] },
] as const;

describe.each(cases)("remembered $name", ({ module, hook, key, fallback, values }) => {
  async function fresh(stored?: string, failing = false) {
    vi.resetModules();
    const storage = fakeStorage(stored === undefined ? {} : { [key]: stored }, { failing });
    stubWindow(storage);
    const mod = (await import(/* @vite-ignore */ module)) as Record<string, () => [string, (v: string) => void]>;
    return { use: mod[hook], storage };
  }

  test("nothing stored gives the default", async () => {
    expect((await fresh()).use()[0]).toBe(fallback);
  });

  test("each value that is offered is read back", async () => {
    for (const value of values) expect((await fresh(value)).use()[0]).toBe(value);
  });

  test("an unknown, differently-cased or inherited-property value gives the default", async () => {
    for (const junk of ["", "Rose", "purple", "toString", "__proto__"]) expect((await fresh(junk)).use()[0]).toBe(fallback);
  });

  test("blocked storage gives the default", async () => {
    expect((await fresh(undefined, true)).use()[0]).toBe(fallback);
  });

  test("choosing saves, is read back, and tells listeners", async () => {
    const { use, storage } = await fresh();
    const [, choose] = use();
    const listener = vi.fn();
    subscribers[0](listener);
    const next = values[values.length - 1];
    choose(next);
    expect(storage.data.get(key)).toBe(next);
    expect(use()[0]).toBe(next);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test("an unsubscribed listener hears nothing", async () => {
    const { use } = await fresh();
    const [, choose] = use();
    const listener = vi.fn();
    const off = subscribers[0](listener);
    off();
    choose(values[1]);
    expect(listener).not.toHaveBeenCalled();
  });

  test("when storage is blocked the choice still holds until the page closes", async () => {
    const { use } = await fresh(undefined, true);
    use()[1](values[1]);
    expect(use()[0]).toBe(values[1]);
  });

  test("once storage accepts a choice again it takes over from the unsaved one", async () => {
    const { use, storage } = await fresh();
    const failing = fakeStorage({}, { failing: true });
    stubWindow(failing);
    use()[1](values[1]);
    expect(use()[0]).toBe(values[1]);
    stubWindow(storage);
    use()[1](values[2]);
    expect(use()[0]).toBe(values[2]);
    storage.data.set(key, values[3] ?? values[0]);
    expect(use()[0]).toBe(values[3] ?? values[0]);
  });
});
