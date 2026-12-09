/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

const doc = (...paras: string[]) =>
  JSON.stringify({ type: "doc", content: paras.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })) });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup() {
  const w = setupTest(modules);
  const settle = () => w.t.finishAllScheduledFunctions(vi.runAllTimers);
  const user = (extra: Record<string, unknown> = {}) => w.t.run((ctx) => ctx.db.insert("users", { xp: 0, level: 1, ...extra }));
  const book = (ownerId: Id<"users">, extra: Record<string, unknown> = {}) =>
    w.t.run((ctx) =>
      ctx.db.insert("books", { title: "K", ownerId, visibility: "private", likeCount: 0, shareCount: 0, createdAt: 1, ...extra }),
    );
  const chapter = (bookId: Id<"books">, authorId: Id<"users">, extra: Record<string, unknown> = {}) =>
    w.t.run((ctx) =>
      ctx.db.insert("chapters", {
        bookId,
        authorId,
        title: "B",
        content: doc("bir iki üç"),
        order: 0,
        isCanonical: true,
        status: "published",
        likeCount: 0,
        shareCount: 0,
        createdAt: 10,
        ...extra,
      }),
    );
  const blob = (body = "x") => w.t.run((ctx) => ctx.storage.store(new Blob([body], { type: "image/png" })));
  return { ...w, settle, user, book, chapter, blob };
}

describe("backfillUsernames", () => {
  test("copies each user's username onto the user; users without one, and deleted users, stay as they are", async () => {
    const s = setup();
    const named = await s.user();
    const unnamed = await s.user();
    const gone = await s.user({ deletedAt: 5 });
    await s.t.run(async (ctx) => {
      await ctx.runMutation(components.authUsername.public.setUsername, { userId: named, username: "ada" });
      await ctx.runMutation(components.authUsername.public.setUsername, { userId: gone, username: "eski" });
    });
    expect(await s.t.mutation(internal.migrations.backfillUsernames, {})).toBe(3);
    const rows = await s.t.run(async (ctx) => [await ctx.db.get(named), await ctx.db.get(unnamed), await ctx.db.get(gone)]);
    expect(rows.map((u) => u?.username)).toEqual(["ada", undefined, undefined]);
  });

  test("a user that already has a copy is not touched, and a second run changes nothing", async () => {
    const s = setup();
    const copied = await s.user({ username: "kopya" });
    const fresh = await s.user();
    await s.t.run(async (ctx) => {
      await ctx.runMutation(components.authUsername.public.setUsername, { userId: copied, username: "gercek" });
      await ctx.runMutation(components.authUsername.public.setUsername, { userId: fresh, username: "yeni" });
    });
    await s.t.mutation(internal.migrations.backfillUsernames, {});
    const first = await s.t.run((ctx) => ctx.db.query("users").collect());
    expect(first.find((u) => u._id === copied)?.username).toBe("kopya");
    expect(first.find((u) => u._id === fresh)?.username).toBe("yeni");
    await s.t.mutation(internal.migrations.backfillUsernames, {});
    expect(await s.t.run((ctx) => ctx.db.query("users").collect())).toEqual(first);
  });

  test("pages through everyone, fifty at a time, until it is done", async () => {
    const s = setup();
    const ids: Id<"users">[] = [];
    for (let i = 0; i < 120; i++) ids.push(await s.user());
    await s.t.run(async (ctx) => {
      for (const [i, userId] of ids.entries()) {
        await ctx.runMutation(components.authUsername.public.setUsername, { userId, username: `kisi${i}` });
      }
    });
    expect(await s.t.mutation(internal.migrations.backfillUsernames, {})).toBe(50);
    expect((await s.t.run((ctx) => ctx.db.query("users").collect())).filter((u) => u.username !== undefined)).toHaveLength(50);
    await s.settle();
    const users = await s.t.run((ctx) => ctx.db.query("users").collect());
    expect(users.filter((u) => u.username !== undefined)).toHaveLength(120);
  });

  test("an empty deployment is a clean no-op", async () => {
    const s = setup();
    expect(await s.t.mutation(internal.migrations.backfillUsernames, {})).toBe(0);
  });
});

describe("backfillBookKinds", () => {
  test("books from before writing kinds become books; kinds already set are kept, public and private alike", async () => {
    const s = setup();
    const owner = await s.user();
    const oldPublic = await s.book(owner, { visibility: "public" });
    const oldPrivate = await s.book(owner, { visibility: "private" });
    const poem = await s.book(owner, { visibility: "public", kind: "poetry" });
    const story = await s.book(owner, { visibility: "private", kind: "story" });
    expect(await s.t.mutation(internal.migrations.backfillBookKinds, {})).toBe(2);
    const kinds = await s.t.run((ctx) => Promise.all([oldPublic, oldPrivate, poem, story].map(async (id) => (await ctx.db.get(id))?.kind)));
    expect(kinds).toEqual(["book", "book", "poetry", "story"]);
  });

  test("a second run finds nothing to do", async () => {
    const s = setup();
    await s.book(await s.user());
    expect(await s.t.mutation(internal.migrations.backfillBookKinds, {})).toBe(1);
    expect(await s.t.mutation(internal.migrations.backfillBookKinds, {})).toBe(0);
  });

  test("a hundred books per round, and it carries on by itself until none is left", async () => {
    const s = setup();
    const owner = await s.user();
    await s.t.run(async (ctx) => {
      for (let i = 0; i < 230; i++) {
        await ctx.db.insert("books", {
          title: `K${i}`, ownerId: owner, visibility: i % 2 ? "public" : "private", likeCount: 0, shareCount: 0, createdAt: 1,
        });
      }
    });
    expect(await s.t.mutation(internal.migrations.backfillBookKinds, {})).toBe(100);
    expect((await s.t.run((ctx) => ctx.db.query("books").collect())).filter((b) => b.kind === undefined)).toHaveLength(130);
    await s.settle();
    const books = await s.t.run((ctx) => ctx.db.query("books").collect());
    expect(books.filter((b) => b.kind === "book")).toHaveLength(230);
  });

  test("fewer than a hundred in the last round ends the chain", async () => {
    const s = setup();
    const owner = await s.user();
    await s.book(owner);
    await s.t.mutation(internal.migrations.backfillBookKinds, {});
    expect(await s.t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect())).toEqual([]);
  });
});

describe("backfillDeskStats", () => {
  test("the owner's own chapters give words, count and last edit; others' chapters do not, but still get their numbers", async () => {
    const s = setup();
    const owner = await s.user();
    const guest = await s.user();
    const bookId = await s.book(owner);
    const a = await s.chapter(bookId, owner, { content: doc("bir iki üç"), createdAt: 10 });
    const b = await s.chapter(bookId, owner, { content: doc("dört beş"), createdAt: 20, updatedAt: 90 });
    const branch = await s.chapter(bookId, guest, { content: doc("altı yedi sekiz dokuz"), createdAt: 30 });

    await s.t.mutation(internal.migrations.backfillDeskStats, {});
    const after = await s.t.run(async (ctx) => ({
      book: await ctx.db.get(bookId),
      a: await ctx.db.get(a),
      b: await ctx.db.get(b),
      branch: await ctx.db.get(branch),
    }));
    expect(after.book).toMatchObject({ wordCount: 5, chapterCount: 2, lastEditedAt: 90, lastEditedChapterId: b });
    // Chapters of old: words counted, and the last edit falls back to when they were made.
    expect(after.a).toMatchObject({ words: 3, updatedAt: 10 });
    expect(after.b).toMatchObject({ words: 2, updatedAt: 90 });
    expect(after.branch).toMatchObject({ words: 4, updatedAt: 30 });
  });

  test("numbers that were wrong are replaced, and a book without chapters gets zeros and no last edit", async () => {
    const s = setup();
    const owner = await s.user();
    const empty = await s.book(owner, { wordCount: 99, chapterCount: 9, lastEditedAt: 5 });
    await s.t.mutation(internal.migrations.backfillDeskStats, {});
    const book = await s.t.run((ctx) => ctx.db.get(empty));
    expect(book).toMatchObject({ wordCount: 0, chapterCount: 0 });
    expect(book?.lastEditedAt).toBeUndefined();
    expect(book?.lastEditedChapterId).toBeUndefined();
  });

  test("words already stored on a chapter are trusted, not recounted, and the result is the same on a second run", async () => {
    const s = setup();
    const owner = await s.user();
    const bookId = await s.book(owner);
    await s.chapter(bookId, owner, { content: doc("bir iki üç"), words: 100, updatedAt: 7 });
    await s.t.mutation(internal.migrations.backfillDeskStats, {});
    const once = await s.t.run(async (ctx) => [await ctx.db.get(bookId), await ctx.db.query("chapters").collect()]);
    expect(once[0]).toMatchObject({ wordCount: 100, chapterCount: 1, lastEditedAt: 7 });
    await s.t.mutation(internal.migrations.backfillDeskStats, {});
    expect(await s.t.run(async (ctx) => [await ctx.db.get(bookId), await ctx.db.query("chapters").collect()])).toEqual(once);
  });

  test("twenty books per round, chained until every book has been through", async () => {
    const s = setup();
    const owner = await s.user();
    const ids: Id<"books">[] = [];
    for (let i = 0; i < 45; i++) {
      const bookId = await s.book(owner);
      await s.chapter(bookId, owner);
      ids.push(bookId);
    }
    expect(await s.t.mutation(internal.migrations.backfillDeskStats, {})).toBe(20);
    await s.settle();
    const books = await s.t.run((ctx) => ctx.db.query("books").collect());
    expect(books).toHaveLength(45);
    expect(books.every((b) => b.wordCount === 3 && b.chapterCount === 1)).toBe(true);
  });
});

describe("backfillBookWorlds", () => {
  test("every writing gets the world named like it, linked; ones that have a world keep exactly that one", async () => {
    const s = setup();
    const owner = await s.user();
    const bare = await s.book(owner, { title: "Kuzey" });
    const served = await s.book(owner, { title: "Güney" });
    const own = await s.t.run((ctx) => ctx.db.insert("worlds", { ownerId: owner, title: "Benim dünyam", createdAt: 1, updatedAt: 1 }));
    await s.t.run((ctx) => ctx.db.insert("bookWorlds", { worldId: own, bookId: served, createdAt: 1 }));

    await s.t.mutation(internal.migrations.backfillBookWorlds, {});
    const worlds = await s.t.run((ctx) => ctx.db.query("worlds").collect());
    const links = await s.t.run((ctx) => ctx.db.query("bookWorlds").collect());
    expect(worlds).toHaveLength(2);
    const made = worlds.find((w) => w.autoForBookId === bare)!;
    expect(made).toMatchObject({ title: "Kuzey", ownerId: owner });
    expect(links.filter((l) => l.bookId === bare).map((l) => l.worldId)).toEqual([made._id]);
    expect(links.filter((l) => l.bookId === served).map((l) => l.worldId)).toEqual([own]);
  });

  test("classics get no world of their own", async () => {
    const s = setup();
    const author = await s.user({ classicAuthor: "Yazar" });
    await s.book(author, { classic: { author: "Yazar", source: "x", sourceUrl: "y", license: "z" }, visibility: "public" });
    await s.t.mutation(internal.migrations.backfillBookWorlds, {});
    expect(await s.t.run((ctx) => ctx.db.query("worlds").collect())).toEqual([]);
  });

  test("a second run creates nothing more; the characters of a book follow its new world", async () => {
    const s = setup();
    const owner = await s.user();
    const bookId = await s.book(owner);
    const entityId = await s.t.run((ctx) =>
      ctx.db.insert("entities", { kind: "character", name: "Selin", fields: {}, custom: [], images: [], creatorId: owner, createdAt: 1, updatedAt: 1 }),
    );
    await s.t.run((ctx) => ctx.db.insert("bookEntities", { bookId, entityId }));
    await s.t.mutation(internal.migrations.backfillBookWorlds, {});
    await s.t.mutation(internal.migrations.backfillBookWorlds, {});
    const worlds = await s.t.run((ctx) => ctx.db.query("worlds").collect());
    expect(worlds).toHaveLength(1);
    expect(await s.t.run((ctx) => ctx.db.query("bookWorlds").collect())).toHaveLength(1);
    const linked = await s.t.run((ctx) => ctx.db.query("worldEntities").collect());
    expect(linked.map((l) => [l.worldId, l.entityId])).toEqual([[worlds[0]._id, entityId]]);
  });

  test("twenty books per round, chained to the end", async () => {
    const s = setup();
    const owner = await s.user();
    for (let i = 0; i < 45; i++) await s.book(owner, { title: `K${i}` });
    expect(await s.t.mutation(internal.migrations.backfillBookWorlds, {})).toBe(20);
    await s.settle();
    expect(await s.t.run((ctx) => ctx.db.query("worlds").collect())).toHaveLength(45);
  });
});

describe("backfillSearchText", () => {
  test("chapters without searchable words get them; ones that have them are left alone", async () => {
    const s = setup();
    const owner = await s.user();
    const bookId = await s.book(owner);
    const old = await s.chapter(bookId, owner, { content: doc("Eski <b> metin", "ikinci satır") });
    const done = await s.chapter(bookId, owner, { content: doc("yeni metin"), searchText: "elle yazılmış" });
    await s.t.mutation(internal.migrations.backfillSearchText, {});
    const rows = await s.t.run(async (ctx) => [await ctx.db.get(old), await ctx.db.get(done)]);
    expect(rows[0]?.searchText).toBe("Eski <b> metin ikinci satır");
    expect(rows[1]?.searchText).toBe("elle yazılmış");
  });

  test("project documents follow the chapters; an empty document stays unset", async () => {
    const s = setup();
    const owner = await s.user();
    const bookId = await s.book(owner);
    const item = (content: string, extra: Record<string, unknown> = {}) =>
      s.t.run((ctx) =>
        ctx.db.insert("projectItems", { bookId, type: "doc", title: "D", content, order: 0, words: 0, createdAt: 1, updatedAt: 1, ...extra }),
      );
    const filled = await item(doc("karakter notları"));
    const empty = await item("");
    const kept = await item(doc("başka"), { searchText: "kalsın" });
    await s.chapter(bookId, owner);
    await s.t.mutation(internal.migrations.backfillSearchText, {});
    await s.settle();
    const rows = await s.t.run(async (ctx) => [await ctx.db.get(filled), await ctx.db.get(empty), await ctx.db.get(kept)]);
    expect(rows.map((r) => r?.searchText)).toEqual(["karakter notları", undefined, "kalsın"]);
  });

  test("ten chapters per page; every one is reached, then the documents stage runs", async () => {
    const s = setup();
    const owner = await s.user();
    const bookId = await s.book(owner);
    for (let i = 0; i < 25; i++) await s.chapter(bookId, owner, { content: doc(`söz ${i}`) });
    expect(await s.t.mutation(internal.migrations.backfillSearchText, {})).toBe(10);
    expect((await s.t.run((ctx) => ctx.db.query("chapters").collect())).filter((c) => c.searchText !== undefined)).toHaveLength(10);
    await s.settle();
    const chapters = await s.t.run((ctx) => ctx.db.query("chapters").collect());
    expect(chapters.every((c) => /^söz \d+$/u.test(c.searchText ?? ""))).toBe(true);
  });

  test("the documents stage on its own, and a second run changes nothing", async () => {
    const s = setup();
    const owner = await s.user();
    const bookId = await s.book(owner);
    await s.t.run((ctx) =>
      ctx.db.insert("projectItems", { bookId, type: "doc", title: "D", content: doc("not"), order: 0, words: 0, createdAt: 1, updatedAt: 1 }),
    );
    expect(await s.t.mutation(internal.migrations.backfillSearchText, { stage: "projectItems", cursor: null })).toBe(1);
    await s.settle();
    const once = await s.t.run((ctx) => ctx.db.query("projectItems").collect());
    expect(once[0].searchText).toBe("not");
    await s.t.mutation(internal.migrations.backfillSearchText, {});
    await s.settle();
    expect(await s.t.run((ctx) => ctx.db.query("projectItems").collect())).toEqual(once);
  });
});

describe("backfillUploads", () => {
  test("every stored file a record points at gets an owner row: covers, avatars, wallpapers, entity pictures, board pictures", async () => {
    const s = setup();
    const writer = await s.user();
    const creator = await s.user();
    const cover = await s.blob("cover");
    const avatar = await s.blob("avatar");
    const wall = await s.blob("wall");
    const portrait = await s.blob("portrait");
    const map = await s.blob("map");
    const pinned = await s.blob("pin");
    const bookId = await s.book(writer, { coverStorageId: cover });
    await s.t.run(async (ctx) => {
      await ctx.db.patch(creator, { avatarStorageId: avatar, wallpaperStorageId: wall });
      await ctx.db.insert("entities", {
        kind: "character", name: "E", fields: {}, custom: [], creatorId: creator, createdAt: 1, updatedAt: 1,
        images: [{ storageId: portrait }, { storageId: map, slot: "map" }],
      });
      await ctx.db.insert("boardItems", { ownerId: writer, bookId, side: "left", order: 0, kind: "image", storageId: pinned, createdAt: 1 });
    });

    await s.t.mutation(internal.migrations.backfillUploads, {});
    await s.settle();
    const rows = await s.t.run((ctx) => ctx.db.query("uploads").collect());
    const owners = new Map(rows.map((r) => [r.storageId, r.userId]));
    expect(rows).toHaveLength(6);
    expect(owners.get(cover)).toBe(writer);
    expect(owners.get(avatar)).toBe(creator);
    expect(owners.get(wall)).toBe(creator);
    expect(owners.get(portrait)).toBe(creator);
    expect(owners.get(map)).toBe(creator);
    expect(owners.get(pinned)).toBe(writer);
    expect(rows.every((r) => r.claimed)).toBe(true);
    expect(rows.find((r) => r.storageId === cover)).toMatchObject({ contentType: "image/png", size: 5 });
  });

  test("a file that already has an owner keeps it, and a second run adds nothing", async () => {
    const s = setup();
    const writer = await s.user();
    const first = await s.user();
    const cover = await s.blob();
    await s.book(writer, { coverStorageId: cover });
    await s.t.run((ctx) => ctx.db.insert("uploads", { storageId: cover, userId: first, createdAt: 1, claimed: true }));
    await s.t.mutation(internal.migrations.backfillUploads, {});
    await s.settle();
    const rows = await s.t.run((ctx) => ctx.db.query("uploads").collect());
    expect(rows.map((r) => [r.storageId, r.userId])).toEqual([[cover, first]]);
    await s.t.mutation(internal.migrations.backfillUploads, {});
    await s.settle();
    expect(await s.t.run((ctx) => ctx.db.query("uploads").collect())).toEqual(rows);
  });

  test("a record pointing at a file that no longer exists is passed over", async () => {
    const s = setup();
    const writer = await s.user();
    const lost = await s.blob();
    await s.t.run((ctx) => ctx.storage.delete(lost));
    await s.book(writer, { coverStorageId: lost });
    await s.t.mutation(internal.migrations.backfillUploads, {});
    await s.settle();
    expect(await s.t.run((ctx) => ctx.db.query("uploads").collect())).toEqual([]);
  });

  test("one file used by two records gets one row, the first to reach it decides", async () => {
    const s = setup();
    const a = await s.user();
    const b = await s.user();
    const shared = await s.blob();
    await s.book(a, { coverStorageId: shared });
    await s.book(b, { coverStorageId: shared });
    await s.t.mutation(internal.migrations.backfillUploads, {});
    await s.settle();
    expect(await s.t.run((ctx) => ctx.db.query("uploads").collect())).toHaveLength(1);
  });

  test("fifty records per page, every page reached, stage by stage", async () => {
    const s = setup();
    const writer = await s.user();
    const files: Id<"_storage">[] = [];
    for (let i = 0; i < 70; i++) {
      const file = await s.blob(`f${i}`);
      files.push(file);
      await s.book(writer, { coverStorageId: file });
    }
    expect(await s.t.mutation(internal.migrations.backfillUploads, {})).toBe(50);
    expect(await s.t.run((ctx) => ctx.db.query("uploads").collect())).toHaveLength(50);
    await s.settle();
    const rows = await s.t.run((ctx) => ctx.db.query("uploads").collect());
    expect(new Set(rows.map((r) => r.storageId))).toEqual(new Set(files));
  });

  test("a stage can be run alone: users only reads users", async () => {
    const s = setup();
    const writer = await s.user();
    const cover = await s.blob();
    const avatar = await s.blob();
    await s.t.run((ctx) => ctx.db.patch(writer, { avatarStorageId: avatar }));
    await s.book(writer, { coverStorageId: cover });
    expect(await s.t.mutation(internal.migrations.backfillUploads, { stage: "users", cursor: null })).toBe(1);
    const rows = await s.t.run((ctx) => ctx.db.query("uploads").collect());
    expect(rows.map((r) => r.storageId)).toEqual([avatar]);
    await s.settle();
    // The chain continued from users on: entities and boards had nothing, the cover (books stage) was never visited.
    expect((await s.t.run((ctx) => ctx.db.query("uploads").collect())).map((r) => r.storageId)).toEqual([avatar]);
  });
});
