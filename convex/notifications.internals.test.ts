/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";
import { notify } from "./notifications";

const modules = import.meta.glob("./**/*.ts");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-26T09:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

async function world() {
  const { t: raw, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(raw, authApi);
  const ada = await signInAsNewUser(raw, authApi);
  const bob = await signInAsNewUser(raw, authApi);
  const bookId = await owner.t.mutation(api.books.create, { title: "Kuzey", visibility: "public" });
  const one = await owner.t.mutation(api.chapters.create, { bookId, title: "Bir", content: "{}", status: "published" });
  // Let the opening chapter's own announcement run before any follows exist.
  await raw.finishAllScheduledFunctions(vi.runAllTimers);
  const rows = () => raw.run((ctx) => ctx.db.query("notifications").collect());
  const rowsOf = async (userId: Id<"users">) => (await rows()).filter((r) => r.userId === userId);
  const seedChapter = (authorId: Id<"users">, parentChapterId?: Id<"chapters">, status: "draft" | "published" = "published") =>
    raw.run((ctx) =>
      ctx.db.insert("chapters", { bookId, parentChapterId, authorId, title: "C", content: "{}", order: 0, isCanonical: false, status, likeCount: 0, shareCount: 0, createdAt: 0 }),
    );
  const follow = (followerId: Id<"users">, followeeId: Id<"users">) =>
    raw.run((ctx) => ctx.db.insert("follows", { followerId, followeeId, createdAt: 0 }));
  const send = (n: Parameters<typeof notify>[1]) => raw.run((ctx) => notify(ctx, n));
  return { raw, authApi, owner, ada, bob, bookId, one, rows, rowsOf, seedChapter, follow, send };
}

describe("notify", () => {
  test("nobody is told about their own doing", async () => {
    const w = await world();
    await w.send({ userId: w.ada.userId, kind: "comment", actorId: w.ada.userId, bookId: w.bookId });
    expect(await w.rows()).toEqual([]);
  });

  test("the same unread event doesn't ring twice; once read, it can ring again", async () => {
    const w = await world();
    const n = { userId: w.owner.userId, kind: "comment", actorId: w.ada.userId, bookId: w.bookId, chapterId: w.one } as const;
    await w.send(n);
    await w.send(n);
    expect(await w.rowsOf(w.owner.userId)).toHaveLength(1);
    await w.owner.t.mutation(api.notifications.markAllRead, {});
    await w.send(n);
    expect((await w.rowsOf(w.owner.userId)).map((r) => r.read).sort()).toEqual([false, true]);
  });

  test("different actors, kinds, chapters and recipients are all separate notifications", async () => {
    const w = await world();
    const two = await w.seedChapter(w.owner.userId);
    const base = { userId: w.owner.userId, kind: "comment", actorId: w.ada.userId, bookId: w.bookId, chapterId: w.one } as const;
    await w.send(base);
    await w.send({ ...base, actorId: w.bob.userId });
    await w.send({ ...base, kind: "note" });
    await w.send({ ...base, chapterId: two });
    await w.send({ ...base, userId: w.bob.userId });
    expect(await w.rowsOf(w.owner.userId)).toHaveLength(4);
    expect(await w.rowsOf(w.bob.userId)).toHaveLength(1);
  });

  test("branch notices from one actor in one writing roll into a single row pointing at the latest chapter", async () => {
    const w = await world();
    const a = await w.seedChapter(w.ada.userId);
    const b = await w.seedChapter(w.ada.userId);
    await w.send({ userId: w.owner.userId, kind: "branch", actorId: w.ada.userId, bookId: w.bookId, chapterId: a });
    const first = (await w.rows())[0].createdAt;
    vi.setSystemTime(Date.now() + 60_000);
    await w.send({ userId: w.owner.userId, kind: "branch", actorId: w.ada.userId, bookId: w.bookId, chapterId: b });
    const rows = await w.rows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ chapterId: b, read: false });
    expect(rows[0].createdAt).toBeGreaterThan(first);
    // Another actor's branch is its own row.
    await w.send({ userId: w.owner.userId, kind: "branch", actorId: w.bob.userId, bookId: w.bookId, chapterId: a });
    expect(await w.rows()).toHaveLength(2);
  });

  test("a writer's unread list stops growing at its cap, and reading makes room", async () => {
    const w = await world();
    await w.raw.run(async (ctx) => {
      for (let i = 0; i < 200; i++) {
        await ctx.db.insert("notifications", { userId: w.owner.userId, kind: "follow", actorId: w.ada.userId, read: false, createdAt: i });
      }
    });
    await w.send({ userId: w.owner.userId, kind: "comment", actorId: w.bob.userId, bookId: w.bookId });
    expect(await w.rowsOf(w.owner.userId)).toHaveLength(200);
    // Others aren't held back by someone else's full inbox.
    await w.send({ userId: w.ada.userId, kind: "comment", actorId: w.bob.userId, bookId: w.bookId });
    expect(await w.rowsOf(w.ada.userId)).toHaveLength(1);
    await w.owner.t.mutation(api.notifications.markAllRead, {});
    await w.send({ userId: w.owner.userId, kind: "comment", actorId: w.bob.userId, bookId: w.bookId });
    expect(await w.rowsOf(w.owner.userId)).toHaveLength(201);
  });
});

describe("markRead / markAllRead", () => {
  test("marking reads only the one named and only if it is mine", async () => {
    const w = await world();
    await w.send({ userId: w.owner.userId, kind: "follow", actorId: w.ada.userId });
    await w.send({ userId: w.owner.userId, kind: "follow", actorId: w.bob.userId });
    const [first, second] = await w.rowsOf(w.owner.userId);

    // Someone else can't mark my notification.
    await w.ada.t.mutation(api.notifications.markRead, { notificationId: first._id });
    expect((await w.rowsOf(w.owner.userId)).every((r) => !r.read)).toBe(true);

    await w.owner.t.mutation(api.notifications.markRead, { notificationId: first._id });
    const after = await w.rowsOf(w.owner.userId);
    expect(after.find((r) => r._id === first._id)?.read).toBe(true);
    expect(after.find((r) => r._id === second._id)?.read).toBe(false);
    expect(await w.owner.t.query(api.notifications.unreadCount, {})).toBe(1);
  });

  test("marking an already-read or vanished notification is a quiet no-op; signed-out is refused", async () => {
    const w = await world();
    await w.send({ userId: w.owner.userId, kind: "follow", actorId: w.ada.userId });
    const [row] = await w.rows();
    await w.owner.t.mutation(api.notifications.markRead, { notificationId: row._id });
    await w.owner.t.mutation(api.notifications.markRead, { notificationId: row._id });
    await w.raw.run((ctx) => ctx.db.delete(row._id));
    await w.owner.t.mutation(api.notifications.markRead, { notificationId: row._id });
    await expect(w.raw.mutation(api.notifications.markRead, { notificationId: row._id })).rejects.toThrow();
    await expect(w.raw.mutation(api.notifications.markAllRead, {})).rejects.toThrow();
  });

  test("mark-all touches only the caller's notifications", async () => {
    const w = await world();
    await w.send({ userId: w.owner.userId, kind: "follow", actorId: w.ada.userId });
    await w.send({ userId: w.bob.userId, kind: "follow", actorId: w.ada.userId });
    await w.owner.t.mutation(api.notifications.markAllRead, {});
    expect((await w.rowsOf(w.owner.userId)).every((r) => r.read)).toBe(true);
    expect((await w.rowsOf(w.bob.userId)).every((r) => !r.read)).toBe(true);
    expect(await w.bob.t.query(api.notifications.unreadCount, {})).toBe(1);
  });

  test("a big pile is cleared by repeating mark-all, and the count never exceeds its display cap", async () => {
    const w = await world();
    await w.raw.run(async (ctx) => {
      for (let i = 0; i < 250; i++) {
        await ctx.db.insert("notifications", { userId: w.owner.userId, kind: "follow", actorId: w.ada.userId, read: false, createdAt: i });
      }
    });
    expect(await w.owner.t.query(api.notifications.unreadCount, {})).toBe(100);
    for (let i = 0; i < 3; i++) await w.owner.t.mutation(api.notifications.markAllRead, {});
    expect(await w.owner.t.query(api.notifications.unreadCount, {})).toBe(0);
    expect((await w.rows()).every((r) => r.read)).toBe(true);
  });
});

describe("notifications.list / unreadCount", () => {
  test("each person sees only their own, newest first; signed-out sees none", async () => {
    const w = await world();
    await w.send({ userId: w.owner.userId, kind: "follow", actorId: w.ada.userId });
    vi.setSystemTime(Date.now() + 1_000);
    await w.send({ userId: w.owner.userId, kind: "comment", actorId: w.bob.userId, bookId: w.bookId, chapterId: w.one });
    await w.send({ userId: w.bob.userId, kind: "follow", actorId: w.ada.userId });

    expect((await w.owner.t.query(api.notifications.list, {})).map((n) => n.kind)).toEqual(["comment", "follow"]);
    expect((await w.bob.t.query(api.notifications.list, {})).map((n) => n.kind)).toEqual(["follow"]);
    expect(await w.ada.t.query(api.notifications.list, {})).toEqual([]);
    expect(await w.raw.query(api.notifications.list, {})).toEqual([]);
    expect(await w.raw.query(api.notifications.unreadCount, {})).toBe(0);
  });

  test("a notice whose chapter or writing has been deleted drops out of the list", async () => {
    const w = await world();
    const gone = await w.seedChapter(w.ada.userId);
    await w.send({ userId: w.owner.userId, kind: "branch", actorId: w.ada.userId, bookId: w.bookId, chapterId: gone });
    await w.send({ userId: w.owner.userId, kind: "follow", actorId: w.bob.userId });
    await w.raw.run((ctx) => ctx.db.delete(gone));
    expect((await w.owner.t.query(api.notifications.list, {})).map((n) => n.kind)).toEqual(["follow"]);
  });

  test("the list carries the book and chapter it points at", async () => {
    const w = await world();
    await w.send({ userId: w.owner.userId, kind: "comment", actorId: w.ada.userId, bookId: w.bookId, chapterId: w.one });
    const [n] = await w.owner.t.query(api.notifications.list, {});
    expect(n).toMatchObject({ kind: "comment", read: false, actorId: w.ada.userId, bookId: w.bookId, chapterId: w.one, bookTitle: "Kuzey", chapterTitle: "Bir", bookAdult: false });
  });

  test("a classic author's name is shown for a classic actor", async () => {
    const w = await world();
    const classic = await w.raw.run((ctx) => ctx.db.insert("users", { xp: 0, level: 1, classicAuthor: "Homeros" }));
    await w.send({ userId: w.owner.userId, kind: "comment", actorId: classic, bookId: w.bookId });
    expect((await w.owner.t.query(api.notifications.list, {}))[0].actorName).toBe("Homeros");
  });
});

describe("tellFollowers fan-out", () => {
  const run = (w: Awaited<ReturnType<typeof world>>, chapterId: Id<"chapters">, skip: Id<"users">[] = []) =>
    w.raw.mutation(internal.notifications.tellFollowers, { chapterId, cursor: null, skip });

  test("tells followers of the chapter's writer, with kind newChapter pointing at that chapter, and no one else", async () => {
    const w = await world();
    await w.follow(w.ada.userId, w.owner.userId);
    const chapter = await w.seedChapter(w.owner.userId);
    await run(w, chapter);
    const told = await w.rowsOf(w.ada.userId);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ kind: "newChapter", actorId: w.owner.userId, bookId: w.bookId, chapterId: chapter, read: false });
    // Bob doesn't follow; the writer doesn't tell themselves.
    expect(await w.rowsOf(w.bob.userId)).toEqual([]);
    expect(await w.rowsOf(w.owner.userId)).toEqual([]);
  });

  test("following someone else's writer doesn't count; a followed co-writer's chapter notifies their followers, not the owner's", async () => {
    const w = await world();
    await w.follow(w.ada.userId, w.bob.userId);
    await w.follow(w.bob.userId, w.owner.userId);
    const chapter = await w.seedChapter(w.bob.userId);
    await run(w, chapter);
    expect((await w.rows()).map((r) => [r.userId, r.actorId])).toEqual([[w.ada.userId, w.bob.userId]]);
  });

  test("people on the skip list (already told another way) get no second notice", async () => {
    const w = await world();
    await w.follow(w.ada.userId, w.owner.userId);
    await w.follow(w.bob.userId, w.owner.userId);
    const chapter = await w.seedChapter(w.owner.userId);
    await run(w, chapter, [w.ada.userId]);
    expect((await w.rows()).map((r) => r.userId)).toEqual([w.bob.userId]);
  });

  test("a chapter that is a draft or no longer exists tells no one", async () => {
    const w = await world();
    await w.follow(w.ada.userId, w.owner.userId);
    const draft = await w.seedChapter(w.owner.userId, undefined, "draft");
    await run(w, draft);
    const gone = await w.seedChapter(w.owner.userId);
    await w.raw.run((ctx) => ctx.db.delete(gone));
    await run(w, gone);
    expect(await w.rows()).toEqual([]);
  });

  test("a writer with more followers than one batch reaches every one of them", async () => {
    const w = await world();
    const followers: Id<"users">[] = [];
    await w.raw.run(async (ctx) => {
      for (let i = 0; i < 130; i++) {
        const id = await ctx.db.insert("users", { xp: 0, level: 1 });
        followers.push(id);
        await ctx.db.insert("follows", { followerId: id, followeeId: w.owner.userId, createdAt: i });
      }
    });
    const chapter = await w.seedChapter(w.owner.userId);
    await run(w, chapter);
    await w.raw.finishAllScheduledFunctions(vi.runAllTimers);
    const rows = await w.rows();
    expect(rows).toHaveLength(130);
    expect(new Set(rows.map((r) => r.userId)).size).toBe(130);
    expect(rows.every((r) => r.kind === "newChapter" && r.chapterId === chapter)).toBe(true);
  });

  test("a follower with a full inbox is skipped without blocking the rest", async () => {
    const w = await world();
    await w.follow(w.ada.userId, w.owner.userId);
    await w.follow(w.bob.userId, w.owner.userId);
    await w.raw.run(async (ctx) => {
      for (let i = 0; i < 200; i++) {
        await ctx.db.insert("notifications", { userId: w.ada.userId, kind: "follow", actorId: w.bob.userId, read: false, createdAt: i });
      }
    });
    await run(w, await w.seedChapter(w.owner.userId));
    expect(await w.rowsOf(w.ada.userId)).toHaveLength(200);
    expect((await w.rowsOf(w.bob.userId)).map((r) => r.kind)).toEqual(["newChapter"]);
  });
});

describe("announcing a published chapter", () => {
  test("a follower who is also told as the writing's owner hears of it once, as a branch", async () => {
    const w = await world();
    await w.follow(w.owner.userId, w.ada.userId);
    await w.follow(w.bob.userId, w.ada.userId);
    await w.raw.run((ctx) => ctx.db.insert("bookMembers", { bookId: w.bookId, userId: w.ada.userId, addedAt: 0 }));
    await w.ada.t.mutation(api.chapters.create, { bookId: w.bookId, parentChapterId: w.one, title: "Dal", content: "{}", status: "published" });
    await w.raw.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await w.rowsOf(w.owner.userId)).map((r) => r.kind)).toEqual(["branch"]);
    expect((await w.rowsOf(w.bob.userId)).map((r) => r.kind)).toEqual(["newChapter"]);
    expect(await w.rowsOf(w.ada.userId)).toEqual([]);
  });

  test("the author of the chapter it continues hears of it as a branch, as does the owner; a private writing tells no follower", async () => {
    const w = await world();
    const hidden = await w.owner.t.mutation(api.books.create, { title: "Gizli", visibility: "private" });
    await w.follow(w.bob.userId, w.owner.userId);
    await w.owner.t.mutation(api.chapters.create, { bookId: hidden, title: "S", content: "{}", status: "published" });
    await w.raw.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await w.rows()).toEqual([]);

    // On the public writing: ada continues bob's chapter in the owner's writing.
    const bobs = await w.seedChapter(w.bob.userId, w.one);
    await w.ada.t.mutation(api.chapters.create, { bookId: w.bookId, parentChapterId: bobs, title: "Devam", content: "{}", status: "published" });
    await w.raw.finishAllScheduledFunctions(vi.runAllTimers);
    const byUser = Object.fromEntries(await Promise.all([w.owner, w.bob].map(async (u) => [u.userId, (await w.rowsOf(u.userId)).map((r) => r.kind)] as const)));
    expect(byUser[w.owner.userId]).toEqual(["branch"]);
    expect(byUser[w.bob.userId]).toEqual(["branch"]);
  });

  test("a draft tells no one until it is published, then exactly once however often it flips", async () => {
    const w = await world();
    await w.follow(w.bob.userId, w.owner.userId);
    const id = await w.owner.t.mutation(api.chapters.create, { bookId: w.bookId, parentChapterId: w.one, title: "T", content: "{}", status: "draft" });
    await w.raw.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await w.rows()).toEqual([]);
    for (let i = 0; i < 2; i++) {
      await w.owner.t.mutation(api.chapters.update, { chapterId: id, status: "published" });
      await w.owner.t.mutation(api.chapters.update, { chapterId: id, status: "draft" });
    }
    await w.owner.t.mutation(api.chapters.update, { chapterId: id, status: "published" });
    await w.raw.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await w.rowsOf(w.bob.userId)).toHaveLength(1);
  });
});
