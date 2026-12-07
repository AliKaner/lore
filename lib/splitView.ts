// The writer's choice for a second page on the writing screen: none, beside
// the main page, or under it. Kept on this device.

export type SplitLayout = "off" | "side" | "stack";

const KEY = "booktion:ikinci-sayfa";

export function readSplit(): SplitLayout {
  if (typeof window === "undefined") return "off";
  try {
    const value = window.localStorage.getItem(KEY);
    return value === "side" || value === "stack" ? value : "off";
  } catch {
    return "off";
  }
}

export function writeSplit(layout: SplitLayout) {
  try {
    window.localStorage.setItem(KEY, layout);
  } catch {
    // Private mode or blocked storage: the choice just won't be remembered.
  }
}
