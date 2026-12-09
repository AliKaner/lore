import { vi } from "vitest";

// A localStorage stand-in for tests that run without a DOM. `failing` makes
// every call throw, like storage that is blocked (private mode) or full.
export function fakeStorage(initial: Record<string, string> = {}, { failing = false } = {}) {
  const data = new Map(Object.entries(initial));
  const guard = <T>(fn: () => T): T => {
    if (failing) throw new Error("storage blocked");
    return fn();
  };
  return {
    data,
    get length() {
      return guard(() => data.size);
    },
    key: (index: number) => guard(() => [...data.keys()][index] ?? null),
    getItem: (key: string) => guard(() => data.get(key) ?? null),
    setItem: (key: string, value: string) => guard(() => void data.set(key, String(value))),
    removeItem: (key: string) => guard(() => void data.delete(key)),
    clear: () => guard(() => data.clear()),
  };
}

// Installs `window` (with a fake localStorage) for the current test; undone by
// vi.unstubAllGlobals() (call it in afterEach).
export function stubWindow(storage: ReturnType<typeof fakeStorage> = fakeStorage(), extra: Record<string, unknown> = {}) {
  const win = { localStorage: storage, ...extra };
  vi.stubGlobal("window", win);
  return { window: win, storage };
}

// For `vi.mock("react", ...)`: useSyncExternalStore without a renderer. It
// returns the current snapshot and records the subscribe function, so a hook
// built on an external store can be called as a plain function and driven.
//
//   const subscribers: Subscriber[] = [];
//   vi.mock("react", async (orig) => withoutRenderer(await orig<typeof import("react")>(), subscribers));
export type Subscriber = (listener: () => void) => () => void;
export function withoutRenderer<R extends object>(actual: R, subscribers: Subscriber[]): R {
  return {
    ...actual,
    useSyncExternalStore: (subscribe: Subscriber, getSnapshot: () => unknown) => {
      subscribers.push(subscribe);
      return getSnapshot();
    },
  };
}
