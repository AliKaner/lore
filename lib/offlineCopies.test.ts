import { afterEach, describe, expect, test, vi } from "vitest";
import type { Doc } from "@/convex/_generated/dataModel";
import { claimDeviceFor, purgeDeviceData, readOfflineCopy, saveOfflineCopy, signOutAndPurge } from "@/lib/offlineCopies";
import { fakeStorage, stubWindow } from "@/lib/test-utils/fakeBrowser";

const chapter = (id: string, extra: Partial<Doc<"chapters">> = {}) => ({ _id: id, title: `Bölüm ${id}`, ...extra }) as unknown as Doc<"chapters">;
const book = { _id: "book1", title: "Kitap" } as unknown as Doc<"books">;

const OWNER = "booktion:cevrimdisi-hesap";
const INDEX = (user: string) => `booktion:cevrimdisi-liste:${user}`;
const COPY = (user: string, id: string) => `booktion:cevrimdisi:${user}:${id}`;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("saving offline copies", () => {
  test("a copy holds the chapter, its book and when it was saved", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_700_000_000_000);
    const { storage } = stubWindow();
    saveOfflineCopy("u1", chapter("c1"), book);
    expect(JSON.parse(storage.data.get(COPY("u1", "c1"))!)).toEqual({ chapter: chapter("c1"), book, savedAt: 1_700_000_000_000 });
  });

  test("the six most recent chapters are kept per account; older ones are removed from storage", () => {
    const { storage } = stubWindow();
    for (let i = 1; i <= 8; i++) saveOfflineCopy("u1", chapter(`c${i}`), book);
    expect(JSON.parse(storage.data.get(INDEX("u1"))!)).toEqual(["c8", "c7", "c6", "c5", "c4", "c3"].map((id) => COPY("u1", id)));
    expect(storage.data.has(COPY("u1", "c1"))).toBe(false);
    expect(storage.data.has(COPY("u1", "c2"))).toBe(false);
    expect(storage.data.has(COPY("u1", "c3"))).toBe(true);
  });

  test("saving a chapter again moves it to the front instead of duplicating it", () => {
    const { storage } = stubWindow();
    for (const id of ["a", "b", "c"]) saveOfflineCopy("u1", chapter(id), book);
    saveOfflineCopy("u1", chapter("a", { title: "yeni" } as Partial<Doc<"chapters">>), book);
    expect(JSON.parse(storage.data.get(INDEX("u1"))!)).toEqual(["a", "c", "b"].map((id) => COPY("u1", id)));
    expect(JSON.parse(storage.data.get(COPY("u1", "a"))!).chapter.title).toBe("yeni");
  });

  test("another account's copies and index are untouched by trimming", () => {
    const { storage } = stubWindow();
    saveOfflineCopy("u2", chapter("x"), book);
    for (let i = 1; i <= 9; i++) saveOfflineCopy("u1", chapter(`c${i}`), book);
    expect(storage.data.has(COPY("u2", "x"))).toBe(true);
    expect(JSON.parse(storage.data.get(INDEX("u2"))!)).toEqual([COPY("u2", "x")]);
  });

  test("a damaged index is rebuilt by the next save, so the copy stays tracked and trimmable", () => {
    for (const junk of ["{nope", '{"a":1}', "[1,null]"]) {
      const { storage } = stubWindow(fakeStorage({ [INDEX("u1")]: junk }));
      saveOfflineCopy("u1", chapter("c1"), book);
      expect(JSON.parse(storage.data.get(INDEX("u1"))!)).toEqual([COPY("u1", "c1")]);
    }
  });

  test("full or blocked storage is swallowed: saving never breaks writing online", () => {
    stubWindow(fakeStorage({}, { failing: true }));
    expect(() => saveOfflineCopy("u1", chapter("c1"), book)).not.toThrow();
  });
});

describe("reading offline copies", () => {
  test("offline, the copy of the account this device last held is read", () => {
    const { storage } = stubWindow();
    saveOfflineCopy("u1", chapter("c1"), book);
    expect(readOfflineCopy("c1")).toBeNull(); // no owner claimed yet
    storage.setItem(OWNER, "u1");
    expect(readOfflineCopy("c1")?.chapter).toEqual(chapter("c1"));
    expect(readOfflineCopy("zzz")).toBeNull();
  });

  test("never returns another account's copy", () => {
    const { storage } = stubWindow();
    saveOfflineCopy("u1", chapter("c1"), book);
    storage.setItem(OWNER, "u2");
    expect(readOfflineCopy("c1")).toBeNull();
  });

  test("a damaged record or blocked storage reads as no copy", () => {
    stubWindow(fakeStorage({ [OWNER]: "u1", [COPY("u1", "c1")]: "{broken" }));
    expect(readOfflineCopy("c1")).toBeNull();
    stubWindow(fakeStorage({}, { failing: true }));
    expect(readOfflineCopy("c1")).toBeNull();
  });
});

describe("purging the device", () => {
  const seeded = () =>
    fakeStorage({
      [OWNER]: "u1",
      [INDEX("u1")]: "[]",
      [COPY("u1", "c1")]: "{}",
      "booktion:yazi:c1": "unsaved text",
      "booktion:tema": "ates",
      "booktion:okuma": "{}",
      unrelated: "keep",
    });

  test("removes offline copies, owner, index and unsaved-text mirrors, and nothing else", async () => {
    const storage = seeded();
    stubWindow(storage);
    await purgeDeviceData();
    expect([...storage.data.keys()].sort()).toEqual(["booktion:okuma", "booktion:tema", "unrelated"]);
  });

  test("also drops the offline worker's page caches, current and old, tolerating a missing one", async () => {
    const deleted: string[] = [];
    stubWindow(seeded(), { caches: { delete: async (name: string) => (deleted.push(name), name === "booktions-pages-v2") } });
    await purgeDeviceData();
    expect(deleted.sort()).toEqual(["booktions-pages-v1", "booktions-pages-v2"]);
  });

  test("a failing Cache API does not stop the purge, and storage is still cleared", async () => {
    const storage = seeded();
    stubWindow(storage, { caches: { delete: async () => Promise.reject(new Error("denied")) } });
    await expect(purgeDeviceData()).resolves.toBeUndefined();
    expect(storage.data.has(COPY("u1", "c1"))).toBe(false);
  });

  test("blocked storage resolves without throwing", async () => {
    stubWindow(fakeStorage({}, { failing: true }));
    await expect(purgeDeviceData()).resolves.toBeUndefined();
  });
});

describe("claiming the device", () => {
  test("the first account to sign in claims it without purging anything", async () => {
    const storage = fakeStorage({ "booktion:yazi:c1": "text from before accounts" });
    stubWindow(storage);
    await claimDeviceFor("u1");
    expect(storage.data.get(OWNER)).toBe("u1");
    expect(storage.data.has("booktion:yazi:c1")).toBe(true);
  });

  test("the same account again changes nothing", async () => {
    const { storage } = stubWindow();
    await claimDeviceFor("u1");
    saveOfflineCopy("u1", chapter("c1"), book);
    await claimDeviceFor("u1");
    expect(storage.data.has(COPY("u1", "c1"))).toBe(true);
  });

  test("a different account purges the previous account's text before taking over", async () => {
    const { storage } = stubWindow();
    await claimDeviceFor("u1");
    saveOfflineCopy("u1", chapter("c1"), book);
    storage.setItem("booktion:yazi:c1", "u1's unsaved words");
    await claimDeviceFor("u2");
    expect(storage.data.get(OWNER)).toBe("u2");
    expect(storage.data.has(COPY("u1", "c1"))).toBe(false);
    expect(storage.data.has("booktion:yazi:c1")).toBe(false);
    expect(readOfflineCopy("c1")).toBeNull();
  });

  test("blocked storage does not throw", async () => {
    stubWindow(fakeStorage({}, { failing: true }));
    await expect(claimDeviceFor("u1")).resolves.toBeUndefined();
  });
});

describe("signOutAndPurge", () => {
  test("signs out, then clears the device", async () => {
    const order: string[] = [];
    const storage = fakeStorage({ [OWNER]: "u1" });
    stubWindow(storage);
    await signOutAndPurge(async () => void order.push(storage.data.has(OWNER) ? "signOut (still owned)" : "signOut (already purged)"));
    expect(order).toEqual(["signOut (still owned)"]);
    expect(storage.data.has(OWNER)).toBe(false);
  });

  test("clears the device even when the sign-out call fails, and the failure still reaches the caller", async () => {
    const storage = fakeStorage({ [OWNER]: "u1", [COPY("u1", "c1")]: "{}" });
    stubWindow(storage);
    await expect(signOutAndPurge(() => Promise.reject(new Error("offline")))).rejects.toThrow("offline");
    expect(storage.data.size).toBe(0);
  });
});
