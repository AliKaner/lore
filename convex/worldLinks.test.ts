/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import type { Doc, Id } from "./_generated/dataModel";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";
import {
  MAX_DEPTH,
  ancestorsOf,
  ensureBookWorld,
  followBookTitle,
  linkBookEntitiesToWorld,
  linkEntityToBookWorlds,
  linkEntityToWorld,
  wouldNestInItself,
  worldsOfBook,
} from "./worldLinks";

const modules = import.meta.glob("./**/*.ts");

async function setup() {
  const { t, authApi } = setupTest(modules);
  const { userId, t: asUser } = await signInAsNewUser(t, authApi);
  const world = (title: string, parentWorldId?: Id<"worlds">, extra: Partial<Doc<"worlds">> = {}) =>
    t.run((ctx) => ctx.db.insert("worlds", { ownerId: userId, title, parentWorldId, createdAt: 1, updatedAt: 1, ...extra }));
  // Created through the API (so the row is complete), then stripped of the
  // world books.create makes and retitled raw, so each test starts from a
  // world-less book with any title it likes.
  const book = async (title: string) => {
    const id = await asUser.mutation(api.books.create, { title: "x", visibility: "private" });
    await t.run(async (ctx) => {
      for (const row of await ctx.db.query("bookWorlds").withIndex("by_book", (q) => q.eq("bookId", id)).collect()) {
        await ctx.db.delete(row.worldId);
        await ctx.db.delete(row._id);
      }
      await ctx.db.patch(id, { title });
    });
    return id;
  };
  const entity = (name: string) =>
    t.run((ctx) =>
      ctx.db.insert("entities", { kind: "character", name, fields: {}, custom: [], images: [], creatorId: userId, createdAt: 1, updatedAt: 1 }),
    );
  const link = (bookId: Id<"books">, worldId: Id<"worlds">) => t.run((ctx) => ctx.db.insert("bookWorlds", { bookId, worldId, createdAt: 1 }));
  const bookEntity = (bookId: Id<"books">, entityId: Id<"entities">) => t.run((ctx) => ctx.db.insert("bookEntities", { bookId, entityId }));
  const worldEntityIds = async (worldId: Id<"worlds">) =>
    (await t.run((ctx) => ctx.db.query("worldEntities").withIndex("by_world", (q) => q.eq("worldId", worldId)).collect())).map((row) => row.entityId);
  return { t, userId, world, book, entity, link, bookEntity, worldEntityIds };
}

describe("ancestorsOf", () => {
  test("lists the worlds above, nearest first", async () => {
    const { t, world } = await setup();
    const a = await world("A");
    const b = await world("B", a);
    const c = await world("C", b);
    const chain = await t.run(async (ctx) => ancestorsOf(ctx, (await ctx.db.get(c))!));
    expect(chain.map((w) => w.title)).toEqual(["B", "A"]);
  });

  test("a world with no parent has no ancestors", async () => {
    const { t, world } = await setup();
    const a = await world("A");
    expect(await t.run(async (ctx) => ancestorsOf(ctx, (await ctx.db.get(a))!))).toEqual([]);
  });

  test("a loop in bad data ends the walk instead of running away", async () => {
    const { t, world } = await setup();
    const a = await world("A");
    const b = await world("B", a);
    await t.run((ctx) => ctx.db.patch(a, { parentWorldId: b }));
    const chain = await t.run(async (ctx) => ancestorsOf(ctx, (await ctx.db.get(a))!));
    expect(chain.map((w) => w.title)).toEqual(["B"]);
  });

  test("stops after MAX_DEPTH, and at a parent that no longer exists", async () => {
    const { t, world } = await setup();
    let parent = await world("root");
    for (let i = 0; i < MAX_DEPTH + 5; i++) parent = await world(`w${i}`, parent);
    const deep = await t.run(async (ctx) => ancestorsOf(ctx, (await ctx.db.get(parent))!));
    expect(deep).toHaveLength(MAX_DEPTH);

    const gone = await world("gone");
    const orphan = await world("orphan", gone);
    await t.run((ctx) => ctx.db.delete(gone));
    expect(await t.run(async (ctx) => ancestorsOf(ctx, (await ctx.db.get(orphan))!))).toEqual([]);
  });
});

describe("wouldNestInItself", () => {
  test("refuses itself and anything it contains, allows the rest", async () => {
    const { t, world } = await setup();
    const top = await world("top");
    const mid = await world("mid", top);
    const low = await world("low", mid);
    const other = await world("other");
    const check = (w: Id<"worlds">, p: Id<"worlds">) => t.run((ctx) => wouldNestInItself(ctx, w, p));
    expect(await check(top, top)).toBe(true);
    expect(await check(top, low)).toBe(true);
    expect(await check(top, mid)).toBe(true);
    expect(await check(mid, low)).toBe(true);
    // Moving a leaf up or sideways is fine.
    expect(await check(low, top)).toBe(false);
    expect(await check(low, other)).toBe(false);
    expect(await check(other, low)).toBe(false);
  });

  test("a parent that doesn't exist can't make a loop", async () => {
    const { t, world } = await setup();
    const a = await world("a");
    const gone = await world("gone");
    await t.run((ctx) => ctx.db.delete(gone));
    expect(await t.run((ctx) => wouldNestInItself(ctx, a, gone))).toBe(false);
  });
});

describe("book ↔ world ↔ entity links", () => {
  test("worldsOfBook skips links whose world was deleted", async () => {
    const { t, world, book, link } = await setup();
    const bookId = await book("Kitap");
    const alive = await world("alive");
    const dead = await world("dead");
    await link(bookId, alive);
    await link(bookId, dead);
    await t.run((ctx) => ctx.db.delete(dead));
    expect((await t.run((ctx) => worldsOfBook(ctx, bookId))).map((w) => w._id)).toEqual([alive]);
  });

  test("linking an entity to a world twice makes one link", async () => {
    const { t, world, entity, worldEntityIds } = await setup();
    const w = await world("w");
    const e = await entity("Ada");
    await t.run((ctx) => linkEntityToWorld(ctx, w, e));
    await t.run((ctx) => linkEntityToWorld(ctx, w, e));
    expect(await worldEntityIds(w)).toEqual([e]);
  });

  test("an entity joins every world of its book, and only those", async () => {
    const { t, world, book, entity, link, worldEntityIds } = await setup();
    const bookId = await book("Kitap");
    const w1 = await world("w1");
    const w2 = await world("w2");
    const elsewhere = await world("elsewhere");
    await link(bookId, w1);
    await link(bookId, w2);
    const e = await entity("Ada");
    await t.run((ctx) => linkEntityToBookWorlds(ctx, bookId, e));
    expect(await worldEntityIds(w1)).toEqual([e]);
    expect(await worldEntityIds(w2)).toEqual([e]);
    expect(await worldEntityIds(elsewhere)).toEqual([]);
  });

  test("linking a book's cast to a world is repeatable and leaves other books' cast out", async () => {
    const { t, world, book, entity, bookEntity, worldEntityIds } = await setup();
    const mine = await book("Benim");
    const theirs = await book("Onların");
    const w = await world("w");
    const a = await entity("A");
    const b = await entity("B");
    const stray = await entity("Stray");
    await bookEntity(mine, a);
    await bookEntity(mine, b);
    await bookEntity(theirs, stray);
    await t.run((ctx) => linkBookEntitiesToWorld(ctx, mine, w));
    await t.run((ctx) => linkBookEntitiesToWorld(ctx, mine, w));
    expect((await worldEntityIds(w)).sort()).toEqual([a, b].sort());
  });
});

describe("ensureBookWorld", () => {
  test("a book with no world gets one of its name, linked, with its cast in it", async () => {
    const { t, userId, book, entity, bookEntity, worldEntityIds } = await setup();
    const bookId = await book("  Kuzey  ");
    const e = await entity("Ada");
    await bookEntity(bookId, e);
    const worldId = await t.run(async (ctx) => ensureBookWorld(ctx, (await ctx.db.get(bookId))!));

    const world = await t.run((ctx) => ctx.db.get(worldId));
    expect(world).toMatchObject({ title: "Kuzey", ownerId: userId, autoForBookId: bookId });
    expect((await t.run((ctx) => worldsOfBook(ctx, bookId))).map((w) => w._id)).toEqual([worldId]);
    expect(await worldEntityIds(worldId)).toEqual([e]);
  });

  test("is safe to call again, and keeps the world a book already has", async () => {
    const { t, world, book, link } = await setup();
    const bookId = await book("Kitap");
    const mine = await world("Benim dünyam");
    await link(bookId, mine);
    const first = await t.run(async (ctx) => ensureBookWorld(ctx, (await ctx.db.get(bookId))!));
    const second = await t.run(async (ctx) => ensureBookWorld(ctx, (await ctx.db.get(bookId))!));
    expect(first).toBe(mine);
    expect(second).toBe(mine);
    expect(await t.run((ctx) => ctx.db.query("worlds").collect())).toHaveLength(1);
  });

  test("a long title is cut to 160 characters; a blank one still yields a named world", async () => {
    const { t, book } = await setup();
    const long = await book("x".repeat(300));
    const longWorld = await t.run(async (ctx) => ensureBookWorld(ctx, (await ctx.db.get(long))!));
    expect((await t.run((ctx) => ctx.db.get(longWorld)))?.title).toBe("x".repeat(160));

    const blank = await book("   ");
    const blankWorld = await t.run(async (ctx) => ensureBookWorld(ctx, (await ctx.db.get(blank))!));
    expect((await t.run((ctx) => ctx.db.get(blankWorld)))?.title.trim().length).toBeGreaterThan(0);
  });
});

describe("followBookTitle", () => {
  test("renames the world made for the book while it still wears the book's old title", async () => {
    const { t, book } = await setup();
    const bookId = await book("Eski");
    const worldId = await t.run(async (ctx) => ensureBookWorld(ctx, (await ctx.db.get(bookId))!));
    await t.run(async (ctx) => followBookTitle(ctx, (await ctx.db.get(bookId))!, "  Yeni  "));
    expect((await t.run((ctx) => ctx.db.get(worldId)))?.title).toBe("Yeni");
  });

  test("leaves alone a world the writer renamed, and worlds made for other books", async () => {
    const { t, world, book, link } = await setup();
    const bookId = await book("Eski");
    const other = await book("Başka");
    const renamed = await world("Kendi adım", undefined, { autoForBookId: bookId });
    const forOther = await world("Eski", undefined, { autoForBookId: other });
    const shared = await world("Eski"); // a shared world that merely has the same name
    await link(bookId, renamed);
    await link(bookId, forOther);
    await link(bookId, shared);
    await t.run(async (ctx) => followBookTitle(ctx, (await ctx.db.get(bookId))!, "Yeni"));
    const titles = await t.run(async (ctx) => (await Promise.all([renamed, forOther, shared].map((id) => ctx.db.get(id)))).map((w) => w!.title));
    expect(titles).toEqual(["Kendi adım", "Eski", "Eski"]);
  });

  test("a blank new title keeps the old name; a long one is cut", async () => {
    const { t, book } = await setup();
    const bookId = await book("Eski");
    const worldId = await t.run(async (ctx) => ensureBookWorld(ctx, (await ctx.db.get(bookId))!));
    await t.run(async (ctx) => followBookTitle(ctx, (await ctx.db.get(bookId))!, "   "));
    expect((await t.run((ctx) => ctx.db.get(worldId)))?.title).toBe("Eski");

    await t.run(async (ctx) => followBookTitle(ctx, (await ctx.db.get(bookId))!, "y".repeat(400)));
    expect((await t.run((ctx) => ctx.db.get(worldId)))?.title).toBe("y".repeat(160));
  });
});
