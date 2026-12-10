/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import type { TestConvex } from "convex-test";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

type T = TestConvex<typeof schema>;
type Auth = Parameters<typeof signInAsNewUser>[1];

// Every table of the schema, so a table added later is swept for leftovers
// without anyone remembering to list it here.
const TABLES = Object.keys(schema.tables);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

// Rows (per table) whose JSON holds one of the ids as a whole string value.
async function mentions(t: T, ids: string[], skip: string[] = ["users"]) {
  const needles = ids.map((id) => JSON.stringify(id));
  return await t.run(async (ctx) => {
    const found: Record<string, number> = {};
    for (const table of TABLES) {
      if (skip.includes(table)) continue;
      const rows = await ctx.db.query(table as "books").collect();
      const n = rows.filter((row) => {
        const json = JSON.stringify(row);
        return needles.some((needle) => json.includes(needle));
      }).length;
      if (n > 0) found[table] = n;
    }
    return found;
  });
}

async function snapshot(t: T) {
  return await t.run(async (ctx) => {
    const all: Record<string, unknown[]> = {};
    for (const table of TABLES) all[table] = await ctx.db.query(table as "books").collect();
    return JSON.stringify(all);
  });
}

const pendingJobs = (t: T) =>
  t.run(async (ctx) =>
    (await ctx.db.system.query("_scheduled_functions").collect())
      .filter((job) => job.state.kind === "pending")
      .map((job) => job.name),
  );

const alive = (t: T, id: Id<"_storage">) => t.run(async (ctx) => (await ctx.storage.getUrl(id)) !== null);

async function users(t: T, authApi: Auth, count: number) {
  const out = [];
  for (let i = 0; i < count; i++) out.push(await signInAsNewUser(t, authApi));
  return out;
}

function bookRow(ownerId: Id<"users">, extra: { coverStorageId?: Id<"_storage">; likeCount?: number; rootChapterId?: Id<"chapters"> } = {}) {
  return { title: "K", ownerId, visibility: "public" as const, likeCount: 0, shareCount: 0, createdAt: Date.now(), ...extra };
}

function chapterRow(
  bookId: Id<"books">,
  authorId: Id<"users">,
  extra: { parentChapterId?: Id<"chapters">; isCanonical?: boolean; likeCount?: number } = {},
) {
  return {
    bookId,
    authorId,
    title: "B",
    content: "{}",
    order: 0,
    isCanonical: true,
    status: "published" as const,
    likeCount: 0,
    shareCount: 0,
    createdAt: Date.now(),
    ...extra,
  };
}

async function storedBy(t: T, ownerId: Id<"users">) {
  return await t.run(async (ctx) => {
    const storageId = await ctx.storage.store(new Blob(["x"], { type: "image/png" }));
    await ctx.db.insert("uploads", { storageId, userId: ownerId, createdAt: Date.now(), claimed: true, contentType: "image/png", size: 1 });
    return storageId;
  });
}

async function makeEntity(t: T, creatorId: Id<"users">, images: { storageId: Id<"_storage"> }[] = []) {
  return await t.run((ctx) =>
    ctx.db.insert("entities", { kind: "character", name: "E", fields: {}, custom: [], images, creatorId, createdAt: Date.now(), updatedAt: Date.now() }),
  );
}

// Everything that hangs off one writing and one of its chapters.
async function seedBookFootprint(t: T, o: { ownerId: Id<"users">; readerId: Id<"users">; entityId: Id<"entities"> }) {
  const blob = await storedBy(t, o.ownerId);
  return await t.run(async (ctx) => {
    const { ownerId, readerId, entityId } = o;
    const bookId = await ctx.db.insert("books", bookRow(ownerId));
    const c1 = await ctx.db.insert("chapters", chapterRow(bookId, ownerId));
    const c2 = await ctx.db.insert("chapters", chapterRow(bookId, readerId, { parentChapterId: c1, isCanonical: false }));
    const stamp = Date.now();
    await ctx.db.insert("chapterVersions", { chapterId: c1, authorId: ownerId, title: "v", content: "{}", words: 1, reason: "edit", createdAt: stamp });
    await ctx.db.insert("chapterReads", { userId: readerId, bookId, chapterId: c1, createdAt: stamp });
    await ctx.db.insert("bookEntities", { bookId, entityId });
    await ctx.db.insert("boardItems", { ownerId, bookId, side: "left", order: 1, kind: "image", storageId: blob, createdAt: stamp });
    await ctx.db.insert("planCards", { bookId, title: "p", color: "plain", status: "idea", order: 1, chapterId: c1, createdBy: ownerId, createdAt: stamp });
    await ctx.db.insert("bookMembers", { bookId, userId: readerId, addedAt: stamp });
    await ctx.db.insert("proposals", { bookId, chapterId: c1, proposerId: readerId, title: "t", content: "{}", baseContent: "{}", status: "open", createdAt: stamp });
    await ctx.db.insert("betaReaders", { bookId, userId: readerId, addedAt: stamp });
    await ctx.db.insert("notes", { bookId, chapterId: c1, userId: readerId, quote: "q", before: "", body: "b", resolved: false, createdAt: stamp });
    const doc1 = await ctx.db.insert("projectItems", { bookId, type: "doc", title: "d1", content: "{}", order: 1, words: 0, createdAt: stamp, updatedAt: stamp });
    const doc2 = await ctx.db.insert("projectItems", { bookId, type: "doc", title: "d2", content: "{}", order: 2, words: 0, createdAt: stamp, updatedAt: stamp });
    await ctx.db.insert("projectLinks", { bookId, fromId: doc1, toId: doc2 });
    await ctx.db.insert("workLogEntries", { bookId, ownerId, day: "2026-01-01", kind: "work", title: "w", body: "", createdAt: stamp, updatedAt: stamp });
    await ctx.db.insert("bookTags", { bookId, tag: "fantezi" });
    await ctx.db.insert("notifications", { userId: ownerId, kind: "comment", actorId: readerId, bookId, chapterId: c1, read: false, createdAt: stamp });
    // Shared with a reading group: the share and its bell entry go with the writing, the group (the reader's) stays.
    const groupId = await ctx.db.insert("readingGroups", { ownerId: readerId, name: "G", createdAt: stamp });
    await ctx.db.insert("groupMembers", { groupId, userId: readerId, addedAt: stamp, status: "accepted" });
    await ctx.db.insert("groupMembers", { groupId, userId: ownerId, addedAt: stamp, status: "accepted" });
    await ctx.db.insert("groupBooks", { groupId, bookId, sharedBy: ownerId, sharedAt: stamp });
    await ctx.db.insert("notifications", { userId: readerId, kind: "groupBook", actorId: ownerId, bookId, groupId, read: false, createdAt: stamp });
    const worldId = await ctx.db.insert("worlds", { ownerId, title: "W", autoForBookId: bookId, createdAt: stamp, updatedAt: stamp });
    await ctx.db.insert("bookWorlds", { worldId, bookId, createdAt: stamp });
    const eventId = await ctx.db.insert("events", { creatorId: ownerId, bookId, chapterId: c1, title: "e", order: 0, createdAt: stamp });
    await ctx.db.insert("eventEntities", { eventId, entityId });
    for (const [targetType, targetId] of [["book", bookId], ["chapter", c1], ["chapter", c2]] as const) {
      await ctx.db.insert("likes", { userId: readerId, targetType, targetId, createdAt: stamp });
      await ctx.db.insert("comments", { userId: readerId, targetType, targetId, content: "c", createdAt: stamp });
      await ctx.db.insert("shares", { userId: readerId, targetType, targetId, createdAt: stamp });
      await ctx.db.insert("reports", { reporterId: readerId, targetType, targetId, reason: "r", status: "open", createdAt: stamp, bookId });
    }
    await ctx.db.insert("favorites", { userId: readerId, targetType: "book", targetId: bookId, createdAt: stamp });
    await ctx.db.insert("quotes", { bookId, chapterId: c1, userId: readerId, quote: "q", before: "", createdAt: stamp });
    await ctx.db.insert("postits", { bookId, chapterId: c1, userId: readerId, quote: "q", before: "", color: "rose", name: "n", createdAt: stamp });
    await ctx.db.insert("bookmarks", { bookId, chapterId: c1, userId: readerId, quote: "q", before: "", createdAt: stamp });
    return { bookId, c1, c2, blob, ids: [bookId, c1, c2, doc1, doc2, worldId, eventId] as string[] };
  });
}

describe("cleanup.purgeBook + purgeTarget: a writing deleted for good", () => {
  test("not one table still mentions the writing or its chapters; a second writing's rows and files are untouched", async () => {
    const { t, authApi } = setupTest(modules);
    const [owner, reader] = await users(t, authApi, 2);
    const entityId = await makeEntity(t, owner.userId);
    const gone = await seedBookFootprint(t, { ownerId: owner.userId, readerId: reader.userId, entityId });
    const kept = await seedBookFootprint(t, { ownerId: owner.userId, readerId: reader.userId, entityId });

    const goneBefore = await mentions(t, gone.ids);
    const keptBefore = await mentions(t, kept.ids);
    // The seed really touches every kind of row that points at a writing.
    expect(Object.keys(goneBefore).sort()).toEqual(Object.keys(keptBefore).sort());
    for (const table of ["chapters", "chapterVersions", "chapterReads", "bookEntities", "boardItems", "planCards", "bookMembers", "proposals", "betaReaders", "notes", "projectItems", "projectLinks", "workLogEntries", "bookTags", "notifications", "worlds", "bookWorlds", "events", "likes", "comments", "shares", "reports", "favorites", "quotes", "postits", "bookmarks", "groupBooks", "books"]) {
      expect(goneBefore[table], table).toBeGreaterThan(0);
    }

    await owner.t.mutation(api.books.remove, { bookId: gone.bookId });
    await owner.t.mutation(api.books.deleteForever, { bookId: gone.bookId });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(await mentions(t, gone.ids)).toEqual({});
    expect(await mentions(t, kept.ids)).toEqual(keptBefore);
    // Files: the board picture of the deleted writing goes, the other's stays.
    expect(await alive(t, gone.blob)).toBe(false);
    expect(await alive(t, kept.blob)).toBe(true);
    // The writer's own character outlives the writing it appeared in.
    expect(await t.run((ctx) => ctx.db.get(entityId))).not.toBeNull();
    // Only the share left its group: the groups, their seats, and the other writing's share and bell entry remain.
    await t.run(async (ctx) => {
      expect((await ctx.db.query("readingGroups").collect()).length).toBe(2);
      expect((await ctx.db.query("groupMembers").collect()).length).toBe(4);
      expect((await ctx.db.query("groupBooks").collect()).map((row) => row.bookId)).toEqual([kept.bookId]);
      expect((await ctx.db.query("notifications").collect()).filter((row) => row.kind === "groupBook").map((row) => row.bookId)).toEqual([kept.bookId]);
    });
  });

  test("the cover file goes with the writing, unless it belongs to someone else", async () => {
    const { t, authApi } = setupTest(modules);
    const [owner, other] = await users(t, authApi, 2);
    const own = await storedBy(t, owner.userId);
    const foreign = await storedBy(t, other.userId);
    const [a, b] = await t.run(async (ctx) => [
      await ctx.db.insert("books", bookRow(owner.userId, { coverStorageId: own })),
      await ctx.db.insert("books", bookRow(owner.userId, { coverStorageId: foreign })),
    ]);
    for (const bookId of [a, b]) {
      await owner.t.mutation(api.books.remove, { bookId });
      await owner.t.mutation(api.books.deleteForever, { bookId });
    }
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await alive(t, own)).toBe(false);
    expect(await alive(t, foreign)).toBe(true);
  });

  test("purgeTarget works in batches of 200 and reschedules itself until nothing is left", async () => {
    const { t, authApi } = setupTest(modules);
    const [owner, reader] = await users(t, authApi, 2);
    const [bookId, otherBook] = await t.run(async (ctx) => [
      await ctx.db.insert("books", bookRow(owner.userId)),
      await ctx.db.insert("books", bookRow(owner.userId)),
    ]);
    await t.run(async (ctx) => {
      for (let i = 0; i < 201; i++) {
        await ctx.db.insert("likes", { userId: reader.userId, targetType: "book", targetId: bookId, createdAt: i });
        await ctx.db.insert("favorites", { userId: reader.userId, targetType: "book", targetId: bookId, createdAt: i });
      }
      for (let i = 0; i < 5; i++) await ctx.db.insert("comments", { userId: reader.userId, targetType: "book", targetId: bookId, content: "c", createdAt: i });
      for (let i = 0; i < 3; i++) await ctx.db.insert("likes", { userId: reader.userId, targetType: "book", targetId: otherBook, createdAt: i });
    });

    await t.mutation(internal.cleanup.purgeTarget, { targetType: "book", targetId: bookId });
    const counts = () =>
      t.run(async (ctx) => ({
        likes: (await ctx.db.query("likes").withIndex("by_target", (q) => q.eq("targetType", "book").eq("targetId", bookId)).collect()).length,
        favorites: (await ctx.db.query("favorites").withIndex("by_target", (q) => q.eq("targetType", "book").eq("targetId", bookId)).collect()).length,
        comments: (await ctx.db.query("comments").withIndex("by_target", (q) => q.eq("targetType", "book").eq("targetId", bookId)).collect()).length,
      }));
    // One batch (200) per kind went; the rest waits for the rescheduled run.
    expect(await counts()).toEqual({ likes: 1, favorites: 1, comments: 0 });
    expect((await pendingJobs(t)).some((name) => name.includes("purgeTarget"))).toBe(true);

    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await counts()).toEqual({ likes: 0, favorites: 0, comments: 0 });
    expect(await pendingJobs(t)).toEqual([]);
    expect(await mentions(t, [otherBook])).toMatchObject({ likes: 3 });
  });

  test("purgeBook batches: tags past 200 and events past 50 survive a first pass and go on the next", async () => {
    const { t, authApi } = setupTest(modules);
    const [owner] = await users(t, authApi, 1);
    const entityId = await makeEntity(t, owner.userId);
    const bookId = await t.run(async (ctx) => {
      const id = await ctx.db.insert("books", bookRow(owner.userId));
      await ctx.db.insert("chapters", chapterRow(id, owner.userId));
      await ctx.db.insert("chapters", chapterRow(id, owner.userId));
      for (let i = 0; i < 201; i++) await ctx.db.insert("bookTags", { bookId: id, tag: `t${i}` });
      for (let i = 0; i < 51; i++) {
        const eventId = await ctx.db.insert("events", { creatorId: owner.userId, bookId: id, title: `e${i}`, order: i, createdAt: i });
        await ctx.db.insert("eventEntities", { eventId, entityId });
      }
      return id;
    });
    await t.mutation(internal.cleanup.purgeBook, { bookId });
    const left = await t.run(async (ctx) => ({
      chapters: (await ctx.db.query("chapters").collect()).length,
      tags: (await ctx.db.query("bookTags").collect()).length,
      events: (await ctx.db.query("events").collect()).length,
      eventEntities: (await ctx.db.query("eventEntities").collect()).length,
    }));
    expect(left).toEqual({ chapters: 0, tags: 1, events: 1, eventEntities: 1 });
    expect((await pendingJobs(t)).filter((name) => name.includes("purgeBook")).length).toBe(1);

    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await mentions(t, [bookId], ["users", "books"])).toEqual({});
    expect(await t.run(async (ctx) => (await ctx.db.query("eventEntities").collect()).length)).toBe(0);
    expect(await pendingJobs(t)).toEqual([]);
  });

  test("a world shared with another writing only lets go of the link; a lone auto-world goes", async () => {
    const { t, authApi } = setupTest(modules);
    const [owner] = await users(t, authApi, 1);
    const { a, b, shared, lone } = await t.run(async (ctx) => {
      const a = await ctx.db.insert("books", bookRow(owner.userId));
      const b = await ctx.db.insert("books", bookRow(owner.userId));
      const stamp = Date.now();
      const shared = await ctx.db.insert("worlds", { ownerId: owner.userId, title: "S", autoForBookId: a, createdAt: stamp, updatedAt: stamp });
      const lone = await ctx.db.insert("worlds", { ownerId: owner.userId, title: "L", autoForBookId: a, createdAt: stamp, updatedAt: stamp });
      for (const world of [shared, lone]) await ctx.db.insert("bookWorlds", { worldId: world, bookId: a, createdAt: stamp });
      await ctx.db.insert("bookWorlds", { worldId: shared, bookId: b, createdAt: stamp });
      return { a, b, shared, lone };
    });
    await t.mutation(internal.cleanup.purgeBook, { bookId: a });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    await t.run(async (ctx) => {
      expect(await ctx.db.get(lone)).toBeNull();
      const world = await ctx.db.get(shared);
      expect(world?.autoForBookId).toBeUndefined();
      const links = await ctx.db.query("bookWorlds").collect();
      expect(links.map((link) => [link.worldId, link.bookId])).toEqual([[shared, b]]);
    });
  });
});

describe("cleanup.purgeTarget for one chapter or entity", () => {
  test("a chapter's notes, reads, versions, proposals, marks and social rows go; events and corkboard cards keep everything but the link", async () => {
    const { t, authApi } = setupTest(modules);
    const [owner, reader] = await users(t, authApi, 2);
    const entityId = await makeEntity(t, owner.userId);
    const seeded = await seedBookFootprint(t, { ownerId: owner.userId, readerId: reader.userId, entityId });

    await t.mutation(internal.cleanup.purgeTarget, { targetType: "chapter", targetId: seeded.c1 });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    // Only the chapter row itself (purgeTarget does not delete the document)
    // and the second chapter's likes etc. remain; nothing else names c1.
    // (A notification keeps naming the chapter it was about; it carries the writing too.)
    expect(await mentions(t, [seeded.c1])).toEqual({ chapters: 2, notifications: 1 });
    await t.run(async (ctx) => {
      const events = await ctx.db.query("events").collect();
      expect(events.map((e) => [e.title, e.chapterId])).toEqual([["e", undefined]]);
      const cards = await ctx.db.query("planCards").collect();
      expect(cards.map((c) => [c.title, c.chapterId])).toEqual([["p", undefined]]);
      // The sibling chapter's rows are not collateral.
      for (const table of ["likes", "comments", "shares", "reports"] as const) {
        const rows = await ctx.db.query(table).collect();
        expect(rows.filter((row) => JSON.stringify(row).includes(JSON.stringify(seeded.c2))).length, table).toBe(1);
        expect(rows.filter((row) => JSON.stringify(row).includes(JSON.stringify(seeded.bookId))).length, table).toBeGreaterThan(0);
      }
    });
  });

  test("a chapter target id that is not a chapter id sweeps only the social rows and does not throw", async () => {
    const { t, authApi } = setupTest(modules);
    const [owner] = await users(t, authApi, 1);
    await t.run((ctx) => ctx.db.insert("likes", { userId: owner.userId, targetType: "chapter", targetId: "not-an-id", createdAt: 1 }));
    await t.mutation(internal.cleanup.purgeTarget, { targetType: "chapter", targetId: "not-an-id" });
    expect(await t.run(async (ctx) => (await ctx.db.query("likes").collect()).length)).toBe(0);
  });

  test("an entity leaves books, links both ways, pinned board items, events and worlds; unrelated links stay", async () => {
    const { t, authApi } = setupTest(modules);
    const [owner] = await users(t, authApi, 1);
    const [doomed, friend, other] = [await makeEntity(t, owner.userId), await makeEntity(t, owner.userId), await makeEntity(t, owner.userId)];
    await t.run(async (ctx) => {
      const stamp = Date.now();
      const bookId = await ctx.db.insert("books", bookRow(owner.userId));
      await ctx.db.insert("bookEntities", { bookId, entityId: doomed });
      await ctx.db.insert("bookEntities", { bookId, entityId: friend });
      await ctx.db.insert("entityLinks", { creatorId: owner.userId, fromId: doomed, role: "friend", toId: friend });
      await ctx.db.insert("entityLinks", { creatorId: owner.userId, fromId: friend, role: "friend", toId: doomed });
      await ctx.db.insert("entityLinks", { creatorId: owner.userId, fromId: friend, role: "friend", toId: other });
      await ctx.db.insert("boardItems", { ownerId: owner.userId, bookId, side: "left", order: 1, kind: "entity", entityId: doomed, createdAt: stamp });
      await ctx.db.insert("boardItems", { ownerId: owner.userId, bookId, side: "left", order: 2, kind: "entity", entityId: friend, createdAt: stamp });
      const eventId = await ctx.db.insert("events", { creatorId: owner.userId, title: "e", order: 0, createdAt: stamp });
      await ctx.db.insert("eventEntities", { eventId, entityId: doomed });
      await ctx.db.insert("eventEntities", { eventId, entityId: friend });
      const worldId = await ctx.db.insert("worlds", { ownerId: owner.userId, title: "W", createdAt: stamp, updatedAt: stamp });
      await ctx.db.insert("worldEntities", { worldId, entityId: doomed, createdAt: stamp });
      await ctx.db.insert("worldEntities", { worldId, entityId: friend, createdAt: stamp });
      await ctx.db.insert("favorites", { userId: owner.userId, targetType: "entity", targetId: doomed, createdAt: stamp });
    });

    await t.mutation(internal.cleanup.purgeTarget, { targetType: "entity", targetId: doomed });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(await mentions(t, [doomed], ["users", "entities"])).toEqual({});
    await t.run(async (ctx) => {
      expect((await ctx.db.query("entityLinks").collect()).map((l) => [l.fromId, l.toId])).toEqual([[friend, other]]);
      expect((await ctx.db.query("bookEntities").collect()).map((l) => l.entityId)).toEqual([friend]);
      expect((await ctx.db.query("boardItems").collect()).map((l) => l.entityId)).toEqual([friend]);
      expect((await ctx.db.query("eventEntities").collect()).map((l) => l.entityId)).toEqual([friend]);
      expect((await ctx.db.query("worldEntities").collect()).map((l) => l.entityId)).toEqual([friend]);
      expect((await ctx.db.query("events").collect()).length).toBe(1);
    });
  });
});

describe("books.emptyFromTrash", () => {
  const DAY = 86_400_000;

  test("a writing still in the trash is destroyed with its files and rows; a restored one is not", async () => {
    const { t, authApi } = setupTest(modules);
    const [owner, reader] = await users(t, authApi, 2);
    const entityId = await makeEntity(t, owner.userId);
    const lost = await seedBookFootprint(t, { ownerId: owner.userId, readerId: reader.userId, entityId });
    const saved = await seedBookFootprint(t, { ownerId: owner.userId, readerId: reader.userId, entityId });
    const savedBefore = await mentions(t, saved.ids);

    await owner.t.mutation(api.books.remove, { bookId: lost.bookId });
    await owner.t.mutation(api.books.remove, { bookId: saved.bookId });
    const lostAt = (await t.run((ctx) => ctx.db.get(lost.bookId)))!.trashedAt!;
    const savedAt = (await t.run((ctx) => ctx.db.get(saved.bookId)))!.trashedAt!;
    await owner.t.mutation(api.books.restore, { bookId: saved.bookId });

    vi.setSystemTime(Date.now() + 30 * DAY);
    await t.mutation(internal.books.emptyFromTrash, { bookId: lost.bookId, trashedAt: lostAt });
    await t.mutation(internal.books.emptyFromTrash, { bookId: saved.bookId, trashedAt: savedAt });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(await t.run((ctx) => ctx.db.get(lost.bookId))).toBeNull();
    expect(await mentions(t, lost.ids)).toEqual({});
    expect(await alive(t, lost.blob)).toBe(false);
    expect(await mentions(t, saved.ids)).toEqual(savedBefore);
    expect((await t.run((ctx) => ctx.db.get(saved.bookId)))?.trashedAt).toBeUndefined();
  });

  test("a stale timer does nothing: restoring and trashing again starts a new 30 days", async () => {
    const { t, authApi } = setupTest(modules);
    const [owner] = await users(t, authApi, 1);
    const bookId = await t.run((ctx) => ctx.db.insert("books", bookRow(owner.userId)));

    await owner.t.mutation(api.books.remove, { bookId });
    const first = (await t.run((ctx) => ctx.db.get(bookId)))!.trashedAt!;
    vi.setSystemTime(Date.now() + 20 * DAY);
    await owner.t.mutation(api.books.restore, { bookId });
    vi.setSystemTime(Date.now() + 5 * DAY);
    await owner.t.mutation(api.books.remove, { bookId });
    const second = (await t.run((ctx) => ctx.db.get(bookId)))!.trashedAt!;
    expect(second).toBeGreaterThan(first);

    // The first timer fires at day 30, but the writing has been in the trash since day 25.
    await t.mutation(internal.books.emptyFromTrash, { bookId, trashedAt: first });
    expect(await t.run((ctx) => ctx.db.get(bookId))).not.toBeNull();

    await t.mutation(internal.books.emptyFromTrash, { bookId, trashedAt: second });
    expect(await t.run((ctx) => ctx.db.get(bookId))).toBeNull();
  });

  test("a writing that is not in the trash, or no longer exists, is left alone", async () => {
    const { t, authApi } = setupTest(modules);
    const [owner] = await users(t, authApi, 1);
    const bookId = await t.run((ctx) => ctx.db.insert("books", bookRow(owner.userId)));
    await t.mutation(internal.books.emptyFromTrash, { bookId, trashedAt: 1 });
    expect(await t.run((ctx) => ctx.db.get(bookId))).not.toBeNull();
    await t.run((ctx) => ctx.db.delete(bookId));
    await t.mutation(internal.books.emptyFromTrash, { bookId, trashedAt: 1 });
  });
});

// A deleted account: everything of theirs goes, other people's things stay.
async function seedAccounts(t: T, leaving: Id<"users">, staying: Id<"users">, admin: Id<"users">) {
  const blobs = {
    cover: await storedBy(t, leaving),
    entityImage: await storedBy(t, leaving),
    board: await storedBy(t, leaving),
    extra: await storedBy(t, leaving),
    stayingCover: await storedBy(t, staying),
    stayingImage: await storedBy(t, staying),
  };
  const ids = await t.run(async (ctx) => {
    const stamp = Date.now();
    // ── theirs: a writing with its own guests, a character, a world, a room…
    const LB = await ctx.db.insert("books", bookRow(leaving, { coverStorageId: blobs.cover, likeCount: 1 }));
    const LBc = await ctx.db.insert("chapters", chapterRow(LB, leaving, { likeCount: 1 }));
    const LE = await ctx.db.insert("entities", {
      kind: "character", name: "E", fields: {}, custom: [], creatorId: leaving, createdAt: stamp, updatedAt: stamp,
      // A picture of their own, and one that belongs to somebody else.
      images: [{ storageId: blobs.entityImage }, { storageId: blobs.stayingImage }],
    });
    const LEv = await ctx.db.insert("events", { creatorId: leaving, title: "e", order: 0, createdAt: stamp });
    await ctx.db.insert("eventEntities", { eventId: LEv, entityId: LE });
    // ── the staying writer's writing, which the leaving one took part in
    const SB = await ctx.db.insert("books", bookRow(staying, { coverStorageId: blobs.stayingCover, likeCount: 3 }));
    const SR = await ctx.db.insert("chapters", chapterRow(SB, staying, { likeCount: 2 }));
    await ctx.db.patch(SB, { rootChapterId: SR });
    // leaf of theirs, canonical, with a sibling that takes over
    const A = await ctx.db.insert("chapters", chapterRow(SB, leaving, { parentChapterId: SR, isCanonical: true }));
    const A2 = await ctx.db.insert("chapters", chapterRow(SB, staying, { parentChapterId: SR, isCanonical: false }));
    // a chapter of theirs that someone continued from stays
    const B = await ctx.db.insert("chapters", chapterRow(SB, leaving, { parentChapterId: SR, isCanonical: false }));
    const B1 = await ctx.db.insert("chapters", chapterRow(SB, staying, { parentChapterId: B, isCanonical: true }));
    await ctx.db.insert("chapterVersions", { chapterId: A, authorId: leaving, title: "v", content: "{}", words: 1, reason: "edit", createdAt: stamp });
    await ctx.db.insert("notes", { bookId: SB, chapterId: SR, userId: leaving, quote: "q", before: "", body: "b", resolved: false, createdAt: stamp });
    await ctx.db.insert("quotes", { bookId: SB, chapterId: SR, userId: leaving, quote: "q", before: "", createdAt: stamp });
    await ctx.db.insert("postits", { bookId: SB, chapterId: SR, userId: leaving, quote: "q", before: "", color: "rose", name: "n", createdAt: stamp });
    await ctx.db.insert("bookmarks", { bookId: SB, chapterId: SR, userId: leaving, quote: "q", before: "", createdAt: stamp });
    await ctx.db.insert("chapterReads", { userId: leaving, bookId: SB, chapterId: SR, createdAt: stamp });
    await ctx.db.insert("bookMembers", { bookId: SB, userId: leaving, addedAt: stamp });
    await ctx.db.insert("betaReaders", { bookId: SB, userId: leaving, addedAt: stamp });
    await ctx.db.insert("boardItems", { ownerId: leaving, bookId: SB, side: "left", order: 1, kind: "image", storageId: blobs.board, createdAt: stamp });
    await ctx.db.insert("workLogEntries", { bookId: SB, ownerId: leaving, day: "2026-01-01", kind: "work", title: "w", body: "", createdAt: stamp, updatedAt: stamp });
    await ctx.db.insert("events", { creatorId: leaving, bookId: SB, title: "e2", order: 1, createdAt: stamp });
    await ctx.db.insert("bookEntities", { bookId: SB, entityId: LE });
    // what they said and kept
    await ctx.db.insert("comments", { userId: leaving, targetType: "book", targetId: SB, content: "c", createdAt: stamp });
    await ctx.db.insert("comments", { userId: staying, targetType: "book", targetId: LB, content: "c", createdAt: stamp });
    await ctx.db.insert("likes", { userId: leaving, targetType: "book", targetId: SB, createdAt: stamp });
    await ctx.db.insert("likes", { userId: leaving, targetType: "chapter", targetId: SR, createdAt: stamp });
    await ctx.db.insert("likes", { userId: staying, targetType: "book", targetId: SB, createdAt: stamp });
    await ctx.db.insert("likes", { userId: staying, targetType: "chapter", targetId: SR, createdAt: stamp });
    await ctx.db.insert("likes", { userId: staying, targetType: "book", targetId: LB, createdAt: stamp });
    await ctx.db.insert("favorites", { userId: leaving, targetType: "book", targetId: SB, createdAt: stamp });
    await ctx.db.insert("favorites", { userId: staying, targetType: "book", targetId: SB, createdAt: stamp });
    await ctx.db.insert("shares", { userId: leaving, targetType: "book", targetId: SB, createdAt: stamp });
    await ctx.db.insert("reports", { reporterId: leaving, targetType: "book", targetId: SB, reason: "r", status: "open", createdAt: stamp, bookId: SB });
    await ctx.db.insert("reports", { reporterId: staying, targetType: "book", targetId: SB, reason: "r", status: "open", createdAt: stamp, bookId: SB });
    await ctx.db.insert("follows", { followerId: leaving, followeeId: staying, createdAt: stamp });
    await ctx.db.insert("follows", { followerId: staying, followeeId: leaving, createdAt: stamp });
    await ctx.db.insert("follows", { followerId: staying, followeeId: admin, createdAt: stamp });
    await ctx.db.insert("notifications", { userId: staying, kind: "comment", actorId: leaving, bookId: SB, read: false, createdAt: stamp });
    await ctx.db.insert("notifications", { userId: leaving, kind: "comment", actorId: staying, read: false, createdAt: stamp });
    await ctx.db.insert("notifications", { userId: staying, kind: "comment", actorId: admin, read: false, createdAt: stamp });
    await ctx.db.insert("challenges", { userId: leaving, month: "2026-01", target: 100, joinedAt: stamp });
    await ctx.db.insert("dailyActivity", { userId: leaving, day: "2026-01-01", wordsWritten: 1, secondsRead: 1 });
    await ctx.db.insert("dailyActivity", { userId: staying, day: "2026-01-01", wordsWritten: 1, secondsRead: 1 });
    await ctx.db.insert("pets", { ownerId: leaving, species: "owl", name: "Puf", food: 0, createdAt: stamp });
    await ctx.db.insert("pets", { ownerId: staying, species: "fox", name: "Tilki", food: 0, createdAt: stamp });
    await ctx.db.insert("userTitles", { userId: leaving, title: "betaTester", grantedAt: stamp });
    await ctx.db.insert("userTitles", { userId: staying, title: "betaTester", grantedAt: stamp });
    await ctx.db.insert("memberships", { userId: leaving, status: "granted", provider: "admin", createdAt: stamp, updatedAt: stamp });
    await ctx.db.insert("memberships", { userId: staying, status: "granted", provider: "admin", createdAt: stamp, updatedAt: stamp });
    // worlds: one of theirs that holds a writing of the staying writer too
    const LW = await ctx.db.insert("worlds", { ownerId: leaving, title: "W", createdAt: stamp, updatedAt: stamp });
    await ctx.db.insert("bookWorlds", { worldId: LW, bookId: SB, createdAt: stamp });
    await ctx.db.insert("worldEntities", { worldId: LW, entityId: LE, createdAt: stamp });
    // rooms: a room of their own alone, and a seat in the staying writer's room
    const soloRoom = await ctx.db.insert("writingRooms", { code: "SOLO22", ownerId: leaving, createdAt: stamp });
    await ctx.db.insert("roomMembers", { roomId: soloRoom, userId: leaving, joinedAt: stamp, startWords: 0, words: 0, lastSeenAt: stamp });
    await ctx.db.insert("roomMessages", { roomId: soloRoom, userId: leaving, kind: "text", body: "m", createdAt: stamp });
    const sharedRoom = await ctx.db.insert("writingRooms", { code: "SHARE2", ownerId: staying, createdAt: stamp });
    await ctx.db.insert("roomMembers", { roomId: sharedRoom, userId: staying, joinedAt: stamp, startWords: 0, words: 0, lastSeenAt: stamp });
    await ctx.db.insert("roomMembers", { roomId: sharedRoom, userId: leaving, joinedAt: stamp, startWords: 0, words: 0, lastSeenAt: stamp });
    await ctx.db.insert("roomMessages", { roomId: sharedRoom, userId: leaving, kind: "text", body: "bye", createdAt: stamp });
    await ctx.db.insert("roomMessages", { roomId: sharedRoom, userId: staying, kind: "text", body: "hi", createdAt: stamp });
    // wishes and the team
    const LW1 = await ctx.db.insert("wishPosts", { authorId: leaving, title: "a", body: "b", category: "feature", status: "open", voteCount: 1, commentCount: 1, createdAt: stamp });
    await ctx.db.insert("wishVotes", { postId: LW1, userId: staying, createdAt: stamp });
    await ctx.db.insert("wishComments", { postId: LW1, authorId: staying, body: "x", createdAt: stamp });
    const SW = await ctx.db.insert("wishPosts", { authorId: staying, title: "c", body: "d", category: "feature", status: "open", voteCount: 2, commentCount: 2, createdAt: stamp });
    await ctx.db.insert("wishVotes", { postId: SW, userId: leaving, createdAt: stamp });
    await ctx.db.insert("wishVotes", { postId: SW, userId: staying, createdAt: stamp });
    await ctx.db.insert("wishComments", { postId: SW, authorId: leaving, body: "e", createdAt: stamp });
    await ctx.db.insert("wishComments", { postId: SW, authorId: staying, body: "f", createdAt: stamp });
    const thread = await ctx.db.insert("supportThreads", { userId: leaving, status: "open", lastMessageAt: stamp, lastMessagePreview: "", unreadForAdmin: 1, unreadForUser: 1, createdAt: stamp });
    await ctx.db.insert("supportMessages", { threadId: thread, authorId: leaving, fromAdmin: false, body: "m", createdAt: stamp });
    await ctx.db.insert("supportMessages", { threadId: thread, authorId: admin, fromAdmin: true, body: "r", createdAt: stamp });
    const stayThread = await ctx.db.insert("supportThreads", { userId: staying, status: "open", lastMessageAt: stamp, lastMessagePreview: "", unreadForAdmin: 1, unreadForUser: 0, createdAt: stamp });
    await ctx.db.insert("supportMessages", { threadId: stayThread, authorId: staying, fromAdmin: false, body: "m", createdAt: stamp });
    // reading groups: one of theirs holding the staying writer, and a seat (and a share) in the staying writer's group
    const LG = await ctx.db.insert("readingGroups", { ownerId: leaving, name: "L", createdAt: stamp });
    await ctx.db.insert("groupMembers", { groupId: LG, userId: leaving, addedAt: stamp, status: "accepted" });
    await ctx.db.insert("groupMembers", { groupId: LG, userId: staying, addedAt: stamp, status: "accepted" });
    await ctx.db.insert("groupMembers", { groupId: LG, userId: admin, addedAt: stamp, status: "pending" });
    await ctx.db.insert("groupBooks", { groupId: LG, bookId: SB, sharedBy: staying, sharedAt: stamp });
    await ctx.db.insert("groupBooks", { groupId: LG, bookId: LB, sharedBy: leaving, sharedAt: stamp });
    await ctx.db.insert("notifications", { userId: admin, kind: "groupInvite", actorId: leaving, groupId: LG, read: false, createdAt: stamp });
    await ctx.db.insert("notifications", { userId: staying, kind: "groupBook", actorId: leaving, bookId: LB, groupId: LG, read: false, createdAt: stamp });
    await ctx.db.insert("notifications", { userId: leaving, kind: "groupJoined", actorId: staying, groupId: LG, read: false, createdAt: stamp });
    const SG = await ctx.db.insert("readingGroups", { ownerId: staying, name: "S", createdAt: stamp });
    await ctx.db.insert("groupMembers", { groupId: SG, userId: staying, addedAt: stamp, status: "accepted" });
    await ctx.db.insert("groupMembers", { groupId: SG, userId: leaving, addedAt: stamp, status: "accepted" });
    await ctx.db.insert("groupBooks", { groupId: SG, bookId: SB, sharedBy: staying, sharedAt: stamp });
    await ctx.db.insert("groupBooks", { groupId: SG, bookId: LB, sharedBy: leaving, sharedAt: stamp });
    await ctx.db.insert("notifications", { userId: staying, kind: "groupJoined", actorId: leaving, groupId: SG, read: false, createdAt: stamp });
    await ctx.db.insert("notifications", { userId: leaving, kind: "groupBook", actorId: staying, bookId: SB, groupId: SG, read: false, createdAt: stamp });
    await ctx.db.insert("notifications", { userId: admin, kind: "groupJoined", actorId: staying, groupId: SG, read: false, createdAt: stamp });
    return { LB, LBc, LE, LEv, SB, SR, A, A2, B, B1, LW, soloRoom, sharedRoom, LW1, SW, thread, LG, SG };
  });
  return { blobs, ...ids };
}

describe("cleanup.purgeUser + purgeUserExtras: a deleted account", () => {
  test("no table still mentions the person (but the one chapter someone continued); what is only other people's is untouched", async () => {
    const { t, authApi } = setupTest(modules);
    const [leaving, staying, admin] = await users(t, authApi, 3);
    const s = await seedAccounts(t, leaving.userId, staying.userId, admin.userId);

    // What is purely others' business (not touching the leaving writer or their writing, wish or conversation) must come through unchanged.
    const theirs: string[] = [leaving.userId, s.LB, s.LBc, s.LE, s.LW1, s.thread, s.LW, s.soloRoom, s.LG];
    const othersOnly = async () =>
      await t.run(async (ctx) => {
        const kept: Record<string, number> = {};
        for (const table of TABLES) {
          if (table === "users") continue;
          const rows = await ctx.db.query(table as "books").collect();
          const n = rows.filter((row) => {
            const json = JSON.stringify(row);
            return !theirs.some((id) => json.includes(JSON.stringify(id))) && json.includes(JSON.stringify(staying.userId));
          }).length;
          if (n > 0) kept[table] = n;
        }
        return kept;
      });
    const stayersBefore = await othersOnly();
    const leaversBefore = await mentions(t, [leaving.userId]);
    // The seed reaches every kind of row that carries a user id.
    for (const table of ["books", "chapters", "chapterVersions", "entities", "events", "boardItems", "bookMembers", "betaReaders", "notes", "quotes", "postits", "bookmarks", "chapterReads", "comments", "likes", "favorites", "shares", "reports", "follows", "notifications", "challenges", "dailyActivity", "pets", "userTitles", "memberships", "worlds", "writingRooms", "roomMembers", "roomMessages", "wishPosts", "wishVotes", "wishComments", "supportThreads", "supportMessages", "uploads", "workLogEntries", "readingGroups", "groupMembers", "groupBooks"]) {
      expect(leaversBefore[table], table).toBeGreaterThan(0);
    }

    await t.mutation(internal.users.erase, { userId: leaving.userId });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    // Only the chapter that someone else continued from still names them
    // (the user row stays, empty, so that chapter keeps an author).
    expect(await mentions(t, [leaving.userId])).toEqual({ chapters: 1 });
    expect(await mentions(t, [s.LB, s.LBc, s.LE, s.LEv, s.LW, s.soloRoom, s.LW1, s.thread])).toEqual({});
    await t.run(async (ctx) => {
      expect((await ctx.db.get(s.B))?.authorId).toBe(leaving.userId);
      expect(await ctx.db.get(s.A)).toBeNull();
      expect(await ctx.db.get(s.B1)).not.toBeNull();
      // The sibling takes over as the canonical continuation.
      expect((await ctx.db.get(s.A2))?.isCanonical).toBe(true);
      // The leaving user's likes come off the counts they added to; the others' stay.
      expect((await ctx.db.get(s.SB))?.likeCount).toBe(2);
      expect((await ctx.db.get(s.SR))?.likeCount).toBe(1);
      // Wish counts: their vote and comment on the other wish are taken back.
      const wish = await ctx.db.get(s.SW);
      expect([wish?.voteCount, wish?.commentCount]).toEqual([1, 1]);
      // A room of others carries on, with its other members' messages.
      expect(await ctx.db.get(s.sharedRoom)).not.toBeNull();
      expect((await ctx.db.query("roomMessages").collect()).map((m) => m.body)).toEqual(["hi"]);
      // The user row itself is wiped to a tombstone.
      const row = await ctx.db.get(leaving.userId);
      expect(row?.deletedAt).toBeTypeOf("number");
    });
    expect(await othersOnly()).toEqual(stayersBefore);
    // Their group goes with its seats, shares and bell entries; in the staying writer's group only their seat and share go.
    await t.run(async (ctx) => {
      expect(await ctx.db.get(s.LG)).toBeNull();
      expect(await ctx.db.get(s.SG)).not.toBeNull();
      expect((await ctx.db.query("groupMembers").collect()).map((row) => [row.groupId, row.userId])).toEqual([[s.SG, staying.userId]]);
      expect((await ctx.db.query("groupBooks").collect()).map((row) => [row.groupId, row.bookId])).toEqual([[s.SG, s.SB]]);
      // Bell entries about the group that came from or went to the leaving writer are gone with them; the others' stay.
      expect((await ctx.db.query("notifications").collect()).filter((row) => row.groupId !== undefined).map((row) => [row.groupId, row.userId, row.kind])).toEqual([[s.SG, admin.userId, "groupJoined"]]);
    });

    // Files: everything they uploaded goes, even what no record points at and
    // what only someone else's record points at; someone else's file stays.
    for (const key of ["cover", "entityImage", "board", "extra"] as const) expect(await alive(t, s.blobs[key]), key).toBe(false);
    expect(await alive(t, s.blobs.stayingCover)).toBe(true);
    expect(await alive(t, s.blobs.stayingImage)).toBe(true);
    expect((await t.run((ctx) => ctx.db.query("uploads").collect())).map((row) => row.userId)).toEqual([staying.userId, staying.userId]);
  });

  test("running the sweep again changes nothing", async () => {
    const { t, authApi } = setupTest(modules);
    const [leaving, staying, admin] = await users(t, authApi, 3);
    await seedAccounts(t, leaving.userId, staying.userId, admin.userId);
    await t.mutation(internal.users.erase, { userId: leaving.userId });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const once = await snapshot(t);

    await t.mutation(internal.cleanup.purgeUser, { userId: leaving.userId, chapterCursor: null });
    await t.mutation(internal.cleanup.purgeUserExtras, { userId: leaving.userId });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await snapshot(t)).toEqual(once);
  });

  test("chapters in other people's writings are swept a page (50) at a time, through a cursor", async () => {
    const { t, authApi } = setupTest(modules);
    const [leaving, staying] = await users(t, authApi, 2);
    const bookId = await t.run(async (ctx) => {
      const id = await ctx.db.insert("books", bookRow(staying.userId));
      for (let i = 0; i < 120; i++) await ctx.db.insert("chapters", chapterRow(id, leaving.userId, { isCanonical: false }));
      await ctx.db.insert("chapters", chapterRow(id, staying.userId));
      return id;
    });
    const theirs = () =>
      t.run(async (ctx) => (await ctx.db.query("chapters").withIndex("by_author", (q) => q.eq("authorId", leaving.userId)).collect()).length);

    await t.mutation(internal.cleanup.purgeUser, { userId: leaving.userId, chapterCursor: null });
    const afterFirst = await theirs();
    expect(afterFirst).toBeGreaterThan(0);
    expect(afterFirst).toBeLessThan(120);
    // Extras only start once the chapters are done; until then purgeUser carries on.
    const jobs = await pendingJobs(t);
    expect(jobs.some((name) => name.includes("purgeUser") && !name.includes("Extras"))).toBe(true);
    expect(jobs.some((name) => name.includes("purgeUserExtras"))).toBe(false);

    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await theirs()).toBe(0);
    expect(await t.run((ctx) => ctx.db.query("chapters").withIndex("by_book", (q) => q.eq("bookId", bookId)).collect())).toHaveLength(1);
  });

  test("a root chapter of theirs in someone else's writing leaves the writing without a root", async () => {
    const { t, authApi } = setupTest(modules);
    const [leaving, staying] = await users(t, authApi, 2);
    const { bookId } = await t.run(async (ctx) => {
      const id = await ctx.db.insert("books", bookRow(staying.userId));
      const root = await ctx.db.insert("chapters", chapterRow(id, leaving.userId));
      await ctx.db.patch(id, { rootChapterId: root });
      return { bookId: id };
    });
    await t.mutation(internal.cleanup.purgeUser, { userId: leaving.userId, chapterCursor: null });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await t.run((ctx) => ctx.db.get(bookId)))?.rootChapterId).toBeUndefined();
  });

  test("batches of 200 in the first pass and the extras reschedule until nothing is left", async () => {
    const { t, authApi } = setupTest(modules);
    const [leaving, staying] = await users(t, authApi, 2);
    await t.run(async (ctx) => {
      const book = await ctx.db.insert("books", bookRow(staying.userId));
      const chapterId = await ctx.db.insert("chapters", chapterRow(book, staying.userId));
      for (let i = 0; i < 205; i++) {
        await ctx.db.insert("comments", { userId: leaving.userId, targetType: "book", targetId: book, content: "c", createdAt: i });
        await ctx.db.insert("quotes", { bookId: book, chapterId, userId: leaving.userId, quote: "q", before: "", createdAt: i });
      }
      await ctx.db.insert("comments", { userId: staying.userId, targetType: "book", targetId: book, content: "mine", createdAt: 1 });
    });
    await t.mutation(internal.cleanup.purgeUser, { userId: leaving.userId, chapterCursor: null });
    expect(await t.run(async (ctx) => (await ctx.db.query("comments").collect()).length)).toBe(5 + 1);

    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await mentions(t, [leaving.userId])).toEqual({});
    expect((await t.run((ctx) => ctx.db.query("comments").collect())).map((c) => c.content)).toEqual(["mine"]);
    expect(await pendingJobs(t)).toEqual([]);
  });
});
