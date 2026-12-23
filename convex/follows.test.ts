/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api, components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { dayKey, previousDay } from "./goals";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

async function setup() {
  const { t, authApi } = setupTest(modules);
  const me = await signInAsNewUser(t, authApi);
  const writer = await signInAsNewUser(t, authApi);
  const other = await signInAsNewUser(t, authApi);
  await t.run(async (ctx) => {
    await ctx.runMutation(components.authUsername.public.setUsername, { userId: writer.userId, username: "yazar" });
    await ctx.runMutation(components.authUsername.public.setUsername, { userId: other.userId, username: "diger" });
  });
  const rows = () => t.run((ctx) => ctx.db.query("follows").collect());
  const follow = (followerId: Id<"users">, followeeId: Id<"users">) =>
    t.run((ctx) => ctx.db.insert("follows", { followerId, followeeId, createdAt: Date.now() }));
  const book = (ownerId: Id<"users">, over: { visibility?: "public" | "private"; adult?: boolean; smut?: boolean; title?: string } = {}) =>
    t.run((ctx) =>
      ctx.db.insert("books", {
        title: over.title ?? "Kitap", ownerId, visibility: over.visibility ?? "public",
        adult: over.adult, smut: over.smut, likeCount: 0, shareCount: 0, createdAt: 1,
      }),
    );
  const chapter = (
    bookId: Id<"books">,
    authorId: Id<"users">,
    over: { title?: string; status?: "draft" | "published"; createdAt?: number; announcedAt?: number; content?: string; words?: number } = {},
  ) =>
    t.run((ctx) =>
      ctx.db.insert("chapters", {
        bookId, authorId, title: over.title ?? "Bölüm", content: over.content ?? "{}", order: 0, isCanonical: true,
        status: over.status ?? "published", words: over.words, announcedAt: over.announcedAt,
        likeCount: 0, shareCount: 0, createdAt: over.createdAt ?? 1,
      }),
    );
  const unread = (userId: Id<"users">) =>
    t.run(async (ctx) => (await ctx.db.query("notifications").collect()).filter((n) => n.userId === userId));
  return { t, me, writer, other, rows, follow, book, chapter, unread };
}

describe("follows.toggle", () => {
  test("follows, then unfollows; exactly one row exists while following", async () => {
    const w = await setup();
    expect(await w.me.t.mutation(api.follows.toggle, { userId: w.writer.userId })).toEqual({ following: true });
    expect(await w.rows()).toMatchObject([{ followerId: w.me.userId, followeeId: w.writer.userId }]);
    expect(await w.me.t.mutation(api.follows.toggle, { userId: w.writer.userId })).toEqual({ following: false });
    expect(await w.rows()).toEqual([]);
    expect(await w.me.t.mutation(api.follows.toggle, { userId: w.writer.userId })).toEqual({ following: true });
    expect(await w.rows()).toHaveLength(1);
  });

  test("follows are one-directional and per pair", async () => {
    const w = await setup();
    await w.me.t.mutation(api.follows.toggle, { userId: w.writer.userId });
    await w.other.t.mutation(api.follows.toggle, { userId: w.writer.userId });
    await w.writer.t.mutation(api.follows.toggle, { userId: w.me.userId });
    expect(await w.rows()).toHaveLength(3);
    await w.me.t.mutation(api.follows.toggle, { userId: w.writer.userId });
    const left = (await w.rows()).map((r) => [r.followerId, r.followeeId]);
    expect(left).toEqual([[w.other.userId, w.writer.userId], [w.writer.userId, w.me.userId]]);
  });

  test("you cannot follow yourself, a missing user, or a deleted account", async () => {
    const w = await setup();
    await expect(w.me.t.mutation(api.follows.toggle, { userId: w.me.userId })).rejects.toThrow();
    await w.t.run((ctx) => ctx.db.patch(w.writer.userId, { deletedAt: Date.now() }));
    await expect(w.me.t.mutation(api.follows.toggle, { userId: w.writer.userId })).rejects.toThrow();
    await w.t.run((ctx) => ctx.db.delete(w.other.userId));
    await expect(w.me.t.mutation(api.follows.toggle, { userId: w.other.userId })).rejects.toThrow();
    expect(await w.rows()).toEqual([]);
  });

  test("signed-out callers cannot follow", async () => {
    const w = await setup();
    await expect(w.t.mutation(api.follows.toggle, { userId: w.writer.userId })).rejects.toThrow();
    expect(await w.rows()).toEqual([]);
  });

  test("the followed writer is notified once while unread; after reading, a new follow rings again", async () => {
    const w = await setup();
    const toggle = () => w.me.t.mutation(api.follows.toggle, { userId: w.writer.userId });
    await toggle();
    expect(await w.unread(w.writer.userId)).toMatchObject([{ kind: "follow", actorId: w.me.userId, read: false }]);
    await toggle();
    await toggle();
    expect(await w.unread(w.writer.userId)).toHaveLength(1);
    await w.writer.t.mutation(api.notifications.markAllRead, {});
    await toggle();
    await toggle();
    expect(await w.unread(w.writer.userId)).toHaveLength(2);
  });

  test("unfollowing tells nobody anything", async () => {
    const w = await setup();
    await w.follow(w.me.userId, w.writer.userId);
    await w.me.t.mutation(api.follows.toggle, { userId: w.writer.userId });
    expect(await w.unread(w.writer.userId)).toEqual([]);
  });
});

describe("follows.status", () => {
  test("counts and flags for me, for the writer and for strangers", async () => {
    const w = await setup();
    await w.follow(w.me.userId, w.writer.userId);
    await w.follow(w.other.userId, w.writer.userId);
    await w.follow(w.writer.userId, w.other.userId);
    expect(await w.me.t.query(api.follows.status, { userId: w.writer.userId })).toEqual({
      isMe: false, signedIn: true, following: true, followers: 2, followingCount: 1, capped: false,
    });
    expect(await w.writer.t.query(api.follows.status, { userId: w.writer.userId })).toEqual({
      isMe: true, signedIn: true, following: false, followers: 2, followingCount: 1, capped: false,
    });
    expect(await w.other.t.query(api.follows.status, { userId: w.me.userId })).toMatchObject({ following: false, followers: 0, followingCount: 1 });
  });

  test("signed-out callers see counts but are neither following nor signed in", async () => {
    const w = await setup();
    await w.follow(w.me.userId, w.writer.userId);
    expect(await w.t.query(api.follows.status, { userId: w.writer.userId })).toEqual({
      isMe: false, signedIn: false, following: false, followers: 1, followingCount: 0, capped: false,
    });
  });

  test("the count stops at 1000 and says so", async () => {
    const w = await setup();
    await w.t.run(async (ctx) => {
      for (let i = 0; i < 1001; i++) {
        const followerId = await ctx.db.insert("users", { xp: 0, level: 1 });
        await ctx.db.insert("follows", { followerId, followeeId: w.writer.userId, createdAt: i });
      }
    });
    const status = await w.me.t.query(api.follows.status, { userId: w.writer.userId });
    expect(status.followers).toBe(1000);
    expect(status.capped).toBe(true);
  });

  test("an unfollow shows in the counts immediately", async () => {
    const w = await setup();
    await w.me.t.mutation(api.follows.toggle, { userId: w.writer.userId });
    await w.me.t.mutation(api.follows.toggle, { userId: w.writer.userId });
    expect(await w.me.t.query(api.follows.status, { userId: w.writer.userId })).toMatchObject({ following: false, followers: 0 });
    expect(await w.me.t.query(api.follows.status, { userId: w.me.userId })).toMatchObject({ isMe: true, followingCount: 0 });
  });
});

describe("follows.feed", () => {
  test("signed-out callers get null; someone following nobody gets an empty feed", async () => {
    const w = await setup();
    expect(await w.t.query(api.follows.feed, {})).toBeNull();
    expect(await w.me.t.query(api.follows.feed, {})).toEqual({ following: 0, items: [] });
  });

  test("lists published chapters of followed writers in open writings, newest first, with their details", async () => {
    const w = await setup();
    const open = await w.book(w.writer.userId, { title: "Açık", adult: true });
    const adultOnly = await w.book(w.other.userId, { title: "Başka", smut: true });
    const oldest = await w.chapter(open, w.writer.userId, { title: "Eski", createdAt: 100, words: 7 });
    const announced = await w.chapter(open, w.writer.userId, { title: "Duyurulan", createdAt: 50, announcedAt: 300 });
    const middle = await w.chapter(adultOnly, w.other.userId, { title: "Orta", createdAt: 200 });
    await w.follow(w.me.userId, w.writer.userId);
    await w.follow(w.me.userId, w.other.userId);
    const feed = await w.me.t.query(api.follows.feed, {});
    expect(feed?.following).toBe(2);
    expect(feed?.items.map((i) => i._id)).toEqual([announced, middle, oldest]);
    expect(feed?.items[2]).toMatchObject({
      title: "Eski", words: 7, at: 100, authorId: w.writer.userId, authorName: "yazar", bookId: open,
      bookTitle: "Açık", bookAdult: true, coverStorageId: null, isBranch: false,
    });
    expect(feed?.items[1]).toMatchObject({ authorName: "diger", bookAdult: true });
  });

  test("leaves out drafts, private writings, trashed writings, vanished writings and unfollowed writers", async () => {
    const w = await setup();
    const open = await w.book(w.writer.userId);
    const priv = await w.book(w.writer.userId, { visibility: "private" });
    const gone = await w.book(w.writer.userId);
    const strangerBook = await w.book(w.other.userId);
    const shown = await w.chapter(open, w.writer.userId, { title: "Görünür" });
    await w.chapter(open, w.writer.userId, { title: "Taslak", status: "draft" });
    await w.chapter(priv, w.writer.userId, { title: "Özel" });
    await w.chapter(gone, w.writer.userId, { title: "Kayıp" });
    await w.chapter(strangerBook, w.other.userId, { title: "Takip dışı" });
    await w.t.run((ctx) => ctx.db.delete(gone));
    await w.follow(w.me.userId, w.writer.userId);
    expect((await w.me.t.query(api.follows.feed, {}))?.items.map((i) => i._id)).toEqual([shown]);
    // A writing sent to the trash turns private and drops out.
    await w.t.run((ctx) => ctx.db.patch(open, { visibility: "private", trashedAt: Date.now() }));
    expect((await w.me.t.query(api.follows.feed, {}))?.items).toEqual([]);
  });

  test("a followed writer's branch in someone else's writing is flagged as a branch", async () => {
    const w = await setup();
    const theirs = await w.book(w.other.userId, { title: "Ortak" });
    const own = await w.book(w.writer.userId);
    const branch = await w.chapter(theirs, w.writer.userId, { createdAt: 20 });
    const main = await w.chapter(own, w.writer.userId, { createdAt: 10 });
    await w.follow(w.me.userId, w.writer.userId);
    const items = (await w.me.t.query(api.follows.feed, {}))!.items;
    expect(items.map((i) => [i._id, i.isBranch])).toEqual([[branch, true], [main, false]]);
  });

  test("a classic's author name beats a username; a writer without a name has none", async () => {
    const w = await setup();
    const classic = await w.t.run((ctx) => ctx.db.insert("users", { xp: 0, level: 1, classicAuthor: "Tolstoy" }));
    const nameless = await w.t.run((ctx) => ctx.db.insert("users", { xp: 0, level: 1 }));
    const b1 = await w.book(classic);
    const b2 = await w.book(nameless);
    await w.chapter(b1, classic, { createdAt: 2 });
    await w.chapter(b2, nameless, { createdAt: 1 });
    await w.follow(w.me.userId, classic);
    await w.follow(w.me.userId, nameless);
    const items = (await w.me.t.query(api.follows.feed, {}))!.items;
    expect(items.map((i) => i.authorName)).toEqual(["Tolstoy", null]);
  });

  test("the chapter's words are counted from its text when none are stored", async () => {
    const w = await setup();
    const b = await w.book(w.writer.userId);
    await w.chapter(b, w.writer.userId, { content: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "bir iki üç" }] }] }) });
    await w.follow(w.me.userId, w.writer.userId);
    expect((await w.me.t.query(api.follows.feed, {}))?.items[0].words).toBe(3);
  });

  test("takes at most the 15 newest chapters per writer and 40 items overall", async () => {
    const w = await setup();
    const b = await w.book(w.writer.userId);
    const ids: Id<"chapters">[] = [];
    for (let i = 0; i < 20; i++) ids.push(await w.chapter(b, w.writer.userId, { title: `Bölüm ${i}`, createdAt: 1000 + i }));
    await w.follow(w.me.userId, w.writer.userId);
    let feed = await w.me.t.query(api.follows.feed, {});
    expect(feed?.items).toHaveLength(15);
    expect(feed?.items[0]._id).toBe(ids[19]);
    expect(feed?.items[14]._id).toBe(ids[5]);

    // Four more writers with 15 chapters each: 75 candidates, 40 shown, newest first.
    for (let n = 0; n < 4; n++) {
      const author = await w.t.run((ctx) => ctx.db.insert("users", { xp: 0, level: 1 }));
      const book = await w.book(author);
      for (let i = 0; i < 15; i++) await w.chapter(book, author, { createdAt: 2000 + n * 100 + i });
      await w.follow(w.me.userId, author);
    }
    feed = await w.me.t.query(api.follows.feed, {});
    expect(feed?.following).toBe(5);
    expect(feed?.items).toHaveLength(40);
    const times = feed!.items.map((i) => i.at);
    expect(times).toEqual([...times].sort((p, q) => q - p));
    // None of the older original chapters (≤1019) make the cut.
    expect(Math.min(...times)).toBeGreaterThan(1019);
  });

  test("two readers see only their own follows", async () => {
    const w = await setup();
    const a = await w.book(w.writer.userId);
    const b = await w.book(w.other.userId);
    const ca = await w.chapter(a, w.writer.userId);
    const cb = await w.chapter(b, w.other.userId);
    await w.follow(w.me.userId, w.writer.userId);
    await w.follow(w.writer.userId, w.other.userId);
    expect((await w.me.t.query(api.follows.feed, {}))?.items.map((i) => i._id)).toEqual([ca]);
    expect((await w.writer.t.query(api.follows.feed, {}))?.items.map((i) => i._id)).toEqual([cb]);
  });
});

describe("follows.myFollowing", () => {
  test("signed-out callers get an empty list", async () => {
    const w = await setup();
    await w.follow(w.me.userId, w.writer.userId);
    expect(await w.t.query(api.follows.myFollowing, {})).toEqual([]);
  });

  test("lists whom I follow in the order followed, with names and avatars; unfollowing removes", async () => {
    const w = await setup();
    const avatar = await w.t.run((ctx) => ctx.storage.store(new Blob(["x"], { type: "image/png" })));
    await w.t.run((ctx) => ctx.db.patch(w.writer.userId, { avatarStorageId: avatar }));
    const classic = await w.t.run((ctx) => ctx.db.insert("users", { xp: 0, level: 1, classicAuthor: "Tolstoy" }));
    await w.me.t.mutation(api.follows.toggle, { userId: w.writer.userId });
    await w.me.t.mutation(api.follows.toggle, { userId: classic });
    await w.me.t.mutation(api.follows.toggle, { userId: w.other.userId });
    expect(await w.me.t.query(api.follows.myFollowing, {})).toEqual([
      { _id: w.writer.userId, name: "yazar", avatarStorageId: avatar },
      { _id: classic, name: "Tolstoy", avatarStorageId: null },
      { _id: w.other.userId, name: "diger", avatarStorageId: null },
    ]);
    await w.me.t.mutation(api.follows.toggle, { userId: classic });
    expect((await w.me.t.query(api.follows.myFollowing, {})).map((f) => f._id)).toEqual([w.writer.userId, w.other.userId]);
    // Others' follows are not mine.
    expect(await w.other.t.query(api.follows.myFollowing, {})).toEqual([]);
  });

  test("deleted and vanished accounts are skipped", async () => {
    const w = await setup();
    await w.follow(w.me.userId, w.writer.userId);
    await w.follow(w.me.userId, w.other.userId);
    await w.t.run((ctx) => ctx.db.patch(w.writer.userId, { deletedAt: Date.now() }));
    expect((await w.me.t.query(api.follows.myFollowing, {})).map((f) => f._id)).toEqual([w.other.userId]);
    await w.t.run((ctx) => ctx.db.delete(w.other.userId));
    expect(await w.me.t.query(api.follows.myFollowing, {})).toEqual([]);
  });
});

describe("follows.writingBoard", () => {
  const OFFSET = 180;
  const days = () => {
    const today = dayKey(Date.now(), OFFSET);
    return { today, yesterday: previousDay(today), longAgo: previousDay(previousDay(previousDay(previousDay(previousDay(previousDay(previousDay(today))))))) };
  };
  const wrote = (w: Awaited<ReturnType<typeof setup>>, userId: Id<"users">, day: string, wordsWritten: number) =>
    w.t.run((ctx) => ctx.db.insert("dailyActivity", { userId, day, wordsWritten, secondsRead: 0 }));

  test("signed out gets nothing", async () => {
    const w = await setup();
    expect(await w.t.query(api.follows.writingBoard, {})).toBeNull();
  });

  test("shows yesterday, today and the week for me and the writers I follow, most this week first", async () => {
    const w = await setup();
    const { today, yesterday, longAgo } = days();
    await w.follow(w.me.userId, w.writer.userId);
    await w.follow(w.me.userId, w.other.userId);
    await wrote(w, w.me.userId, yesterday, 400);
    await wrote(w, w.writer.userId, yesterday, 1000);
    await wrote(w, w.writer.userId, today, 250);
    await wrote(w, w.other.userId, yesterday, 3000);
    await wrote(w, w.other.userId, longAgo, 9999);
    const board = await w.me.t.query(api.follows.writingBoard, {});
    expect(board?.me).toMatchObject({ today: 0, yesterday: 400, week: 400 });
    expect(board?.people.map((p) => [p.name, p.yesterday, p.today, p.week])).toEqual([
      ["diger", 3000, 0, 3000],
      ["yazar", 1000, 250, 1250],
    ]);
    expect(board?.sharing).toBe(true);
  });

  test("people I do not follow are not on it", async () => {
    const w = await setup();
    const { yesterday } = days();
    await wrote(w, w.writer.userId, yesterday, 500);
    expect((await w.me.t.query(api.follows.writingBoard, {}))?.people).toEqual([]);
  });

  test("a writer who turned sharing off is left out; I can turn mine off and on", async () => {
    const w = await setup();
    const { yesterday } = days();
    await w.follow(w.me.userId, w.writer.userId);
    await wrote(w, w.writer.userId, yesterday, 500);
    await w.writer.t.mutation(api.goals.setShareWriting, { share: false });
    expect((await w.me.t.query(api.follows.writingBoard, {}))?.people).toEqual([]);
    await w.writer.t.mutation(api.goals.setShareWriting, { share: true });
    expect((await w.me.t.query(api.follows.writingBoard, {}))?.people).toHaveLength(1);
    await w.me.t.mutation(api.goals.setShareWriting, { share: false });
    expect((await w.me.t.query(api.follows.writingBoard, {}))?.sharing).toBe(false);
  });

  test("a day of cuts counts as zero, never negative", async () => {
    const w = await setup();
    const { yesterday } = days();
    await w.follow(w.me.userId, w.writer.userId);
    await wrote(w, w.writer.userId, yesterday, -300);
    expect((await w.me.t.query(api.follows.writingBoard, {}))?.people[0]).toMatchObject({ yesterday: 0, week: 0 });
  });
});
