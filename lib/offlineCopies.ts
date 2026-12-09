import type { Doc } from "@/convex/_generated/dataModel";

// The last few chapters a writer opened to edit, kept on this device so the
// writing screen can open without a connection. Storage keys keep the old
// "booktion:" prefix, like the app's other device storage. Copies are kept per
// account, and everything of this kind leaves the device when the account
// signs out, is deleted, or another account signs in (see purgeDeviceData).

const PREFIX = "booktion:cevrimdisi:";
const INDEX = "booktion:cevrimdisi-liste:";
// The account the copies on this device belong to.
const OWNER = "booktion:cevrimdisi-hesap";
// Unsaved text mirrored by the writing screen (components/ChapterForm.tsx).
const BACKUP_PREFIX = "booktion:yazi:";
// The offline worker's copy of visited pages (public/sw.js), and the older
// cache it replaced.
const PAGES_CACHES = ["booktions-pages-v2", "booktions-pages-v1"];
const KEEP = 6;

export type OfflineCopy = { chapter: Doc<"chapters">; book: Doc<"books">; savedAt: number };

// The keys the index lists; a damaged index counts as empty, so the next save repairs it.
function knownKeys(index: string): string[] {
  try {
    const list: unknown = JSON.parse(window.localStorage.getItem(index) ?? "[]");
    return Array.isArray(list) ? list.filter((key): key is string => typeof key === "string") : [];
  } catch {
    return [];
  }
}

export function saveOfflineCopy(userId: string, chapter: Doc<"chapters">, book: Doc<"books">) {
  try {
    const key = `${PREFIX}${userId}:${chapter._id}`;
    const index = INDEX + userId;
    window.localStorage.setItem(key, JSON.stringify({ chapter, book, savedAt: Date.now() } satisfies OfflineCopy));
    const list = knownKeys(index);
    const next = [key, ...list.filter((k) => k !== key)];
    for (const old of next.slice(KEEP)) window.localStorage.removeItem(old);
    window.localStorage.setItem(index, JSON.stringify(next.slice(0, KEEP)));
  } catch {
    // Storage full or blocked: the page still works online.
  }
}

// Offline the account is not known to the page, so the copy of the account
// this device last held is read.
export function readOfflineCopy(chapterId: string): OfflineCopy | null {
  try {
    const owner = window.localStorage.getItem(OWNER);
    if (!owner) return null;
    const raw = window.localStorage.getItem(`${PREFIX}${owner}:${chapterId}`);
    return raw ? (JSON.parse(raw) as OfflineCopy) : null;
  } catch {
    return null;
  }
}

function clearLocalCopies() {
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key?.startsWith("booktion:cevrimdisi") || key?.startsWith(BACKUP_PREFIX)) keys.push(key);
    }
    for (const key of keys) window.localStorage.removeItem(key);
  } catch {
    // Blocked storage holds nothing to remove.
  }
}

// Removes what this device holds of the signed-in account: offline copies,
// unsaved-text mirrors and the offline worker's saved pages (which carry the
// page as that account saw it).
export async function purgeDeviceData() {
  clearLocalCopies();
  try {
    await Promise.all(PAGES_CACHES.map((name) => window.caches?.delete(name)));
  } catch {
    // No cache storage here.
  }
}

// Called with the signed-in account. When it is not the one the device's
// copies belong to, they are purged first, so nobody opens another account's
// text.
export async function claimDeviceFor(userId: string) {
  try {
    const owner = window.localStorage.getItem(OWNER);
    if (owner === userId) return;
    if (owner) await purgeDeviceData();
    window.localStorage.setItem(OWNER, userId);
  } catch {
    // Blocked storage: nothing is kept on this device either.
  }
}

// Signs out and clears the device of the account's local data, even when the
// sign-out call itself fails.
export async function signOutAndPurge(signOut: () => Promise<unknown>) {
  try {
    await signOut();
  } finally {
    await purgeDeviceData();
  }
}
