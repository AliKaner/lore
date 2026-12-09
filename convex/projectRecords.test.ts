/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";
import { MAX_ITEMS, deleteItem, dropRecordItems, itemsOf, refreshStats, retitleRecordItems } from "./projectRecords";

const modules = import.meta.glob("./**/*.ts");

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function setup() {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const book = () => owner.t.mutation(api.books.create, { title: "Proje", kind: "project", visibility: "private" });
  const bookA = await book();
  const bookB = await book();
  const item = (bookId: Id<"books">, extra: Partial<Doc<"projectItems">> = {}) =>
    t.run((ctx) =>
      ctx.db.insert("projectItems", { bookId, type: "doc", title: "Belge", content: "", order: 1, words: 0, createdAt: 1, updatedAt: 1, ...extra }),
    );
  const entity = (name = "Ada") =>
    t.run((ctx) => ctx.db.insert("entities", { kind: "character", name, fields: {}, custom: [], images: [], creatorId: owner.userId, createdAt: 1, updatedAt: 1 }));
  const event = (title = "Olay") => t.run((ctx) => ctx.db.insert("events", { creatorId: owner.userId, title, order: 1, createdAt: 1 }));
  const link = (bookId: Id<"books">, fromId: Id<"projectItems">, toId: Id<"projectItems">) =>
    t.run((ctx) => ctx.db.insert("projectLinks", { bookId, fromId, toId }));
  const get = <T extends "projectItems" | "books" | "projectLinks">(id: Id<T>) => t.run((ctx) => ctx.db.get(id));
  return { t, owner, bookA, bookB, item, entity, event, link, get };
}

describe("itemsOf", () => {
  test("returns only that project's items, capped one past the limit so callers can tell it is full", async () => {
    const { t, bookA, bookB, item } = await setup();
    await item(bookB);
    await item(bookA);
    await item(bookA);
    expect(await t.run((ctx) => itemsOf(ctx, bookA))).toHaveLength(2);

    await t.run(async (ctx) => {
      for (let i = 0; i < MAX_ITEMS; i++) {
        await ctx.db.insert("projectItems", { bookId: bookA, type: "folder", title: "f", content: "", order: i, words: 0, createdAt: 1, updatedAt: 1 });
      }
    });
    expect(await t.run((ctx) => itemsOf(ctx, bookA))).toHaveLength(MAX_ITEMS + 1);
  });
});

describe("refreshStats", () => {
  test("counts documents (not folders) and adds up their words, per project", async () => {
    const { t, bookA, bookB, item, get } = await setup();
    await item(bookA, { words: 10 });
    await item(bookA, { words: 5 });
    await item(bookA, { type: "folder", words: 0 });
    await item(bookB, { words: 99 });
    vi.setSystemTime(5_000_000_000_000);
    await t.run((ctx) => refreshStats(ctx, bookA));
    expect(await get(bookA)).toMatchObject({ chapterCount: 2, wordCount: 15, lastEditedAt: 5_000_000_000_000 });
    // Project B wasn't refreshed, so it still has the numbers it was created with.
    expect((await get(bookB))?.wordCount ?? 0).toBe(0);
  });

  test("an emptied project goes back to zero", async () => {
    const { t, bookA, item, get } = await setup();
    const only = await item(bookA, { words: 7 });
    await t.run((ctx) => refreshStats(ctx, bookA));
    expect(await get(bookA)).toMatchObject({ chapterCount: 1, wordCount: 7 });
    await t.run((ctx) => deleteItem(ctx, only));
    await t.run((ctx) => refreshStats(ctx, bookA));
    expect(await get(bookA)).toMatchObject({ chapterCount: 0, wordCount: 0 });
  });
});

describe("deleteItem", () => {
  test("removes the item and every link to or from it, leaving other links alone", async () => {
    const { t, bookA, item, link, get } = await setup();
    const [a, b, c] = [await item(bookA), await item(bookA), await item(bookA)];
    await link(bookA, a, b);
    await link(bookA, c, a);
    const keep = await link(bookA, b, c);
    await t.run((ctx) => deleteItem(ctx, a));
    expect(await get(a)).toBeNull();
    expect((await t.run((ctx) => ctx.db.query("projectLinks").collect())).map((l) => l._id)).toEqual([keep]);
    expect(await get(b)).not.toBeNull();
  });
});

describe("a record and its documents", () => {
  test("renaming an entity or an event retitles every document standing for it, and only those", async () => {
    const { t, bookA, bookB, item, entity, event, get } = await setup();
    const ada = await entity();
    const other = await entity("Başka");
    const fight = await event();
    const inA = await item(bookA, { recordKind: "character", entityId: ada, title: "Ada" });
    const inB = await item(bookB, { recordKind: "character", entityId: ada, title: "Ada" });
    const unrelated = await item(bookA, { recordKind: "character", entityId: other, title: "Başka" });
    const evItem = await item(bookA, { recordKind: "event", eventId: fight, title: "Olay" });

    vi.setSystemTime(7_000_000_000_000);
    await t.run((ctx) => retitleRecordItems(ctx, { entityId: ada }, "Ada Yıldız"));
    expect((await get(inA))?.title).toBe("Ada Yıldız");
    expect((await get(inB))?.title).toBe("Ada Yıldız");
    expect((await get(unrelated))?.title).toBe("Başka");
    expect((await get(evItem))?.title).toBe("Olay");
    expect((await get(inA))?.updatedAt).toBe(7_000_000_000_000);

    await t.run((ctx) => retitleRecordItems(ctx, { eventId: fight }, "Savaş"));
    expect((await get(evItem))?.title).toBe("Savaş");
  });

  test("retitling to the name a document already has leaves it untouched", async () => {
    const { t, bookA, item, entity, get } = await setup();
    const ada = await entity();
    const doc = await item(bookA, { entityId: ada, title: "Ada", updatedAt: 42 });
    await t.run((ctx) => retitleRecordItems(ctx, { entityId: ada }, "Ada"));
    expect((await get(doc))?.updatedAt).toBe(42);
  });

  test("a record that is gone takes its documents from every project, with their links, and re-counts each", async () => {
    const { t, bookA, bookB, item, entity, link, get } = await setup();
    const ada = await entity();
    const inA = await item(bookA, { entityId: ada, recordKind: "character", words: 0 });
    const inB = await item(bookB, { entityId: ada, recordKind: "character", words: 0 });
    const textA = await item(bookA, { words: 12 });
    await link(bookA, textA, inA);
    await t.run((ctx) => refreshStats(ctx, bookA));
    await t.run((ctx) => refreshStats(ctx, bookB));
    expect((await get(bookA))?.chapterCount).toBe(2);

    await t.run((ctx) => dropRecordItems(ctx, { entityId: ada }));
    expect(await get(inA)).toBeNull();
    expect(await get(inB)).toBeNull();
    expect(await t.run((ctx) => ctx.db.query("projectLinks").collect())).toEqual([]);
    expect(await get(bookA)).toMatchObject({ chapterCount: 1, wordCount: 12 });
    expect(await get(bookB)).toMatchObject({ chapterCount: 0, wordCount: 0 });
  });

  test("with a book given, only that project's documents go — the other project keeps its own", async () => {
    const { t, bookA, bookB, item, entity, get } = await setup();
    const ada = await entity();
    const inA = await item(bookA, { entityId: ada, recordKind: "character" });
    const inB = await item(bookB, { entityId: ada, recordKind: "character" });
    await t.run((ctx) => dropRecordItems(ctx, { entityId: ada }, bookA));
    expect(await get(inA)).toBeNull();
    expect(await get(inB)).not.toBeNull();
  });

  test("events are dropped by event id and leave entity documents alone", async () => {
    const { t, bookA, item, entity, event, get } = await setup();
    const ada = await entity();
    const fight = await event();
    const entityDoc = await item(bookA, { entityId: ada, recordKind: "character" });
    const eventDoc = await item(bookA, { eventId: fight, recordKind: "event" });
    await t.run((ctx) => dropRecordItems(ctx, { eventId: fight }));
    expect(await get(eventDoc)).toBeNull();
    expect(await get(entityDoc)).not.toBeNull();
  });

  test("dropping a record nobody has a document for is a quiet no-op, and leaves stats alone", async () => {
    const { t, bookA, item, entity, get } = await setup();
    const ada = await entity();
    await item(bookA, { words: 5 });
    const before = await get(bookA);
    await t.run((ctx) => dropRecordItems(ctx, { entityId: ada }));
    expect(await get(bookA)).toEqual(before);
  });
});

describe("through the public api", () => {
  test("deleting a character or an event removes its project document, and the desk numbers follow", async () => {
    const { t, owner, bookA, get } = await setup();
    await owner.t.mutation(api.projects.create, { bookId: bookA, type: "doc", title: "Selin", record: "character" });
    await owner.t.mutation(api.projects.create, { bookId: bookA, type: "doc", title: "Savaş", record: "event" });
    const [selin, war] = await t.run(async (ctx) => {
      const all = await ctx.db.query("projectItems").collect();
      return [all.find((i) => i.recordKind === "character")!, all.find((i) => i.recordKind === "event")!];
    });
    expect((await get(bookA))?.chapterCount).toBe(2);

    await owner.t.mutation(api.entities.remove, { entityId: selin.entityId! });
    await owner.t.mutation(api.events.remove, { eventId: war.eventId! });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await get(selin._id)).toBeNull();
    expect(await get(war._id)).toBeNull();
    expect((await get(bookA))?.chapterCount).toBe(0);
  });

  test("taking an event out of the project (to another book) drops its document", async () => {
    const { t, owner, bookA, bookB } = await setup();
    await owner.t.mutation(api.projects.create, { bookId: bookA, type: "doc", title: "Savaş", record: "event" });
    const doc = (await t.run((ctx) => ctx.db.query("projectItems").collect()))[0];
    await owner.t.mutation(api.events.update, { eventId: doc.eventId!, bookId: bookB });
    expect(await t.run((ctx) => ctx.db.get(doc._id))).toBeNull();
    expect(await t.run((ctx) => ctx.db.get(doc.eventId!))).not.toBeNull();
  });
});
