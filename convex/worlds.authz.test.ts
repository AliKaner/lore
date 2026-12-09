/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

// owner + co-author + beta reader + stranger, all signed in, plus a
// signed-out client. The owner has a private book (with its own auto world)
// and an extra world of their own.
async function cast() {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const coAuthor = await signInAsNewUser(t, authApi);
  const beta = await signInAsNewUser(t, authApi);
  const stranger = await signInAsNewUser(t, authApi);
  const bookId = await owner.t.mutation(api.books.create, { title: "Gizli", visibility: "private" });
  await t.run(async (ctx) => {
    await ctx.db.insert("bookMembers", { bookId, userId: coAuthor.userId, addedAt: 1 });
    await ctx.db.insert("betaReaders", { bookId, userId: beta.userId, addedAt: 1 });
  });
  const worldId = await owner.t.mutation(api.worlds.create, { title: "Evren" });
  const worldRows = (id: Id<"worlds">) => t.run((ctx) => ctx.db.get(id));
  return { t, owner, coAuthor, beta, stranger, bookId, worldId, worldRows };
}

describe("worlds are private to their owner", () => {
  test("only the owner can read a world, its entities or its book list", async () => {
    const { t, owner, coAuthor, beta, stranger, bookId, worldId } = await cast();
    await owner.t.mutation(api.worlds.attachBook, { worldId, bookId });
    const entityId = await owner.t.mutation(api.entities.create, { kind: "character", name: "Ada", bookId });

    expect((await owner.t.query(api.worlds.get, { worldId }))?.entities.map((e) => e._id)).toEqual([entityId]);
    expect((await owner.t.query(api.entities.listForWorld, { worldId })).map((e) => e._id)).toEqual([entityId]);

    for (const who of [coAuthor.t, beta.t, stranger.t, t]) {
      expect(await who.query(api.worlds.get, { worldId })).toBeNull();
      expect(await who.query(api.entities.listForWorld, { worldId })).toEqual([]);
      expect(await who.query(api.worlds.listForBook, { bookId })).toEqual([]);
      expect(await who.query(api.worlds.listMine, {})).toEqual([]);
    }
  });

  test("listMine lists only the caller's worlds, most recently touched first, with live counts", async () => {
    const { t, owner, stranger, bookId, worldId } = await cast();
    const older = await owner.t.mutation(api.worlds.create, { title: "Eski" });
    await t.run(async (ctx) => {
      await ctx.db.patch(older, { updatedAt: 10 });
      await ctx.db.patch(worldId, { updatedAt: 20 });
    });
    await stranger.t.mutation(api.worlds.create, { title: "Başkasının" });
    await owner.t.mutation(api.worlds.attachBook, { worldId, bookId });

    const mine = await owner.t.query(api.worlds.listMine, {});
    const titles = mine.map((w) => w.title);
    expect(titles).not.toContain("Başkasının");
    // book auto world + Evren + Eski; Evren was touched by attachBook so it is first.
    expect(titles.slice(0, 1)).toEqual(["Evren"]);
    expect(mine.map((w) => w._id)).toContain(older);
    expect(mine.map((w) => w.updatedAt)).toEqual([...mine.map((w) => w.updatedAt)].sort((a, b) => b - a));
    const evren = mine.find((w) => w._id === worldId)!;
    expect(evren).toMatchObject({ bookCount: 1, bookIds: [bookId], entityCount: 0, parentId: null, description: null });
  });

  test("a signed-out visitor gets nothing and cannot write", async () => {
    const { t, bookId, worldId } = await cast();
    expect(await t.query(api.worlds.listMine, {})).toEqual([]);
    await expect(t.mutation(api.worlds.create, { title: "X" })).rejects.toThrow();
    await expect(t.mutation(api.worlds.update, { worldId, title: "X" })).rejects.toThrow();
    await expect(t.mutation(api.worlds.attachBook, { worldId, bookId })).rejects.toThrow();
    await expect(t.mutation(api.worlds.detachBook, { worldId, bookId })).rejects.toThrow();
    await expect(t.mutation(api.worlds.ensureForBook, { bookId })).rejects.toThrow();
  });

  test("co-authors, beta readers and strangers cannot change the owner's world", async () => {
    const { owner, coAuthor, beta, stranger, bookId, worldId, worldRows } = await cast();
    await owner.t.mutation(api.worlds.attachBook, { worldId, bookId });
    const before = await worldRows(worldId);
    for (const who of [coAuthor, beta, stranger]) {
      await expect(who.t.mutation(api.worlds.update, { worldId, title: "Ele geçirildi" })).rejects.toThrow();
      await expect(who.t.mutation(api.worlds.attachBook, { worldId, bookId })).rejects.toThrow();
      await expect(who.t.mutation(api.worlds.detachBook, { worldId, bookId })).rejects.toThrow();
      await expect(who.t.mutation(api.worlds.ensureForBook, { bookId })).rejects.toThrow();
    }
    expect(await worldRows(worldId)).toEqual(before);
    expect((await owner.t.query(api.worlds.get, { worldId }))?.books.map((b) => b._id)).toEqual([bookId]);
  });
});

describe("id smuggling between users", () => {
  test("a world can't be linked to someone else's book, nor a book to someone else's world", async () => {
    const { t, owner, stranger, bookId, worldId } = await cast();
    const theirWorld = await stranger.t.mutation(api.worlds.create, { title: "Onun dünyası" });
    const theirBook = await stranger.t.mutation(api.books.create, { title: "Onun", visibility: "public" });

    await expect(owner.t.mutation(api.worlds.attachBook, { worldId, bookId: theirBook })).rejects.toThrow();
    await expect(owner.t.mutation(api.worlds.attachBook, { worldId: theirWorld, bookId })).rejects.toThrow();
    const links = await t.run((ctx) => ctx.db.query("bookWorlds").collect());
    expect(links.some((l) => l.worldId === worldId && l.bookId === theirBook)).toBe(false);
    expect(links.some((l) => l.worldId === theirWorld && l.bookId === bookId)).toBe(false);
  });

  test("creating or moving a world under someone else's world is refused", async () => {
    const { owner, stranger, worldId, worldRows } = await cast();
    const theirWorld = await stranger.t.mutation(api.worlds.create, { title: "Onun" });
    await expect(owner.t.mutation(api.worlds.create, { title: "Alt", parentWorldId: theirWorld })).rejects.toThrow();
    await expect(owner.t.mutation(api.worlds.update, { worldId, parentWorldId: theirWorld })).rejects.toThrow();
    expect((await worldRows(worldId))?.parentWorldId).toBeUndefined();
    // …and they cannot reach into mine either.
    await expect(stranger.t.mutation(api.worlds.create, { title: "Alt", parentWorldId: worldId })).rejects.toThrow();
  });

  test("ensureForBook refuses a book that isn't the caller's, even a public one", async () => {
    const { owner, stranger } = await cast();
    const publicBook = await stranger.t.mutation(api.books.create, { title: "Açık", visibility: "public" });
    await expect(owner.t.mutation(api.worlds.ensureForBook, { bookId: publicBook })).rejects.toThrow();
  });

  test("detachBook with a book that isn't linked changes nothing", async () => {
    const { t, owner, stranger, bookId, worldId } = await cast();
    await owner.t.mutation(api.worlds.attachBook, { worldId, bookId });
    const theirBook = await stranger.t.mutation(api.books.create, { title: "Onun", visibility: "public" });
    const before = await t.run((ctx) => ctx.db.query("bookWorlds").collect());
    await owner.t.mutation(api.worlds.detachBook, { worldId, bookId: theirBook });
    expect(await t.run((ctx) => ctx.db.query("bookWorlds").collect())).toEqual(before);
  });

  test("an owner's world listing ignores a link to a world that is someone else's", async () => {
    const { t, owner, stranger, bookId } = await cast();
    const foreign = await stranger.t.mutation(api.worlds.create, { title: "Yabancı" });
    // Bad data: the owner's book linked to a stranger's world.
    await t.run((ctx) => ctx.db.insert("bookWorlds", { bookId, worldId: foreign, createdAt: 1 }));
    const seen = await owner.t.query(api.worlds.listForBook, { bookId });
    expect(seen.map((w) => w._id)).not.toContain(foreign);
  });
});

describe("worlds.update / create bounds", () => {
  test("titles are trimmed, required and capped at 160; descriptions at 4000 and blank clears", async () => {
    const { owner, worldId, worldRows } = await cast();
    await expect(owner.t.mutation(api.worlds.create, { title: "   " })).rejects.toThrow();
    await expect(owner.t.mutation(api.worlds.create, { title: "a".repeat(161) })).rejects.toThrow();
    const max = await owner.t.mutation(api.worlds.create, { title: ` ${"a".repeat(160)} ` });
    expect((await worldRows(max))?.title).toBe("a".repeat(160));

    await expect(owner.t.mutation(api.worlds.update, { worldId, title: "  " })).rejects.toThrow();
    await expect(owner.t.mutation(api.worlds.update, { worldId, description: "d".repeat(4001) })).rejects.toThrow();
    expect((await worldRows(worldId))?.title).toBe("Evren");

    await owner.t.mutation(api.worlds.update, { worldId, description: "  Büyük bir yer  " });
    expect((await worldRows(worldId))?.description).toBe("Büyük bir yer");
    await owner.t.mutation(api.worlds.update, { worldId, description: "   " });
    expect((await worldRows(worldId))?.description).toBeUndefined();
  });

  test("parentWorldId: null lifts a world out of its parent; omitted keeps it", async () => {
    const { owner, worldId, worldRows } = await cast();
    const child = await owner.t.mutation(api.worlds.create, { title: "Alt", parentWorldId: worldId });
    await owner.t.mutation(api.worlds.update, { worldId: child, title: "Alt 2" });
    expect((await worldRows(child))?.parentWorldId).toBe(worldId);
    await owner.t.mutation(api.worlds.update, { worldId: child, parentWorldId: null });
    expect((await worldRows(child))?.parentWorldId).toBeUndefined();
    expect((await owner.t.query(api.worlds.get, { worldId }))?.children).toEqual([]);
  });

  test("a world made for a book stops following the book once the writer picks a different name", async () => {
    const { owner, bookId, worldRows } = await cast();
    const auto = (await owner.t.query(api.worlds.listForBook, { bookId }))[0]._id;
    expect((await worldRows(auto))?.autoForBookId).toBe(bookId);
    // Saving the same name again is not "choosing" one.
    await owner.t.mutation(api.worlds.update, { worldId: auto, title: "Gizli" });
    expect((await worldRows(auto))?.autoForBookId).toBe(bookId);
    await owner.t.mutation(api.worlds.update, { worldId: auto, title: "Başka ad" });
    expect((await worldRows(auto))?.autoForBookId).toBeUndefined();
  });
});

describe("detachBook and ensureForBook", () => {
  test("detaching removes only that link: the world, the book and the cast all stay", async () => {
    const { owner, bookId, worldId, worldRows } = await cast();
    const other = await owner.t.mutation(api.books.create, { title: "Diğer", visibility: "private" });
    const hero = await owner.t.mutation(api.entities.create, { kind: "character", name: "Ada", bookId });
    await owner.t.mutation(api.worlds.attachBook, { worldId, bookId });
    await owner.t.mutation(api.worlds.attachBook, { worldId, bookId: other });

    await owner.t.mutation(api.worlds.detachBook, { worldId, bookId });
    const view = await owner.t.query(api.worlds.get, { worldId });
    expect(view?.books.map((b) => b._id)).toEqual([other]);
    expect(view?.entities.map((e) => e._id)).toEqual([hero]);
    expect(await worldRows(worldId)).not.toBeNull();
    expect((await owner.t.query(api.books.get, { bookId }))?._id).toBe(bookId);
    // Idempotent.
    await owner.t.mutation(api.worlds.detachBook, { worldId, bookId });
    expect((await owner.t.query(api.worlds.get, { worldId }))?.books.map((b) => b._id)).toEqual([other]);
  });

  test("attaching twice keeps one link", async () => {
    const { t, owner, bookId, worldId } = await cast();
    await owner.t.mutation(api.worlds.attachBook, { worldId, bookId });
    await owner.t.mutation(api.worlds.attachBook, { worldId, bookId });
    const links = await t.run((ctx) => ctx.db.query("bookWorlds").withIndex("by_world", (q) => q.eq("worldId", worldId)).collect());
    expect(links).toHaveLength(1);
  });

  test("ensureForBook returns the book's existing world, and makes a fresh one after the last is detached", async () => {
    const { t, owner, bookId } = await cast();
    const existing = (await owner.t.query(api.worlds.listForBook, { bookId }))[0]._id;
    expect(await owner.t.mutation(api.worlds.ensureForBook, { bookId })).toBe(existing);
    expect(await owner.t.mutation(api.worlds.ensureForBook, { bookId })).toBe(existing);

    await owner.t.mutation(api.worlds.detachBook, { worldId: existing, bookId });
    expect(await owner.t.query(api.worlds.listForBook, { bookId })).toEqual([]);
    const fresh = await owner.t.mutation(api.worlds.ensureForBook, { bookId });
    expect(fresh).not.toBe(existing);
    expect((await owner.t.query(api.worlds.listForBook, { bookId })).map((w) => w._id)).toEqual([fresh]);
    // The book's characters live in the new world.
    const hero = await owner.t.mutation(api.entities.create, { kind: "character", name: "Ada", bookId });
    expect((await owner.t.query(api.entities.listForWorld, { worldId: fresh })).map((e) => e._id)).toEqual([hero]);
    expect(await t.run((ctx) => ctx.db.query("worlds").collect())).toHaveLength(3); // auto, Evren, fresh
  });

  test("a book that predates worlds gets one, with the characters it already has", async () => {
    const { t, owner } = await cast();
    const bookId = await owner.t.mutation(api.books.create, { title: "Eski kitap", visibility: "private" });
    const hero = await owner.t.mutation(api.entities.create, { kind: "character", name: "Ada", bookId });
    await t.run(async (ctx) => {
      for (const row of await ctx.db.query("bookWorlds").withIndex("by_book", (q) => q.eq("bookId", bookId)).collect()) {
        await ctx.db.delete(row.worldId);
        await ctx.db.delete(row._id);
      }
      for (const row of await ctx.db.query("worldEntities").withIndex("by_entity", (q) => q.eq("entityId", hero)).collect()) {
        await ctx.db.delete(row._id);
      }
    });
    expect(await owner.t.query(api.worlds.listForBook, { bookId })).toEqual([]);
    const worldId = await owner.t.mutation(api.worlds.ensureForBook, { bookId });
    expect((await owner.t.query(api.entities.listForWorld, { worldId })).map((e) => e._id)).toEqual([hero]);
  });
});

describe("universeOfBook visibility", () => {
  test("a private book's universe is open to owner, co-author and beta reader only", async () => {
    const { t, owner, coAuthor, beta, stranger, bookId } = await cast();
    const hero = await owner.t.mutation(api.entities.create, { kind: "character", name: "Ada", bookId });
    for (const who of [owner, coAuthor, beta]) {
      const universe = await who.t.query(api.worlds.universeOfBook, { bookId });
      expect(universe.entities.map((e) => e._id)).toEqual([hero]);
      expect(universe.worlds).toHaveLength(1);
    }
    for (const who of [stranger.t, t]) {
      expect(await who.query(api.worlds.universeOfBook, { bookId })).toEqual({ worlds: [], entities: [], events: [] });
    }
  });

  test("a public book's universe is open to everyone, signed out included", async () => {
    const { t, owner, stranger, bookId } = await cast();
    await owner.t.mutation(api.books.update, { bookId, visibility: "public" });
    const hero = await owner.t.mutation(api.entities.create, { kind: "character", name: "Ada", bookId });
    for (const who of [stranger.t, t]) {
      expect((await who.query(api.worlds.universeOfBook, { bookId })).entities.map((e) => e._id)).toEqual([hero]);
    }
  });

  test("a trashed book's universe is the owner's alone — co-authors and beta readers lose it too", async () => {
    const { t, owner, coAuthor, beta, stranger, bookId } = await cast();
    await owner.t.mutation(api.entities.create, { kind: "character", name: "Ada", bookId });
    await t.run((ctx) => ctx.db.patch(bookId, { trashedAt: Date.now() }));
    expect((await owner.t.query(api.worlds.universeOfBook, { bookId })).entities).toHaveLength(1);
    for (const who of [coAuthor.t, beta.t, stranger.t, t]) {
      expect(await who.query(api.worlds.universeOfBook, { bookId })).toEqual({ worlds: [], entities: [], events: [] });
    }
  });

  test("events of another book in the same world, and of a world above, are told apart", async () => {
    const { owner, bookId } = await cast();
    const other = await owner.t.mutation(api.books.create, { title: "Diğer", visibility: "private" });
    const universe = await owner.t.mutation(api.worlds.create, { title: "Evren" });
    const region = await owner.t.mutation(api.worlds.create, { title: "Bölge", parentWorldId: universe });
    await owner.t.mutation(api.worlds.attachBook, { worldId: region, bookId });
    await owner.t.mutation(api.worlds.attachBook, { worldId: region, bookId: other });

    await owner.t.mutation(api.events.create, { title: "Dünya olayı", year: 5, worldId: region });
    await owner.t.mutation(api.events.create, { title: "Üst dünya olayı", year: 1, worldId: universe });
    await owner.t.mutation(api.events.create, { title: "Benim olayım", year: 3, worldId: region, bookId });
    await owner.t.mutation(api.events.create, { title: "Diğerinin olayı", year: 2, worldId: region, bookId: other });
    await owner.t.mutation(api.events.create, { title: "Tarihsiz", bookId });

    const seen = await owner.t.query(api.worlds.universeOfBook, { bookId });
    expect(seen.events.map((e) => e.title)).toEqual(["Üst dünya olayı", "Benim olayım", "Dünya olayı", "Tarihsiz"]);
    const regionView = seen.worlds.find((w) => w.title === "Bölge");
    expect(regionView?.path).toEqual(["Evren"]);
    expect(seen.events.find((e) => e.title === "Üst dünya olayı")?.worldTitle).toBe("Evren");
  });
});
