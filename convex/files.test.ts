/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { MAX_UNCLAIMED } from "./uploads";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup() {
  const { t, authApi } = setupTest(modules);
  const store = (type = "image/png", bytes: BlobPart = "x") => t.run((ctx) => ctx.storage.store(new Blob([bytes], { type })));
  const rows = () => t.run((ctx) => ctx.db.query("uploads").collect());
  return { t, authApi, store, rows };
}

describe("files: who may call", () => {
  test("every write needs a signed-in user; nothing is stored or attached", async () => {
    const { t, authApi, store, rows } = setup();
    const owner = await signInAsNewUser(t, authApi);
    const bookId = await owner.t.mutation(api.books.create, { title: "K", visibility: "public" });
    const file = await store();

    await expect(t.mutation(api.files.generateUploadUrl, {})).rejects.toThrow();
    await expect(t.mutation(api.files.register, { storageId: file })).rejects.toThrow();
    await expect(t.mutation(api.files.setAvatar, { storageId: file })).rejects.toThrow();
    await expect(t.mutation(api.files.setWallpaper, { storageId: file })).rejects.toThrow();
    await expect(t.mutation(api.files.setBookCover, { bookId, storageId: file })).rejects.toThrow();

    expect(await rows()).toEqual([]);
    expect((await t.run((ctx) => ctx.db.get(bookId)))?.coverStorageId).toBeUndefined();
  });

  test("getUrl answers anyone — signed out too — for a stored file, and null once it is gone", async () => {
    const { t, authApi, store } = setup();
    const owner = await signInAsNewUser(t, authApi);
    const photo = await store();
    await owner.t.mutation(api.files.setAvatar, { storageId: photo });

    expect(await t.query(api.files.getUrl, { storageId: photo })).toBeTypeOf("string");
    // Replacing the avatar deletes the old file; its URL stops resolving.
    await owner.t.mutation(api.files.setAvatar, { storageId: await store() });
    expect(await t.query(api.files.getUrl, { storageId: photo })).toBeNull();
  });
});

describe("files.generateUploadUrl", () => {
  test("hands out a URL, and the allowance is per person and refills with time", async () => {
    const { t, authApi } = setup();
    const heavy = await signInAsNewUser(t, authApi);
    const light = await signInAsNewUser(t, authApi);
    expect(await heavy.t.mutation(api.files.generateUploadUrl, {})).toBeTypeOf("string");
    for (let i = 0; i < 19; i++) await heavy.t.mutation(api.files.generateUploadUrl, {});
    await expect(heavy.t.mutation(api.files.generateUploadUrl, {})).rejects.toThrow();
    // Another person is not slowed down by it.
    await light.t.mutation(api.files.generateUploadUrl, {});

    // 60 an hour: after two minutes there is room again, for about two more.
    vi.setSystemTime(Date.now() + 2 * 60_000 + 1000);
    await heavy.t.mutation(api.files.generateUploadUrl, {});
    await heavy.t.mutation(api.files.generateUploadUrl, {});
    await expect(heavy.t.mutation(api.files.generateUploadUrl, {})).rejects.toThrow();
  });

  test("at the unattached-file cap the URL is refused until one file is attached", async () => {
    const { t, authApi, store } = setup();
    const writer = await signInAsNewUser(t, authApi);
    for (let i = 0; i < MAX_UNCLAIMED; i++) await writer.t.mutation(api.files.register, { storageId: await store() });
    // A refusal rolls back, so asking again and again never burns the hourly allowance.
    for (let i = 0; i < 5; i++) await expect(writer.t.mutation(api.files.generateUploadUrl, {})).rejects.toThrow();
    // Attaching one frees a slot, and the URL comes immediately.
    const first = (await t.run((ctx) => ctx.db.query("uploads").first()))!;
    await writer.t.mutation(api.files.setAvatar, { storageId: first.storageId });
    expect(await writer.t.mutation(api.files.generateUploadUrl, {})).toBeTypeOf("string");
  });

  test("the unattached-file cap is each person's own", async () => {
    const { t, authApi, store } = setup();
    const full = await signInAsNewUser(t, authApi);
    const other = await signInAsNewUser(t, authApi);
    for (let i = 0; i < MAX_UNCLAIMED; i++) await full.t.mutation(api.files.register, { storageId: await store() });
    await expect(full.t.mutation(api.files.generateUploadUrl, {})).rejects.toThrow();
    expect(await other.t.mutation(api.files.generateUploadUrl, {})).toBeTypeOf("string");
  });
});

describe("files.register", () => {
  test("registering twice is harmless: one row, still unattached", async () => {
    const { t, authApi, store, rows } = setup();
    const writer = await signInAsNewUser(t, authApi);
    const file = await store();
    expect(await writer.t.mutation(api.files.register, { storageId: file })).toEqual({ error: null });
    expect(await writer.t.mutation(api.files.register, { storageId: file })).toEqual({ error: null });
    const all = await rows();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ storageId: file, userId: writer.userId, claimed: false, contentType: "image/png", size: 1 });
  });

  test("a file that is not there is reported, not thrown, and leaves no row", async () => {
    const { t, authApi, store, rows } = setup();
    const writer = await signInAsNewUser(t, authApi);
    const file = await store();
    await t.run((ctx) => ctx.storage.delete(file));
    const result = await writer.t.mutation(api.files.register, { storageId: file });
    expect(result.error).toBeTypeOf("string");
    expect(await rows()).toEqual([]);
  });

  test("attaching a registered file marks it claimed", async () => {
    const { t, authApi, store, rows } = setup();
    const writer = await signInAsNewUser(t, authApi);
    const file = await store();
    await writer.t.mutation(api.files.register, { storageId: file });
    await writer.t.mutation(api.files.setAvatar, { storageId: file });
    expect((await rows()).map((row) => row.claimed)).toEqual([true]);
  });
});

describe("files: avatar, wallpaper and cover", () => {
  test("each stores its own pointer and replacing one never touches the others", async () => {
    const { t, authApi, store } = setup();
    const writer = await signInAsNewUser(t, authApi);
    const [avatar, wallpaper] = [await store(), await store()];
    await writer.t.mutation(api.files.setAvatar, { storageId: avatar });
    await writer.t.mutation(api.files.setWallpaper, { storageId: wallpaper });
    const user = await t.run((ctx) => ctx.db.get(writer.userId));
    expect([user?.avatarStorageId, user?.wallpaperStorageId]).toEqual([avatar, wallpaper]);

    const replacement = await store();
    await writer.t.mutation(api.files.setAvatar, { storageId: replacement });
    const exists = (id: Id<"_storage">) => t.run(async (ctx) => (await ctx.storage.getUrl(id)) !== null);
    expect(await exists(avatar)).toBe(false);
    expect(await exists(wallpaper)).toBe(true);
    expect((await t.run((ctx) => ctx.db.get(writer.userId)))?.wallpaperStorageId).toBe(wallpaper);
  });

  test("a refused picture changes nothing: the old avatar stays and keeps its file", async () => {
    const { t, authApi, store } = setup();
    const writer = await signInAsNewUser(t, authApi);
    const good = await store();
    await writer.t.mutation(api.files.setAvatar, { storageId: good });
    for (const type of ["image/svg+xml", "text/html"]) {
      await expect(writer.t.mutation(api.files.setAvatar, { storageId: await store(type) })).rejects.toThrow();
    }
    expect((await t.run((ctx) => ctx.db.get(writer.userId)))?.avatarStorageId).toBe(good);
    expect(await t.run((ctx) => ctx.storage.getUrl(good))).not.toBeNull();
  });

  test("only the owner sets a cover: a co-author, beta reader, stranger cannot, and their own file stays unattached", async () => {
    const { t, authApi, store, rows } = setup();
    const owner = await signInAsNewUser(t, authApi);
    const coauthor = await signInAsNewUser(t, authApi);
    const beta = await signInAsNewUser(t, authApi);
    const stranger = await signInAsNewUser(t, authApi);
    const bookId = await owner.t.mutation(api.books.create, { title: "K", visibility: "public" });
    await t.run(async (ctx) => {
      await ctx.db.insert("bookMembers", { bookId, userId: coauthor.userId, addedAt: 1 });
      await ctx.db.insert("betaReaders", { bookId, userId: beta.userId, addedAt: 1 });
    });
    for (const who of [coauthor, beta, stranger]) {
      const file = await store();
      await who.t.mutation(api.files.register, { storageId: file });
      await expect(who.t.mutation(api.files.setBookCover, { bookId, storageId: file })).rejects.toThrow();
    }
    expect((await t.run((ctx) => ctx.db.get(bookId)))?.coverStorageId).toBeUndefined();
    expect((await rows()).map((row) => row.claimed)).toEqual([false, false, false]);
  });

  test("a cover is replaced file for file; setting the same one again keeps it; a missing book is refused", async () => {
    const { t, authApi, store } = setup();
    const owner = await signInAsNewUser(t, authApi);
    const bookId = await owner.t.mutation(api.books.create, { title: "K", visibility: "public" });
    const [a, b] = [await store(), await store()];
    await owner.t.mutation(api.files.setBookCover, { bookId, storageId: a });
    await owner.t.mutation(api.files.setBookCover, { bookId, storageId: a });
    expect(await t.run((ctx) => ctx.storage.getUrl(a))).not.toBeNull();
    await owner.t.mutation(api.files.setBookCover, { bookId, storageId: b });
    expect(await t.run((ctx) => ctx.storage.getUrl(a))).toBeNull();
    expect((await t.run((ctx) => ctx.db.get(bookId)))?.coverStorageId).toBe(b);

    await t.run((ctx) => ctx.db.delete(bookId));
    await expect(owner.t.mutation(api.files.setBookCover, { bookId, storageId: await store() })).rejects.toThrow();
  });
});
