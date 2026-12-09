/// <reference types="vite/client" />
import { describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

describe("what is swept when a writing is deleted", () => {
  test("its log, tags, notifications, notes of a chapter and its own world go; a shared world stays", async () => {
    vi.useFakeTimers();
    try {
      const { t, authApi } = setupTest(modules);
      const owner = await signInAsNewUser(t, authApi);
      const reader = await signInAsNewUser(t, authApi);
      const bookId = await owner.t.mutation(api.books.create, { title: "Kuzey", visibility: "public" });
      const otherId = await owner.t.mutation(api.books.create, { title: "Güney", visibility: "public" });
      const chapterId = await owner.t.mutation(api.chapters.create, { bookId, title: "Bir", content: "{}", status: "published" });
      await t.run(async (ctx) => {
        const now = Date.now();
        await ctx.db.insert("workLogEntries", { bookId, ownerId: owner.userId, day: "2026-01-01", kind: "task", title: "a", body: "", createdAt: now, updatedAt: now });
        await ctx.db.insert("bookTags", { bookId, tag: "deniz" });
        await ctx.db.insert("notifications", { userId: owner.userId, kind: "comment", actorId: reader.userId, bookId, read: false, createdAt: now });
        await ctx.db.insert("quotes", { bookId, chapterId, userId: reader.userId, quote: "q", before: "", createdAt: now });
        await ctx.db.insert("postits", { bookId, chapterId, userId: reader.userId, quote: "q", before: "", color: "caramel", name: "n", createdAt: now });
        await ctx.db.insert("bookmarks", { bookId, chapterId, userId: reader.userId, quote: "q", before: "", createdAt: now });
      });
      // The world made for the first writing; the second writing also sits in
      // the first's world, so that one must survive.
      const [ownWorld] = await t.run(async (ctx) => {
        const links = await ctx.db.query("bookWorlds").withIndex("by_book", (q) => q.eq("bookId", bookId)).collect();
        return links.map((link) => link.worldId);
      });
      await t.run((ctx) => ctx.db.insert("bookWorlds", { worldId: ownWorld, bookId: otherId, createdAt: Date.now() }));

      await owner.t.mutation(api.books.remove, { bookId });
      await t.finishAllScheduledFunctions(vi.runAllTimers);

      await t.run(async (ctx) => {
        for (const table of ["workLogEntries", "bookTags", "quotes", "postits", "bookmarks"] as const) {
          expect(await ctx.db.query(table).collect(), table).toEqual([]);
        }
        expect(await ctx.db.query("notifications").collect()).toEqual([]);
        // Shared with another writing: the world stays and only lets go of this one.
        const world = await ctx.db.get(ownWorld);
        expect(world?.autoForBookId).toBeUndefined();
        const links = await ctx.db.query("bookWorlds").withIndex("by_world", (q) => q.eq("worldId", ownWorld)).collect();
        expect(links.map((link) => link.bookId)).toEqual([otherId]);
      });

      // The writing made for its own world takes it along when it is alone in it.
      const lone = await owner.t.mutation(api.books.create, { title: "Doğu", visibility: "public" });
      const loneWorld = await t.run(async (ctx) => {
        const link = await ctx.db.query("bookWorlds").withIndex("by_book", (q) => q.eq("bookId", lone)).unique();
        return link!.worldId;
      });
      await owner.t.mutation(api.books.remove, { bookId: lone });
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      await t.run(async (ctx) => {
        expect(await ctx.db.get(loneWorld)).toBeNull();
        expect((await ctx.db.query("bookWorlds").collect()).filter((link) => link.bookId === lone)).toEqual([]);
      });
    } finally {
      vi.useRealTimers();
    }
  });

  test("an entity leaves its worlds", async () => {
    vi.useFakeTimers();
    try {
      const { t, authApi } = setupTest(modules);
      const owner = await signInAsNewUser(t, authApi);
      const entityId = await owner.t.mutation(api.entities.create, { kind: "character", name: "Selin" });
      const worldId = await owner.t.mutation(api.worlds.create, { title: "Dünya" });
      await t.run((ctx) => ctx.db.insert("worldEntities", { worldId, entityId, createdAt: Date.now() }));
      await owner.t.mutation(api.entities.remove, { entityId });
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      expect(await t.run((ctx) => ctx.db.query("worldEntities").collect())).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("what is swept when an account is deleted", () => {
  test("everything they kept, said or uploaded goes; other people's things stay", async () => {
    vi.useFakeTimers();
    try {
      const { t, authApi } = setupTest(modules);
      const leaving = await signInAsNewUser(t, authApi);
      const staying = await signInAsNewUser(t, authApi);
      const photo = await t.run((ctx) => ctx.storage.store(new Blob(["x"], { type: "image/png" })));
      await leaving.t.mutation(api.files.setAvatar, { storageId: photo });
      const unattached = await t.run((ctx) => ctx.storage.store(new Blob(["x"], { type: "image/png" })));
      await leaving.t.mutation(api.files.register, { storageId: unattached });
      const keeps = await t.run((ctx) => ctx.storage.store(new Blob(["x"], { type: "image/png" })));
      await staying.t.mutation(api.files.setAvatar, { storageId: keeps });

      const bookId = await staying.t.mutation(api.books.create, { title: "Kitap", visibility: "public" });
      const chapterId = await staying.t.mutation(api.chapters.create, { bookId, title: "Bir", content: "{}", status: "published" });
      const now = Date.now();
      const wishId = await t.run(async (ctx) => {
        const room = await ctx.db.insert("writingRooms", { code: "ABC234", ownerId: leaving.userId, createdAt: now });
        await ctx.db.insert("roomMembers", { roomId: room, userId: leaving.userId, joinedAt: now, startWords: 0, words: 0, lastSeenAt: now });
        await ctx.db.insert("pets", { ownerId: leaving.userId, species: "owl", name: "Puf", food: 0, createdAt: now });
        await ctx.db.insert("worlds", { ownerId: leaving.userId, title: "Dünya", createdAt: now, updatedAt: now });
        await ctx.db.insert("quotes", { bookId, chapterId, userId: leaving.userId, quote: "q", before: "", createdAt: now });
        await ctx.db.insert("postits", { bookId, chapterId, userId: leaving.userId, quote: "q", before: "", color: "caramel", name: "n", createdAt: now });
        await ctx.db.insert("bookmarks", { bookId, chapterId, userId: leaving.userId, quote: "q", before: "", createdAt: now });
        await ctx.db.insert("shares", { userId: leaving.userId, targetType: "book", targetId: bookId, createdAt: now });
        await ctx.db.insert("reports", { reporterId: leaving.userId, targetType: "book", targetId: bookId, reason: "r", status: "open", createdAt: now });
        await ctx.db.insert("notifications", { userId: staying.userId, kind: "comment", actorId: leaving.userId, bookId, read: false, createdAt: now });
        const thread = await ctx.db.insert("supportThreads", { userId: leaving.userId, status: "open", lastMessageAt: now, lastMessagePreview: "", unreadForAdmin: 0, unreadForUser: 0, createdAt: now });
        await ctx.db.insert("supportMessages", { threadId: thread, authorId: leaving.userId, fromAdmin: false, body: "merhaba", createdAt: now });
        // A wish of theirs with a vote from someone else, and their vote and comment on another wish.
        const mine = await ctx.db.insert("wishPosts", { authorId: leaving.userId, title: "a", body: "b", category: "feature", status: "open", voteCount: 1, commentCount: 0, createdAt: now });
        await ctx.db.insert("wishVotes", { postId: mine, userId: staying.userId, createdAt: now });
        const theirs = await ctx.db.insert("wishPosts", { authorId: staying.userId, title: "c", body: "d", category: "feature", status: "open", voteCount: 1, commentCount: 1, createdAt: now });
        await ctx.db.insert("wishVotes", { postId: theirs, userId: leaving.userId, createdAt: now });
        await ctx.db.insert("wishComments", { postId: theirs, authorId: leaving.userId, body: "e", createdAt: now });
        return theirs;
      });

      await t.mutation(internal.cleanup.purgeUser, { userId: leaving.userId, chapterCursor: null });
      await t.finishAllScheduledFunctions(vi.runAllTimers);

      await t.run(async (ctx) => {
        for (const table of ["writingRooms", "roomMembers", "pets", "worlds", "shares", "reports", "supportThreads", "supportMessages", "wishVotes", "wishComments", "uploads", "quotes", "postits", "bookmarks"] as const) {
          const rows = (await ctx.db.query(table).collect()).filter((row) => JSON.stringify(row).includes(leaving.userId) || table === "wishVotes" || table === "writingRooms");
          expect(rows, table).toEqual([]);
        }
        // Their wish and the vote on it are gone; their vote and comment came off the other wish's counts.
        expect((await ctx.db.query("wishPosts").collect()).map((post) => post._id)).toEqual([wishId]);
        const other = await ctx.db.get(wishId);
        expect([other?.voteCount, other?.commentCount]).toEqual([0, 0]);
        expect((await ctx.db.query("notifications").collect()).filter((n) => n.actorId === leaving.userId)).toEqual([]);
        // What they uploaded is deleted; what someone else uploaded is not.
        expect(await ctx.storage.getUrl(photo)).toBeNull();
        expect(await ctx.storage.getUrl(unattached)).toBeNull();
        expect(await ctx.storage.getUrl(keeps)).not.toBeNull();
        expect((await ctx.db.query("uploads").collect()).map((row) => row.userId)).toEqual([staying.userId]);
      });
    } finally {
      vi.useRealTimers();
    }
  });

  test("what they said in a room that carries on goes, and the others' words stay", async () => {
    vi.useFakeTimers();
    try {
      const { t, authApi } = setupTest(modules);
      const leaving = await signInAsNewUser(t, authApi);
      const staying = await signInAsNewUser(t, authApi);
      const { code } = await staying.t.mutation(api.rooms.create, { words: 0 });
      await leaving.t.mutation(api.rooms.join, { code, words: 0 });
      await leaving.t.mutation(api.rooms.sendMessage, { kind: "text", body: "ben gidiyorum" });
      await staying.t.mutation(api.rooms.sendMessage, { kind: "text", body: "güle güle" });

      await t.mutation(internal.cleanup.purgeUser, { userId: leaving.userId, chapterCursor: null });
      await t.finishAllScheduledFunctions(vi.runAllTimers);

      expect((await staying.t.query(api.rooms.messages, {})).map((m) => m.body)).toEqual(["güle güle"]);
    } finally {
      vi.useRealTimers();
    }
  });
});
