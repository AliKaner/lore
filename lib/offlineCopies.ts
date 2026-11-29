import type { Doc } from "@/convex/_generated/dataModel";

// The last few chapters a writer opened to edit, kept on this device so the
// writing screen can open without a connection. Storage keys keep the old
// "booktion:" prefix, like the app's other device storage.

const PREFIX = "booktion:cevrimdisi:";
const INDEX = "booktion:cevrimdisi-liste";
const KEEP = 6;

export type OfflineCopy = { chapter: Doc<"chapters">; book: Doc<"books">; savedAt: number };

export function saveOfflineCopy(chapter: Doc<"chapters">, book: Doc<"books">) {
  try {
    const key = PREFIX + chapter._id;
    window.localStorage.setItem(key, JSON.stringify({ chapter, book, savedAt: Date.now() } satisfies OfflineCopy));
    const list: string[] = JSON.parse(window.localStorage.getItem(INDEX) ?? "[]");
    const next = [key, ...list.filter((k) => k !== key)];
    for (const old of next.slice(KEEP)) window.localStorage.removeItem(old);
    window.localStorage.setItem(INDEX, JSON.stringify(next.slice(0, KEEP)));
  } catch {
    // Storage full or blocked: the page still works online.
  }
}

export function readOfflineCopy(chapterId: string): OfflineCopy | null {
  try {
    const raw = window.localStorage.getItem(PREFIX + chapterId);
    return raw ? (JSON.parse(raw) as OfflineCopy) : null;
  } catch {
    return null;
  }
}
