/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

const HOUR = 3_600_000;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup() {
  const { t, authApi } = setupTest(modules);
  const store = () => t.run((ctx) => ctx.storage.store(new Blob(["x"], { type: "image/png" })));
  const exists = async (id: Id<"_storage">) => (await t.run((ctx) => ctx.storage.getUrl(id))) !== null;
  const uploadRows = () => t.run((ctx) => ctx.db.query("uploads").collect());
  return { t, authApi, store, exists, uploadRows };
}

describe("a file somebody else owns cannot be reached from another record", () => {
  test("entity gallery and board: no other user's entity or board can be edited, so their files stay put", async () => {
    const { t, authApi, store, exists } = setup();
    const victim = await signInAsNewUser(t, authApi);
    const attacker = await signInAsNewUser(t, authApi);
    const entityId = await victim.t.mutation(api.entities.create, { kind: "character", name: "Ay" });
    const picture = await store();
    await victim.t.mutation(api.entities.addImage, { entityId, storageId: picture });
    const bookId = await victim.t.mutation(api.books.create, { title: "K", visibility: "public" });
    const pinned = await store();
    const itemId = await victim.t.mutation(api.boards.add, { bookId, side: "left", kind: "image", storageId: pinned });

    for (const who of [attacker, { t }]) {
      await expect(who.t.mutation(api.entities.removeImage, { entityId, storageId: picture })).rejects.toThrow();
      await expect(who.t.mutation(api.entities.makeCover, { entityId, storageId: picture })).rejects.toThrow();
      await expect(who.t.mutation(api.entities.addImage, { entityId, storageId: await store() })).rejects.toThrow();
      await expect(who.t.mutation(api.boards.remove, { itemId })).rejects.toThrow();
    }
    expect(await exists(picture)).toBe(true);
    expect(await exists(pinned)).toBe(true);
    const entity = await t.run((ctx) => ctx.db.get(entityId));
    expect(entity?.images.map((image) => image.storageId)).toEqual([picture]);
  });

  test("a record that points at someone else's file cannot delete it: replacing or removing the pointer leaves the file", async () => {
    const { t, authApi, store, exists } = setup();
    const victim = await signInAsNewUser(t, authApi);
    const attacker = await signInAsNewUser(t, authApi);
    const photo = await store();
    await victim.t.mutation(api.files.setAvatar, { storageId: photo });

    // Records that already point at the file (planted directly, as if from before ownership was tracked).
    const bookId = await attacker.t.mutation(api.books.create, { title: "K", visibility: "public" });
    const entityId = await attacker.t.mutation(api.entities.create, { kind: "character", name: "Ben" });
    const itemId = await t.run(async (ctx) => {
      await ctx.db.patch(bookId, { coverStorageId: photo });
      await ctx.db.patch(entityId, { images: [{ storageId: photo }] });
      await ctx.db.patch(attacker.userId, { wallpaperStorageId: photo });
      return await ctx.db.insert("boardItems", { ownerId: attacker.userId, bookId, side: "left", order: 1, kind: "image", storageId: photo, createdAt: 1 });
    });

    await attacker.t.mutation(api.files.setBookCover, { bookId, storageId: await store() });
    await attacker.t.mutation(api.files.setWallpaper, { storageId: await store() });
    await attacker.t.mutation(api.entities.removeImage, { entityId, storageId: photo });
    await attacker.t.mutation(api.boards.remove, { itemId });
    expect(await exists(photo)).toBe(true);
    expect((await t.run((ctx) => ctx.db.get(victim.userId)))?.avatarStorageId).toBe(photo);

    // Deleting the attacker's writing and account does not take it either.
    await attacker.t.mutation(api.books.remove, { bookId });
    await t.mutation(internal.users.erase, { userId: attacker.userId });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await exists(photo)).toBe(true);
  });

  test("a file the owner never attached cannot be claimed by someone else, registered or not", async () => {
    const { t, authApi, store, exists, uploadRows } = setup();
    const owner = await signInAsNewUser(t, authApi);
    const attacker = await signInAsNewUser(t, authApi);
    const file = await store();
    await owner.t.mutation(api.files.register, { storageId: file });

    await expect(attacker.t.mutation(api.files.setAvatar, { storageId: file })).rejects.toThrow();
    expect((await attacker.t.mutation(api.files.register, { storageId: file })).error).toBeTypeOf("string");
    // The refusal does not delete a good file (only an unacceptable one is discarded).
    expect(await exists(file)).toBe(true);
    expect((await uploadRows()).map((row) => row.userId)).toEqual([owner.userId]);
    // The real owner can still use it.
    await owner.t.mutation(api.files.setAvatar, { storageId: file });
  });

  test("a file with no ownership row (kept by the server) is never deleted by a user's record change", async () => {
    const { t, authApi, store, exists } = setup();
    const writer = await signInAsNewUser(t, authApi);
    const legacy = await store();
    await t.run((ctx) => ctx.db.patch(writer.userId, { avatarStorageId: legacy }));
    await writer.t.mutation(api.files.setAvatar, { storageId: await store() });
    expect(await exists(legacy)).toBe(true);
  });

  test("a co-author cannot attach the writing owner's cover file to their own profile or board", async () => {
    const { t, authApi, store } = setup();
    const owner = await signInAsNewUser(t, authApi);
    const coauthor = await signInAsNewUser(t, authApi);
    const bookId = await owner.t.mutation(api.books.create, { title: "K", visibility: "public" });
    await t.run((ctx) => ctx.db.insert("bookMembers", { bookId, userId: coauthor.userId, addedAt: 1 }));
    const file = await store();
    await owner.t.mutation(api.files.setBookCover, { bookId, storageId: file });
    await expect(coauthor.t.mutation(api.files.setAvatar, { storageId: file })).rejects.toThrow();
    await expect(coauthor.t.mutation(api.boards.add, { bookId, side: "left", kind: "image", storageId: file })).rejects.toThrow();
  });
});

describe("sweepOrphanFiles", () => {
  test("a day-old file with no owner row goes; owned, fresh and long-past-the-window files stay", async () => {
    const { t, authApi, store, exists } = setup();
    const writer = await signInAsNewUser(t, authApi);
    const start = Date.now();

    const ancient = await store(); // older than the window of this sweep
    vi.setSystemTime(start + 13 * HOUR);
    const orphan = await store();
    const owned = await store();
    await writer.t.mutation(api.files.register, { storageId: owned });
    vi.setSystemTime(start + 30 * HOUR);
    const fresh = await store(); // less than a day old

    // The sweep looks at files between 36 and 24 hours old.
    vi.setSystemTime(start + 13 * HOUR + 25 * HOUR);
    await t.mutation(internal.uploads.sweepOrphanFiles, {});
    expect(await exists(orphan)).toBe(false);
    expect(await exists(owned)).toBe(true);
    expect(await exists(fresh)).toBe(true);
    expect(await exists(ancient)).toBe(true);
  });

  test("more than one batch of orphans is swept through a cursor until the window is done", async () => {
    const { t, store, exists } = setup();
    const start = Date.now();
    const files: Id<"_storage">[] = [];
    for (let i = 0; i < 105; i++) files.push(await store());
    vi.setSystemTime(start + 25 * HOUR);
    await t.mutation(internal.uploads.sweepOrphanFiles, {});
    // The first page of 100 is done; the next waits for the rescheduled run.
    const left = [];
    for (const file of files) if (await exists(file)) left.push(file);
    expect(left.length).toBeGreaterThan(0);
    expect(left.length).toBeLessThan(105);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    for (const file of files) expect(await exists(file)).toBe(false);
  });
});

describe("sweepUnclaimed", () => {
  test("batches of 100 continue until all the stale unattached files are gone; attached and fresh ones stay", async () => {
    const { t, authApi, store, exists, uploadRows } = setup();
    const writer = await signInAsNewUser(t, authApi);
    const stale: Id<"_storage">[] = [];
    await t.run(async (ctx) => {
      for (let i = 0; i < 101; i++) {
        const storageId = await ctx.storage.store(new Blob(["x"], { type: "image/png" }));
        stale.push(storageId);
        await ctx.db.insert("uploads", { storageId, userId: writer.userId, createdAt: Date.now(), claimed: false, contentType: "image/png", size: 1 });
      }
    });
    const attached = await store();
    await writer.t.mutation(api.files.register, { storageId: attached });
    await writer.t.mutation(api.files.setAvatar, { storageId: attached });

    vi.setSystemTime(Date.now() + 25 * HOUR);
    const fresh = await store();
    await writer.t.mutation(api.files.register, { storageId: fresh });

    await t.mutation(internal.uploads.sweepUnclaimed, {});
    expect((await uploadRows()).filter((row) => !row.claimed && stale.includes(row.storageId))).toHaveLength(1);
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    for (const file of stale) expect(await exists(file)).toBe(false);
    expect(await exists(attached)).toBe(true);
    expect(await exists(fresh)).toBe(true);
    expect((await uploadRows()).map((row) => row.storageId).sort()).toEqual([attached, fresh].sort());
  });
});

describe("a deleted account's files", () => {
  test("more than 100 uploads go over several passes; another person's stay", async () => {
    const { t, authApi, store, exists, uploadRows } = setup();
    const leaving = await signInAsNewUser(t, authApi);
    const staying = await signInAsNewUser(t, authApi);
    const keep = await store();
    await staying.t.mutation(api.files.register, { storageId: keep });
    const mine: Id<"_storage">[] = [];
    await t.run(async (ctx) => {
      for (let i = 0; i < 101; i++) {
        const storageId = await ctx.storage.store(new Blob(["x"], { type: "image/png" }));
        mine.push(storageId);
        await ctx.db.insert("uploads", { storageId, userId: leaving.userId, createdAt: i, claimed: i % 2 === 0, contentType: "image/png", size: 1 });
      }
    });
    await t.mutation(internal.cleanup.purgeUserExtras, { userId: leaving.userId });
    expect((await uploadRows()).filter((row) => row.userId === leaving.userId)).toHaveLength(1);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    for (const file of mine) expect(await exists(file)).toBe(false);
    expect(await exists(keep)).toBe(true);
    expect((await uploadRows()).map((row) => row.userId)).toEqual([staying.userId]);
  });
});
