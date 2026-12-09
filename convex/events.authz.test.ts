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

const doc = (text: string) =>
  JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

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
  const chapterId = await owner.t.mutation(api.chapters.create, { bookId, title: "Bir", content: doc("metin"), status: "published" });
  return { t, owner, coAuthor, beta, stranger, bookId, chapterId };
}

const titles = (events: { title: string }[]) => events.map((e) => e.title);
const orderOf = (t: Awaited<ReturnType<typeof cast>>["t"], id: Id<"events">) => t.run(async (ctx) => (await ctx.db.get(id))!.order);

describe("events belong to their creator", () => {
  test("nobody else can list, edit, move or delete them — co-authors and beta readers included", async () => {
    const { t, owner, coAuthor, beta, stranger, bookId } = await cast();
    const eventId = await owner.t.mutation(api.events.create, { title: "Savaş", year: 10, bookId });
    const before = await t.run((ctx) => ctx.db.get(eventId));

    for (const who of [coAuthor, beta, stranger]) {
      expect(await who.t.query(api.events.list, { bookId })).toEqual([]);
      expect(await who.t.query(api.events.list, {})).toEqual([]);
      await expect(who.t.mutation(api.events.update, { eventId, title: "Ele geçti" })).rejects.toThrow();
      await expect(who.t.mutation(api.events.move, { eventId, direction: "up" })).rejects.toThrow();
      await expect(who.t.mutation(api.events.remove, { eventId })).rejects.toThrow();
    }
    expect(await t.run((ctx) => ctx.db.get(eventId))).toEqual(before);
    expect(titles(await owner.t.query(api.events.list, { bookId }))).toEqual(["Savaş"]);
  });

  test("signed-out callers get an empty timeline and cannot write", async () => {
    const { t, owner, bookId } = await cast();
    const eventId = await owner.t.mutation(api.events.create, { title: "Savaş", bookId });
    expect(await t.query(api.events.list, {})).toEqual([]);
    expect(await t.query(api.events.list, { bookId })).toEqual([]);
    await expect(t.mutation(api.events.create, { title: "X" })).rejects.toThrow();
    await expect(t.mutation(api.events.update, { eventId, title: "X" })).rejects.toThrow();
    await expect(t.mutation(api.events.move, { eventId, direction: "down" })).rejects.toThrow();
    await expect(t.mutation(api.events.remove, { eventId })).rejects.toThrow();
  });

  test("an event can't be created in someone else's book, world or chapter, nor with their characters", async () => {
    const { t, owner, stranger, bookId, chapterId } = await cast();
    const theirBook = await stranger.t.mutation(api.books.create, { title: "Onun", visibility: "public" });
    const theirWorld = await stranger.t.mutation(api.worlds.create, { title: "Onun dünyası" });
    const theirChar = await stranger.t.mutation(api.entities.create, { kind: "character", name: "Onun karakteri" });

    await expect(owner.t.mutation(api.events.create, { title: "a", bookId: theirBook })).rejects.toThrow();
    await expect(owner.t.mutation(api.events.create, { title: "b", worldId: theirWorld })).rejects.toThrow();
    await expect(owner.t.mutation(api.events.create, { title: "c", entityIds: [theirChar] })).rejects.toThrow();
    // A stranger can't use the owner's chapter either, public book or not.
    await expect(stranger.t.mutation(api.events.create, { title: "d", bookId, chapterId })).rejects.toThrow();
    await expect(stranger.t.mutation(api.events.create, { title: "e", bookId: theirBook, chapterId })).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("events").collect())).toEqual([]);
  });

  test("a co-author has no timeline in the owner's book", async () => {
    const { owner, coAuthor, bookId } = await cast();
    await expect(coAuthor.t.mutation(api.events.create, { title: "Ben de", bookId })).rejects.toThrow();
    const own = await coAuthor.t.mutation(api.events.create, { title: "Kendi olayım" });
    expect(await coAuthor.t.query(api.events.list, { bookId })).toEqual([]);
    expect(titles(await coAuthor.t.query(api.events.list, {}))).toEqual(["Kendi olayım"]);
    expect(own).toBeDefined();
    expect(await owner.t.query(api.events.list, {})).toEqual([]);
  });

  test("while its book is in the trash only the owner still lists its events", async () => {
    const { t, owner, coAuthor, bookId } = await cast();
    await owner.t.mutation(api.events.create, { title: "Savaş", bookId });
    await t.run((ctx) => ctx.db.patch(bookId, { trashedAt: Date.now() }));
    expect(titles(await owner.t.query(api.events.list, { bookId }))).toEqual(["Savaş"]);
    expect(await coAuthor.t.query(api.events.list, { bookId })).toEqual([]);
  });
});

describe("validation", () => {
  test("title: required, trimmed, at most 160; description 4000, date label 80", async () => {
    const { t, owner } = await cast();
    await expect(owner.t.mutation(api.events.create, { title: "   " })).rejects.toThrow();
    await expect(owner.t.mutation(api.events.create, { title: "a".repeat(161) })).rejects.toThrow();
    await expect(owner.t.mutation(api.events.create, { title: "ok", description: "d".repeat(4001) })).rejects.toThrow();
    await expect(owner.t.mutation(api.events.create, { title: "ok", dateLabel: "l".repeat(81) })).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("events").collect())).toEqual([]);

    const id = await owner.t.mutation(api.events.create, {
      title: ` ${"a".repeat(160)} `,
      description: "d".repeat(4000),
      dateLabel: " Bahar ",
    });
    expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({ title: "a".repeat(160), dateLabel: "Bahar" });
  });

  test("years are whole numbers within ±1e9: rounded, cleared with null, others refused", async () => {
    const { t, owner } = await cast();
    for (const year of [1e9 + 1, -1e9 - 1, Infinity, NaN]) {
      await expect(owner.t.mutation(api.events.create, { title: "y", year })).rejects.toThrow();
    }
    const id = await owner.t.mutation(api.events.create, { title: "y", year: 2.6 });
    expect((await t.run((ctx) => ctx.db.get(id)))?.year).toBe(3);
    await owner.t.mutation(api.events.update, { eventId: id, year: -1e9 });
    expect((await t.run((ctx) => ctx.db.get(id)))?.year).toBe(-1e9);
    await owner.t.mutation(api.events.update, { eventId: id, year: null });
    expect((await t.run((ctx) => ctx.db.get(id)))?.year).toBeUndefined();
  });

  test("participants: unique, at most 30, and replaced wholesale on update", async () => {
    const { t, owner } = await cast();
    const a = await owner.t.mutation(api.entities.create, { kind: "character", name: "A" });
    const b = await owner.t.mutation(api.entities.create, { kind: "character", name: "B" });
    const id = await owner.t.mutation(api.events.create, { title: "e", entityIds: [a, a, b] });
    const names = async () => (await owner.t.query(api.events.list, {}))[0].entities.map((e) => e.name).sort();
    expect(await names()).toEqual(["A", "B"]);
    await owner.t.mutation(api.events.update, { eventId: id, entityIds: [b] });
    expect(await names()).toEqual(["B"]);
    await owner.t.mutation(api.events.update, { eventId: id, title: "yeniden" });
    expect(await names()).toEqual(["B"]); // omitted keeps them
    await owner.t.mutation(api.events.update, { eventId: id, entityIds: [] });
    expect(await names()).toEqual([]);

    const many: Id<"entities">[] = [];
    await t.run(async (ctx) => {
      for (let i = 0; i < 31; i++) {
        many.push(await ctx.db.insert("entities", { kind: "character", name: `n${i}`, fields: {}, custom: [], images: [], creatorId: (await ctx.db.get(id))!.creatorId, createdAt: 1, updatedAt: 1 }));
      }
    });
    await expect(owner.t.mutation(api.events.update, { eventId: id, entityIds: many })).rejects.toThrow();
    await expect(owner.t.mutation(api.events.update, { eventId: id, entityIds: many.slice(0, 30) })).resolves.toBeNull();
  });
});

describe("where an event sits", () => {
  test("a chapter needs its own book; a chapter of another of my books is refused", async () => {
    const { owner, bookId, chapterId } = await cast();
    const other = await owner.t.mutation(api.books.create, { title: "Diğer", visibility: "private" });
    await expect(owner.t.mutation(api.events.create, { title: "a", chapterId })).rejects.toThrow();
    await expect(owner.t.mutation(api.events.create, { title: "b", bookId: other, chapterId })).rejects.toThrow();
    const ok = await owner.t.mutation(api.events.create, { title: "c", bookId, chapterId });
    const [event] = await owner.t.query(api.events.list, { bookId });
    expect(event).toMatchObject({ _id: ok, chapterId, bookId });
  });

  test("moving an event to another book forgets its chapter; a failed update changes nothing", async () => {
    const { t, owner, stranger, bookId, chapterId } = await cast();
    const other = await owner.t.mutation(api.books.create, { title: "Diğer", visibility: "private" });
    const theirBook = await stranger.t.mutation(api.books.create, { title: "Onun", visibility: "public" });
    const id = await owner.t.mutation(api.events.create, { title: "e", year: 4, bookId, chapterId });

    await expect(owner.t.mutation(api.events.update, { eventId: id, title: "yeni", bookId: theirBook })).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({ title: "e", bookId, chapterId });

    await owner.t.mutation(api.events.update, { eventId: id, bookId: other });
    const moved = await t.run((ctx) => ctx.db.get(id));
    expect(moved?.bookId).toBe(other);
    expect(moved?.chapterId).toBeUndefined();

    await owner.t.mutation(api.events.update, { eventId: id, bookId: null });
    expect((await t.run((ctx) => ctx.db.get(id)))?.bookId).toBeUndefined();
  });

  test("a book can only join a world after it is linked there; unlinking it later refuses new uses", async () => {
    const { owner, bookId } = await cast();
    const worldId = await owner.t.mutation(api.worlds.create, { title: "Dünya" });
    await expect(owner.t.mutation(api.events.create, { title: "a", worldId, bookId })).rejects.toThrow();
    await owner.t.mutation(api.worlds.attachBook, { worldId, bookId });
    const id = await owner.t.mutation(api.events.create, { title: "b", worldId, bookId });
    await owner.t.mutation(api.worlds.detachBook, { worldId, bookId });
    await expect(owner.t.mutation(api.events.update, { eventId: id, title: "c" })).rejects.toThrow();
  });
});

describe("list", () => {
  test("dated events by year then order; undated ones after, in their own order", async () => {
    const { t, owner } = await cast();
    const mk = (title: string, year?: number) => owner.t.mutation(api.events.create, { title, ...(year === undefined ? {} : { year }) });
    const late = await mk("geç", 50);
    const early = await mk("erken", -20);
    const none1 = await mk("tarihsiz 1");
    const none2 = await mk("tarihsiz 2");
    const tieB = await mk("aynı yıl B", 10);
    const tieA = await mk("aynı yıl A", 10);
    await t.run(async (ctx) => {
      await ctx.db.patch(none1, { order: 2 });
      await ctx.db.patch(none2, { order: 1 });
      await ctx.db.patch(tieB, { order: 2 });
      await ctx.db.patch(tieA, { order: 1 });
      await ctx.db.patch(late, { order: 1 });
      await ctx.db.patch(early, { order: 1 });
    });
    expect(titles(await owner.t.query(api.events.list, {}))).toEqual(["erken", "aynı yıl A", "aynı yıl B", "geç", "tarihsiz 2", "tarihsiz 1"]);
  });

  test("filters by book, world, both, or character — each only inside what the caller owns", async () => {
    const { owner, stranger, bookId } = await cast();
    const other = await owner.t.mutation(api.books.create, { title: "Diğer", visibility: "private" });
    const world = await owner.t.mutation(api.worlds.create, { title: "W" });
    await owner.t.mutation(api.worlds.attachBook, { worldId: world, bookId });
    await owner.t.mutation(api.worlds.attachBook, { worldId: world, bookId: other });
    const hero = await owner.t.mutation(api.entities.create, { kind: "character", name: "H" });
    await owner.t.mutation(api.events.create, { title: "kitap", bookId, year: 1 });
    await owner.t.mutation(api.events.create, { title: "dünya+kitap", bookId, worldId: world, year: 2, entityIds: [hero] });
    await owner.t.mutation(api.events.create, { title: "dünya", worldId: world, year: 3, entityIds: [hero] });
    await owner.t.mutation(api.events.create, { title: "diğer kitap", bookId: other, worldId: world, year: 4 });

    expect(titles(await owner.t.query(api.events.list, { bookId }))).toEqual(["kitap", "dünya+kitap"]);
    expect(titles(await owner.t.query(api.events.list, { worldId: world }))).toEqual(["dünya+kitap", "dünya", "diğer kitap"]);
    expect(titles(await owner.t.query(api.events.list, { worldId: world, bookId }))).toEqual(["dünya+kitap"]);
    expect(titles(await owner.t.query(api.events.list, { entityId: hero }))).toEqual(["dünya+kitap", "dünya"]);
    expect(titles(await owner.t.query(api.events.list, { entityId: hero, bookId }))).toEqual(["dünya+kitap"]);
    expect(titles(await owner.t.query(api.events.list, { entityId: hero, worldId: world }))).toEqual(["dünya+kitap", "dünya"]);

    // The same ids asked by someone else give nothing.
    expect(await stranger.t.query(api.events.list, { worldId: world })).toEqual([]);
    expect(await stranger.t.query(api.events.list, { entityId: hero })).toEqual([]);
    expect(await stranger.t.query(api.events.list, { worldId: world, bookId })).toEqual([]);
  });
});

describe("move", () => {
  async function year(owner: Awaited<ReturnType<typeof cast>>["owner"], t: Awaited<ReturnType<typeof cast>>["t"], names: string[], y?: number) {
    const ids: Id<"events">[] = [];
    for (const [i, title] of names.entries()) {
      const id = await owner.t.mutation(api.events.create, { title, ...(y === undefined ? {} : { year: y }) });
      await t.run((ctx) => ctx.db.patch(id, { order: (i + 1) * 10 }));
      ids.push(id);
    }
    return ids;
  }

  test("swaps with the neighbour in the same year, up and down", async () => {
    const { t, owner } = await cast();
    const [a, b, c] = await year(owner, t, ["A", "B", "C"], 5);
    await owner.t.mutation(api.events.move, { eventId: c, direction: "up" });
    expect(titles(await owner.t.query(api.events.list, {}))).toEqual(["A", "C", "B"]);
    await owner.t.mutation(api.events.move, { eventId: a, direction: "down" });
    expect(titles(await owner.t.query(api.events.list, {}))).toEqual(["C", "A", "B"]);
    expect(new Set([await orderOf(t, a), await orderOf(t, b), await orderOf(t, c)]).size).toBe(3);
  });

  test("the first can't go up and the last can't go down; nothing changes", async () => {
    const { t, owner } = await cast();
    const [a, , c] = await year(owner, t, ["A", "B", "C"], 5);
    const before = await t.run((ctx) => ctx.db.query("events").collect());
    await owner.t.mutation(api.events.move, { eventId: a, direction: "up" });
    await owner.t.mutation(api.events.move, { eventId: c, direction: "down" });
    expect(await t.run((ctx) => ctx.db.query("events").collect())).toEqual(before);
  });

  test("only events of the same year trade places; other years and other writers' events are untouched", async () => {
    const { t, owner, stranger } = await cast();
    const [a, b] = await year(owner, t, ["A", "B"], 5);
    const [other] = await year(owner, t, ["başka yıl"], 6);
    const [theirs] = await year(stranger, t, ["onunki"], 5);
    const before = [await orderOf(t, other), await orderOf(t, theirs)];
    await owner.t.mutation(api.events.move, { eventId: a, direction: "down" });
    expect([await orderOf(t, other), await orderOf(t, theirs)]).toEqual(before);
    expect(await orderOf(t, a)).toBeGreaterThan(await orderOf(t, b));
    // A lone event in its year has nobody to swap with.
    await owner.t.mutation(api.events.move, { eventId: other, direction: "up" });
    expect(await orderOf(t, other)).toBe(before[0]);
  });

  test("undated events are one group of their own", async () => {
    const { t, owner } = await cast();
    await year(owner, t, ["dated"], 1);
    const [x, y] = await year(owner, t, ["X", "Y"]);
    await owner.t.mutation(api.events.move, { eventId: y, direction: "up" });
    expect(titles(await owner.t.query(api.events.list, {}))).toEqual(["dated", "Y", "X"]);
    expect(x).toBeDefined();
  });

  test("events made in the same instant still end up where the writer put them", async () => {
    const { t, owner } = await cast();
    // Frozen time: all three get the very same order value.
    const ids = [];
    for (const title of ["A", "B", "C"]) ids.push(await owner.t.mutation(api.events.create, { title, year: 7 }));
    expect(new Set(await Promise.all(ids.map((id) => orderOf(t, id)))).size).toBe(1);
    expect(titles(await owner.t.query(api.events.list, {}))).toEqual(["A", "B", "C"]);

    await owner.t.mutation(api.events.move, { eventId: ids[2], direction: "up" });
    expect(titles(await owner.t.query(api.events.list, {}))).toEqual(["A", "C", "B"]);
    await owner.t.mutation(api.events.move, { eventId: ids[2], direction: "up" });
    expect(titles(await owner.t.query(api.events.list, {}))).toEqual(["C", "A", "B"]);
    await owner.t.mutation(api.events.move, { eventId: ids[1], direction: "up" });
    expect(titles(await owner.t.query(api.events.list, {}))).toEqual(["C", "B", "A"]);
  });
});

describe("cascades", () => {
  test("deleting an event removes its participant links and its project document, not the characters", async () => {
    const { t, owner } = await cast();
    const project = await owner.t.mutation(api.books.create, { title: "Proje", kind: "project", visibility: "private" });
    const hero = await owner.t.mutation(api.entities.create, { kind: "character", name: "H" });
    const eventId = await owner.t.mutation(api.events.create, { title: "olay", bookId: project, entityIds: [hero] });
    await owner.t.mutation(api.projects.create, { bookId: project, type: "doc", title: "olay", record: "event" });
    const item = (await t.run((ctx) => ctx.db.query("projectItems").collect())).find((i) => i.recordKind === "event")!;
    // Point the document at the event made above instead of the one it created.
    await t.run(async (ctx) => {
      await ctx.db.patch(item._id, { eventId });
    });
    await owner.t.mutation(api.events.remove, { eventId });
    expect(await t.run((ctx) => ctx.db.get(eventId))).toBeNull();
    expect(await t.run((ctx) => ctx.db.query("eventEntities").collect())).toEqual([]);
    expect(await t.run((ctx) => ctx.db.get(item._id))).toBeNull();
    expect(await t.run((ctx) => ctx.db.get(hero))).not.toBeNull();
  });

  test("deleting a character takes it out of every event, but the events stay", async () => {
    const { t, owner } = await cast();
    const hero = await owner.t.mutation(api.entities.create, { kind: "character", name: "H" });
    const friend = await owner.t.mutation(api.entities.create, { kind: "character", name: "F" });
    const eventId = await owner.t.mutation(api.events.create, { title: "olay", entityIds: [hero, friend] });
    await owner.t.mutation(api.entities.remove, { entityId: hero });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const [event] = await owner.t.query(api.events.list, {});
    expect(event._id).toBe(eventId);
    expect(event.entities.map((e) => e.name)).toEqual(["F"]);
    expect(await t.run((ctx) => ctx.db.query("eventEntities").collect())).toHaveLength(1);
  });

  test("a deleted book's events are not listed under it any more", async () => {
    const { t, owner, bookId } = await cast();
    await owner.t.mutation(api.events.create, { title: "olay", bookId });
    await t.run((ctx) => ctx.db.delete(bookId));
    expect(await owner.t.query(api.events.list, { bookId })).toEqual([]);
  });
});
