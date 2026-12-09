/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function cast() {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const coAuthor = await signInAsNewUser(t, authApi);
  const beta = await signInAsNewUser(t, authApi);
  const stranger = await signInAsNewUser(t, authApi);
  const bookId = await owner.t.mutation(api.books.create, { title: "Kitap", visibility: "private" });
  await t.run(async (ctx) => {
    await ctx.db.insert("bookMembers", { bookId, userId: coAuthor.userId, addedAt: 1 });
    await ctx.db.insert("betaReaders", { bookId, userId: beta.userId, addedAt: 1 });
  });
  const ada = await owner.t.mutation(api.entities.create, { kind: "character", name: "Ada", bookId });
  const upload = () => t.run((ctx) => ctx.storage.store(new Blob(["x"], { type: "image/png" })));
  return { t, owner, coAuthor, beta, stranger, bookId, ada, upload };
}

describe("reading entities", () => {
  test("a creator sees everything; a reader sees an entity only through a book they may view that contains it", async () => {
    const { t, owner, coAuthor, beta, stranger, bookId, ada } = await cast();
    const loose = await owner.t.mutation(api.entities.create, { kind: "place", name: "Serbest" });

    expect((await owner.t.query(api.entities.get, { entityId: ada }))?.canEdit).toBe(true);
    // Readers with access to the (private) book get a read-only view through it.
    for (const who of [coAuthor.t, beta.t]) {
      expect(await who.query(api.entities.get, { entityId: ada })).toBeNull(); // no book given
      const view = await who.query(api.entities.get, { entityId: ada, bookId });
      expect(view).toMatchObject({ name: "Ada", canEdit: false, books: [], worlds: [] });
      // An entity that is not part of that book stays hidden even through it.
      expect(await who.query(api.entities.get, { entityId: loose, bookId })).toBeNull();
      expect((await who.query(api.entities.listForBook, { bookId })).map((e) => e._id)).toEqual([ada]);
    }
    for (const who of [stranger.t, t]) {
      expect(await who.query(api.entities.get, { entityId: ada, bookId })).toBeNull();
      expect(await who.query(api.entities.listForBook, { bookId })).toEqual([]);
    }
  });

  test("a trashed book exposes nothing to anyone but the owner", async () => {
    const { t, owner, coAuthor, bookId, ada } = await cast();
    await t.run((ctx) => ctx.db.patch(bookId, { trashedAt: Date.now() }));
    expect(await coAuthor.t.query(api.entities.get, { entityId: ada, bookId })).toBeNull();
    expect(await coAuthor.t.query(api.entities.listForBook, { bookId })).toEqual([]);
    expect((await owner.t.query(api.entities.listForBook, { bookId })).map((e) => e._id)).toEqual([ada]);
  });

  test("linked characters only show up for a reader when they are in the same book", async () => {
    const { owner, coAuthor, bookId, ada } = await cast();
    const father = await owner.t.mutation(api.entities.create, { kind: "character", name: "Baba", bookId });
    const outside = await owner.t.mutation(api.entities.create, { kind: "character", name: "Dışarıdaki" });
    await owner.t.mutation(api.entities.setLinks, { entityId: ada, role: "father", toIds: [father] });
    await owner.t.mutation(api.entities.setLinks, { entityId: ada, role: "mother", toIds: [outside] });

    const mine = await owner.t.query(api.entities.get, { entityId: ada });
    expect(mine?.links.father.map((c) => c.name)).toEqual(["Baba"]);
    expect(mine?.links.mother.map((c) => c.name)).toEqual(["Dışarıdaki"]);
    const theirs = await coAuthor.t.query(api.entities.get, { entityId: ada, bookId });
    expect(theirs?.links.father.map((c) => c.name)).toEqual(["Baba"]);
    expect(theirs?.links.mother).toEqual([]);
  });

  test("listMine lists only the caller's entities, newest edit first, and filters by kind", async () => {
    const { t, owner, stranger, ada } = await cast();
    const place = await owner.t.mutation(api.entities.create, { kind: "place", name: "Liman" });
    await stranger.t.mutation(api.entities.create, { kind: "character", name: "Yabancı" });
    await t.run(async (ctx) => {
      await ctx.db.patch(ada, { updatedAt: 100 });
      await ctx.db.patch(place, { updatedAt: 200 });
    });
    expect((await owner.t.query(api.entities.listMine, {})).map((e) => e._id)).toEqual([place, ada]);
    expect((await owner.t.query(api.entities.listMine, { kind: "character" })).map((e) => e._id)).toEqual([ada]);
    expect(await owner.t.query(api.entities.listMine, { kind: "weapon" })).toEqual([]);
    expect((await stranger.t.query(api.entities.listMine, {})).map((e) => e.name)).toEqual(["Yabancı"]);
    expect(await t.query(api.entities.listMine, {})).toEqual([]);
  });
});

describe("writing entities: only the creator", () => {
  test("co-authors, beta readers, strangers and signed-out visitors can't change, link, picture or delete it", async () => {
    const { t, owner, coAuthor, beta, stranger, bookId, ada, upload } = await cast();
    const world = await owner.t.mutation(api.worlds.create, { title: "W" });
    const other = await owner.t.mutation(api.entities.create, { kind: "character", name: "B" });
    const pic = await upload();
    const before = await t.run((ctx) => ctx.db.get(ada));

    for (const who of [coAuthor.t, beta.t, stranger.t, t]) {
      await expect(who.mutation(api.entities.update, { entityId: ada, name: "Ele geçti" })).rejects.toThrow();
      await expect(who.mutation(api.entities.setLinks, { entityId: ada, role: "father", toIds: [other] })).rejects.toThrow();
      await expect(who.mutation(api.entities.addImage, { entityId: ada, storageId: pic })).rejects.toThrow();
      await expect(who.mutation(api.entities.removeImage, { entityId: ada, storageId: pic })).rejects.toThrow();
      await expect(who.mutation(api.entities.makeCover, { entityId: ada, storageId: pic })).rejects.toThrow();
      await expect(who.mutation(api.entities.attachToBook, { entityId: ada, bookId })).rejects.toThrow();
      await expect(who.mutation(api.entities.detachFromBook, { entityId: ada, bookId })).rejects.toThrow();
      await expect(who.mutation(api.entities.attachToWorld, { entityId: ada, worldId: world })).rejects.toThrow();
      await expect(who.mutation(api.entities.detachFromWorld, { entityId: ada, worldId: world })).rejects.toThrow();
      await expect(who.mutation(api.entities.remove, { entityId: ada })).rejects.toThrow();
    }
    expect(await t.run((ctx) => ctx.db.get(ada))).toEqual(before);
    // The upload was never claimed by the failed attempts of others.
    expect(await t.run((ctx) => ctx.db.query("uploads").collect())).toEqual([]);
  });

  test("a co-author can't create a character inside the owner's book", async () => {
    const { coAuthor, beta, bookId } = await cast();
    for (const who of [coAuthor, beta]) {
      await expect(who.t.mutation(api.entities.create, { kind: "character", name: "Sızma", bookId })).rejects.toThrow();
    }
  });

  test("creating needs a sign-in, and a name that fits", async () => {
    const { t, owner } = await cast();
    await expect(t.mutation(api.entities.create, { kind: "character", name: "X" })).rejects.toThrow();
    await expect(owner.t.mutation(api.entities.create, { kind: "character", name: "   " })).rejects.toThrow();
    await expect(owner.t.mutation(api.entities.create, { kind: "character", name: "x".repeat(500) })).rejects.toThrow();
    const id = await owner.t.mutation(api.entities.create, { kind: "character", name: "  Selin   Kaya  " });
    expect((await t.run((ctx) => ctx.db.get(id)))?.name).toBe("Selin Kaya");
  });
});

describe("id smuggling", () => {
  test("creating an entity in someone else's book or world is refused", async () => {
    const { t, owner, stranger } = await cast();
    const theirBook = await stranger.t.mutation(api.books.create, { title: "Onun", visibility: "public" });
    const theirWorld = await stranger.t.mutation(api.worlds.create, { title: "Onun dünyası" });
    const count = (await t.run((ctx) => ctx.db.query("entities").collect())).length;
    await expect(owner.t.mutation(api.entities.create, { kind: "character", name: "A", bookId: theirBook })).rejects.toThrow();
    await expect(owner.t.mutation(api.entities.create, { kind: "character", name: "B", worldId: theirWorld })).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("entities").collect())).toHaveLength(count);
  });

  test("a book must be linked to the world an entity is created in", async () => {
    const { owner, bookId } = await cast();
    const world = await owner.t.mutation(api.worlds.create, { title: "W" });
    await expect(owner.t.mutation(api.entities.create, { kind: "character", name: "A", bookId, worldId: world })).rejects.toThrow();
    await owner.t.mutation(api.worlds.attachBook, { worldId: world, bookId });
    const id = await owner.t.mutation(api.entities.create, { kind: "character", name: "A", bookId, worldId: world });
    expect((await owner.t.query(api.entities.listForWorld, { worldId: world })).map((e) => e._id)).toContain(id);
  });

  test("my entity can't be pinned to someone else's book or world, nor theirs to mine", async () => {
    const { t, owner, stranger, bookId, ada } = await cast();
    const theirBook = await stranger.t.mutation(api.books.create, { title: "Onun", visibility: "public" });
    const theirWorld = await stranger.t.mutation(api.worlds.create, { title: "Onun dünyası" });
    const theirEntity = await stranger.t.mutation(api.entities.create, { kind: "character", name: "O" });
    const myWorld = await owner.t.mutation(api.worlds.create, { title: "Benim" });

    await expect(owner.t.mutation(api.entities.attachToBook, { entityId: ada, bookId: theirBook })).rejects.toThrow();
    await expect(owner.t.mutation(api.entities.attachToWorld, { entityId: ada, worldId: theirWorld })).rejects.toThrow();
    await expect(owner.t.mutation(api.entities.attachToBook, { entityId: theirEntity, bookId })).rejects.toThrow();
    await expect(owner.t.mutation(api.entities.attachToWorld, { entityId: theirEntity, worldId: myWorld })).rejects.toThrow();
    await expect(owner.t.mutation(api.entities.detachFromWorld, { entityId: ada, worldId: theirWorld })).rejects.toThrow();
    await expect(owner.t.mutation(api.entities.detachFromBook, { entityId: ada, bookId: theirBook })).rejects.toThrow();

    expect(await t.run((ctx) => ctx.db.query("bookEntities").withIndex("by_entity", (q) => q.eq("entityId", theirEntity)).collect())).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("worldEntities").withIndex("by_entity", (q) => q.eq("entityId", theirEntity)).collect())).toEqual([]);
  });

  test("links can only point at the caller's own entities, of the allowed kinds, never at itself", async () => {
    const { t, owner, stranger, ada } = await cast();
    const theirs = await stranger.t.mutation(api.entities.create, { kind: "character", name: "O" });
    const place = await owner.t.mutation(api.entities.create, { kind: "place", name: "P" });
    const dad = await owner.t.mutation(api.entities.create, { kind: "character", name: "Baba" });
    const mum = await owner.t.mutation(api.entities.create, { kind: "character", name: "Anne" });
    await owner.t.mutation(api.entities.setLinks, { entityId: ada, role: "father", toIds: [dad] });

    await expect(owner.t.mutation(api.entities.setLinks, { entityId: ada, role: "father", toIds: [theirs] })).rejects.toThrow();
    await expect(owner.t.mutation(api.entities.setLinks, { entityId: ada, role: "father", toIds: [ada] })).rejects.toThrow();
    await expect(owner.t.mutation(api.entities.setLinks, { entityId: ada, role: "father", toIds: [place] })).rejects.toThrow();
    await expect(owner.t.mutation(api.entities.setLinks, { entityId: ada, role: "father", toIds: [dad, mum] })).rejects.toThrow();
    await expect(owner.t.mutation(api.entities.setLinks, { entityId: ada, role: "nonsense", toIds: [] })).rejects.toThrow();
    // Every refused attempt left the previous link in place.
    const rows = await t.run((ctx) => ctx.db.query("entityLinks").collect());
    expect(rows.map((r) => [r.fromId, r.role, r.toId])).toEqual([[ada, "father", dad]]);

    // Replace, then clear.
    await owner.t.mutation(api.entities.setLinks, { entityId: ada, role: "father", toIds: [mum] });
    expect((await t.run((ctx) => ctx.db.query("entityLinks").collect())).map((r) => r.toId)).toEqual([mum]);
    await owner.t.mutation(api.entities.setLinks, { entityId: ada, role: "father", toIds: [] });
    expect(await t.run((ctx) => ctx.db.query("entityLinks").collect())).toEqual([]);
  });
});

describe("attach / detach", () => {
  test("attaching to a book also links it to that book's worlds, and is idempotent", async () => {
    const { t, owner, bookId } = await cast();
    const loose = await owner.t.mutation(api.entities.create, { kind: "character", name: "Serbest" });
    const worldId = (await owner.t.query(api.worlds.listForBook, { bookId }))[0]._id;
    expect((await owner.t.query(api.entities.listForWorld, { worldId })).map((e) => e._id)).not.toContain(loose);
    await owner.t.mutation(api.entities.attachToBook, { entityId: loose, bookId });
    await owner.t.mutation(api.entities.attachToBook, { entityId: loose, bookId });
    expect((await owner.t.query(api.entities.listForWorld, { worldId })).map((e) => e._id)).toContain(loose);
    const rows = await t.run((ctx) => ctx.db.query("bookEntities").withIndex("by_entity", (q) => q.eq("entityId", loose)).collect());
    expect(rows).toHaveLength(1);
  });

  test("attachToWorld / detachFromWorld: one link, removable, repeatable; the entity itself survives", async () => {
    const { t, owner, ada } = await cast();
    const world = await owner.t.mutation(api.worlds.create, { title: "W" });
    await owner.t.mutation(api.entities.attachToWorld, { entityId: ada, worldId: world });
    await owner.t.mutation(api.entities.attachToWorld, { entityId: ada, worldId: world });
    expect(await t.run((ctx) => ctx.db.query("worldEntities").withIndex("by_world", (q) => q.eq("worldId", world)).collect())).toHaveLength(1);
    expect((await owner.t.query(api.entities.get, { entityId: ada }))?.worlds.map((w) => w._id)).toContain(world);

    await owner.t.mutation(api.entities.detachFromWorld, { entityId: ada, worldId: world });
    await owner.t.mutation(api.entities.detachFromWorld, { entityId: ada, worldId: world });
    expect(await owner.t.query(api.entities.listForWorld, { worldId: world })).toEqual([]);
    expect(await t.run((ctx) => ctx.db.get(ada))).not.toBeNull();
  });

  test("detaching from a book leaves the entity and its world links, but removes its project document", async () => {
    const { t, owner, bookId, ada } = await cast();
    const worldId = (await owner.t.query(api.worlds.listForBook, { bookId }))[0]._id;
    await owner.t.mutation(api.entities.detachFromBook, { entityId: ada, bookId });
    expect(await owner.t.query(api.entities.listForBook, { bookId })).toEqual([]);
    expect(await t.run((ctx) => ctx.db.get(ada))).not.toBeNull();
    expect((await owner.t.query(api.entities.listForWorld, { worldId })).map((e) => e._id)).toEqual([ada]);

    const project = await owner.t.mutation(api.books.create, { title: "Proje", kind: "project", visibility: "private" });
    await owner.t.mutation(api.projects.create, { bookId: project, type: "doc", title: "Selin", record: "character" });
    const item = (await t.run((ctx) => ctx.db.query("projectItems").collect()))[0];
    await owner.t.mutation(api.entities.detachFromBook, { entityId: item.entityId!, bookId: project });
    expect(await t.run((ctx) => ctx.db.get(item._id))).toBeNull();
    expect(await t.run((ctx) => ctx.db.get(item.entityId!))).not.toBeNull();
  });
});

describe("pictures", () => {
  const imagesOf = (t: Awaited<ReturnType<typeof cast>>["t"], id: Id<"entities">) => t.run(async (ctx) => (await ctx.db.get(id))!.images.map((i) => i.storageId));

  test("removeImage drops the picture, deletes the file and its upload row, and keeps the others", async () => {
    const { t, owner, ada, upload } = await cast();
    const [p1, p2] = [await upload(), await upload()];
    await owner.t.mutation(api.entities.addImage, { entityId: ada, storageId: p1 });
    await owner.t.mutation(api.entities.addImage, { entityId: ada, storageId: p2 });
    await owner.t.mutation(api.entities.removeImage, { entityId: ada, storageId: p1 });
    expect(await imagesOf(t, ada)).toEqual([p2]);
    expect(await t.run((ctx) => ctx.storage.getUrl(p1))).toBeNull();
    expect(await t.run((ctx) => ctx.storage.getUrl(p2))).not.toBeNull();
    expect((await t.run((ctx) => ctx.db.query("uploads").collect())).map((u) => u.storageId)).toEqual([p2]);
  });

  test("removing a picture that isn't on the entity changes nothing — and never deletes another record's file", async () => {
    const { t, owner, stranger, ada, upload } = await cast();
    const mine = await upload();
    await owner.t.mutation(api.entities.addImage, { entityId: ada, storageId: mine });
    const theirEntity = await stranger.t.mutation(api.entities.create, { kind: "character", name: "O" });
    const theirPic = await upload();
    await stranger.t.mutation(api.entities.addImage, { entityId: theirEntity, storageId: theirPic });

    await owner.t.mutation(api.entities.removeImage, { entityId: ada, storageId: theirPic });
    expect(await t.run((ctx) => ctx.storage.getUrl(theirPic))).not.toBeNull();
    expect(await imagesOf(t, theirEntity)).toEqual([theirPic]);
    expect(await imagesOf(t, ada)).toEqual([mine]);
  });

  test("a file somebody else uploaded can't be attached to my entity", async () => {
    const { t, owner, stranger, ada, upload } = await cast();
    const theirEntity = await stranger.t.mutation(api.entities.create, { kind: "character", name: "O" });
    const theirPic = await upload();
    await stranger.t.mutation(api.entities.addImage, { entityId: theirEntity, storageId: theirPic });
    await expect(owner.t.mutation(api.entities.addImage, { entityId: ada, storageId: theirPic })).rejects.toThrow();
    expect(await imagesOf(t, ada)).toEqual([]);
  });

  test("deleting an entity deletes its pictures and all its links, then sweeps its traces", async () => {
    const { t, owner, bookId, ada, upload } = await cast();
    const pic = await upload();
    await owner.t.mutation(api.entities.addImage, { entityId: ada, storageId: pic });
    const dad = await owner.t.mutation(api.entities.create, { kind: "character", name: "Baba", bookId });
    await owner.t.mutation(api.entities.setLinks, { entityId: dad, role: "father", toIds: [ada] });
    await owner.t.mutation(api.boards.add, { bookId, side: "left", kind: "entity", entityId: ada });
    await owner.t.mutation(api.entities.remove, { entityId: ada });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(await t.run((ctx) => ctx.db.get(ada))).toBeNull();
    expect(await t.run((ctx) => ctx.storage.getUrl(pic))).toBeNull();
    expect(await t.run((ctx) => ctx.db.query("entityLinks").collect())).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("bookEntities").withIndex("by_entity", (q) => q.eq("entityId", ada)).collect())).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("worldEntities").withIndex("by_entity", (q) => q.eq("entityId", ada)).collect())).toEqual([]);
    expect((await owner.t.query(api.entities.listForBook, { bookId })).map((e) => e._id)).toEqual([dad]);
  });
});

describe("update bounds", () => {
  test("summary and unknown fields are validated; a blank field is cleared; a failed update changes nothing", async () => {
    const { t, owner, ada } = await cast();
    await owner.t.mutation(api.entities.update, { entityId: ada, summary: "  kısa  ", fields: { age: " 24 " } });
    expect(await t.run((ctx) => ctx.db.get(ada))).toMatchObject({ summary: "kısa", fields: { age: "24" } });

    await expect(owner.t.mutation(api.entities.update, { entityId: ada, name: "Yeni", fields: { nope: "x" } })).rejects.toThrow();
    await expect(owner.t.mutation(api.entities.update, { entityId: ada, summary: "s".repeat(5000) })).rejects.toThrow();
    await expect(owner.t.mutation(api.entities.update, { entityId: ada, name: "   " })).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.get(ada))).toMatchObject({ name: "Ada", summary: "kısa" });

    await owner.t.mutation(api.entities.update, { entityId: ada, summary: "", fields: { age: "  " } });
    const row = await t.run((ctx) => ctx.db.get(ada));
    expect(row?.summary).toBeUndefined();
    expect(row?.fields.age).toBeUndefined();
  });

  test("renaming an entity renames the project document that stands for it", async () => {
    const { t, owner } = await cast();
    const project = await owner.t.mutation(api.books.create, { title: "Proje", kind: "project", visibility: "private" });
    await owner.t.mutation(api.projects.create, { bookId: project, type: "doc", title: "Selin", record: "character" });
    const item = (await t.run((ctx) => ctx.db.query("projectItems").collect()))[0];
    await owner.t.mutation(api.entities.update, { entityId: item.entityId!, name: "Selin Kaya" });
    expect((await t.run((ctx) => ctx.db.get(item._id)))?.title).toBe("Selin Kaya");
  });
});
