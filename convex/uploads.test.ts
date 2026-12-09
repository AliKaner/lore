/// <reference types="vite/client" />
import { describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

function setup() {
  const { t, authApi } = setupTest(modules);
  const store = (type = "image/png", bytes: BlobPart = "x") => t.run((ctx) => ctx.storage.store(new Blob([bytes], { type })));
  const exists = async (id: Id<"_storage">) => (await t.run((ctx) => ctx.storage.getUrl(id))) !== null;
  return { t, authApi, store, exists };
}

describe("who a stored file belongs to", () => {
  test("a stranger cannot attach, then delete, someone else's file", async () => {
    const { t, authApi, store, exists } = setup();
    const victim = await signInAsNewUser(t, authApi);
    const attacker = await signInAsNewUser(t, authApi);
    const photo = await store();
    await victim.t.mutation(api.files.setAvatar, { storageId: photo });
    const bookId = await victim.t.mutation(api.books.create, { title: "Kitap", visibility: "public" });
    const cover = await store();
    await victim.t.mutation(api.files.setBookCover, { bookId, storageId: cover });

    // The attacker learns both ids from public records and tries every way in.
    const myBook = await attacker.t.mutation(api.books.create, { title: "Benim", visibility: "public" });
    const myEntity = await attacker.t.mutation(api.entities.create, { kind: "character", name: "Ben" });
    for (const stolen of [photo, cover]) {
      await expect(attacker.t.mutation(api.files.setAvatar, { storageId: stolen })).rejects.toThrow("Bu görsel sana ait değil.");
      await expect(attacker.t.mutation(api.files.setWallpaper, { storageId: stolen })).rejects.toThrow("Bu görsel sana ait değil.");
      await expect(attacker.t.mutation(api.files.setBookCover, { bookId: myBook, storageId: stolen })).rejects.toThrow("Bu görsel sana ait değil.");
      await expect(attacker.t.mutation(api.entities.addImage, { entityId: myEntity, storageId: stolen })).rejects.toThrow("Bu görsel sana ait değil.");
      await expect(
        attacker.t.mutation(api.boards.add, { bookId: myBook, side: "left", kind: "image", storageId: stolen }),
      ).rejects.toThrow("Bu görsel sana ait değil.");
      expect((await attacker.t.mutation(api.files.register, { storageId: stolen })).error).toBe("Bu görsel sana ait değil.");
    }
    expect(await exists(photo)).toBe(true);
    expect(await exists(cover)).toBe(true);
  });

  test("replacing a picture deletes the old file, and only the owner's", async () => {
    const { t, authApi, store, exists } = setup();
    const writer = await signInAsNewUser(t, authApi);
    const first = await store();
    const second = await store();
    await writer.t.mutation(api.files.setAvatar, { storageId: first });
    await writer.t.mutation(api.files.setAvatar, { storageId: first });
    expect(await exists(first)).toBe(true);
    await writer.t.mutation(api.files.setAvatar, { storageId: second });
    expect(await exists(first)).toBe(false);
    expect(await exists(second)).toBe(true);

    const bookId = await writer.t.mutation(api.books.create, { title: "Kitap", visibility: "public" });
    const cover1 = await store();
    const cover2 = await store();
    await writer.t.mutation(api.files.setBookCover, { bookId, storageId: cover1 });
    await writer.t.mutation(api.files.setBookCover, { bookId, storageId: cover2 });
    expect(await exists(cover1)).toBe(false);

    const wall1 = await store();
    const wall2 = await store();
    await writer.t.mutation(api.files.setWallpaper, { storageId: wall1 });
    await writer.t.mutation(api.files.setWallpaper, { storageId: wall2 });
    expect(await exists(wall1)).toBe(false);
    expect(await exists(wall2)).toBe(true);
  });

  test("a file a record already points at, from before ownership was tracked, is claimed by its owner on migration", async () => {
    const { t, authApi, store, exists } = setup();
    const owner = await signInAsNewUser(t, authApi);
    const attacker = await signInAsNewUser(t, authApi);
    const legacy = await store();
    await t.run((ctx) => ctx.db.patch(owner.userId, { avatarStorageId: legacy }));

    vi.useFakeTimers();
    try {
      await t.mutation(internal.migrations.backfillUploads, {});
      await t.finishAllScheduledFunctions(vi.runAllTimers);
    } finally {
      vi.useRealTimers();
    }
    await t.run(async (ctx) => {
      const rows = await ctx.db.query("uploads").collect();
      expect(rows.map((row) => [row.storageId, row.userId, row.claimed])).toEqual([[legacy, owner.userId, true]]);
    });
    await expect(attacker.t.mutation(api.files.setAvatar, { storageId: legacy })).rejects.toThrow("Bu görsel sana ait değil.");

    await owner.t.mutation(api.files.setAvatar, { storageId: await store() });
    expect(await exists(legacy)).toBe(false);
  });
});

describe("what may be uploaded", () => {
  test("SVG, HTML and other non-pictures are refused, and registering deletes them", async () => {
    const { t, authApi, store, exists } = setup();
    const writer = await signInAsNewUser(t, authApi);
    for (const type of ["image/svg+xml", "text/html", "application/pdf", ""]) {
      const file = await store(type);
      await expect(writer.t.mutation(api.files.setAvatar, { storageId: file })).rejects.toThrow(
        "Yalnızca PNG, JPEG, WebP, GIF ve AVIF görseller yüklenebilir.",
      );
      expect((await writer.t.mutation(api.files.register, { storageId: file })).error).toBe(
        "Yalnızca PNG, JPEG, WebP, GIF ve AVIF görseller yüklenebilir.",
      );
      expect(await exists(file)).toBe(false);
    }
    for (const type of ["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"]) {
      const file = await store(type);
      expect((await writer.t.mutation(api.files.register, { storageId: file })).error).toBeNull();
      await writer.t.mutation(api.files.setAvatar, { storageId: file });
    }
  });

  test("a file over 10 MB is refused", async () => {
    const { t, authApi, store, exists } = setup();
    const writer = await signInAsNewUser(t, authApi);
    const big = await store("image/png", new Uint8Array(10 * 1024 * 1024 + 1));
    expect((await writer.t.mutation(api.files.register, { storageId: big })).error).toBe("Görsel 10 MB'tan büyük olamaz.");
    expect(await exists(big)).toBe(false);
    const fine = await store("image/png", new Uint8Array(1024));
    expect((await writer.t.mutation(api.files.register, { storageId: fine })).error).toBeNull();
  });

  test("upload URLs are rate limited and the unattached ones are capped", async () => {
    const { t, authApi, store } = setup();
    const writer = await signInAsNewUser(t, authApi);
    for (let i = 0; i < 20; i++) await writer.t.mutation(api.files.generateUploadUrl, {});
    await expect(writer.t.mutation(api.files.generateUploadUrl, {})).rejects.toThrow("Çok hızlı gidiyorsun, birazdan tekrar dene.");

    const other = await signInAsNewUser(t, authApi);
    for (let i = 0; i < 40; i++) await other.t.mutation(api.files.register, { storageId: await store() });
    await expect(other.t.mutation(api.files.generateUploadUrl, {})).rejects.toThrow(
      "Tamamlanmamış çok fazla yüklemen var; birazdan tekrar dene.",
    );
  });
});

describe("sweeping uploads nobody attached", () => {
  test("unattached files go after a day; attached ones stay", async () => {
    vi.useFakeTimers();
    try {
      const { t, authApi, store, exists } = setup();
      const writer = await signInAsNewUser(t, authApi);
      const kept = await store();
      await writer.t.mutation(api.files.setAvatar, { storageId: kept });
      const registered = await store();
      await writer.t.mutation(api.files.register, { storageId: registered });
      const raw = await store("text/html");

      await t.mutation(internal.uploads.sweepUnclaimed, {});
      await t.mutation(internal.uploads.sweepOrphanFiles, {});
      expect([await exists(kept), await exists(registered), await exists(raw)]).toEqual([true, true, true]);

      vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000 + 60_000);
      await t.mutation(internal.uploads.sweepUnclaimed, {});
      await t.mutation(internal.uploads.sweepOrphanFiles, { to: Date.now() + 1, from: 0 });
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      expect([await exists(kept), await exists(registered), await exists(raw)]).toEqual([true, false, false]);
    } finally {
      vi.useRealTimers();
    }
  });
});
