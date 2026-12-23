import { mutation, query } from "./lib/functions";
import { v } from "convex/values";
import { components } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { optionalUserId } from "./access";
import { requireUserId } from "./users";
import { notify } from "./notifications";
import { wordsIn } from "./versions";
import { READ_RESERVE_BYTES, takeBounded } from "./lib/bounded";
import { DEFAULT_TZ_OFFSET, dayKey, previousDay } from "./goals";

// Following a writer: their new chapters reach you as notifications and in
// the "Takip" feed.

const COUNT_CAP = 1000;

async function pair(ctx: { db: import("./lib/functions").QueryCtx["db"] }, followerId: Id<"users">, followeeId: Id<"users">) {
  return await ctx.db
    .query("follows")
    .withIndex("by_pair", (q) => q.eq("followerId", followerId).eq("followeeId", followeeId))
    .unique();
}

export const toggle = mutation({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const me = await requireUserId(ctx);
    if (me === args.userId) throw new Error("Kendini takip edemezsin.");
    const target = await ctx.db.get(args.userId);
    if (!target || target.deletedAt !== undefined) throw new Error("Yazar bulunamadı.");
    const existing = await pair(ctx, me, args.userId);
    if (existing) {
      await ctx.db.delete(existing._id);
      return { following: false };
    }
    await ctx.db.insert("follows", { followerId: me, followeeId: args.userId, createdAt: Date.now() });
    await notify(ctx, { userId: args.userId, kind: "follow", actorId: me });
    return { following: true };
  },
});

// Whether I follow them, and how many follow them / they follow.
export const status = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const me = await optionalUserId(ctx);
    const followers = await ctx.db
      .query("follows")
      .withIndex("by_followee", (q) => q.eq("followeeId", args.userId))
      .take(COUNT_CAP);
    const following = await ctx.db
      .query("follows")
      .withIndex("by_follower", (q) => q.eq("followerId", args.userId))
      .take(COUNT_CAP);
    return {
      isMe: me === args.userId,
      signedIn: me !== null,
      following: me !== null && me !== args.userId && (await pair(ctx, me, args.userId)) !== null,
      followers: followers.length,
      followingCount: following.length,
      capped: followers.length === COUNT_CAP,
    };
  },
});

// New chapters in open writings by the writers I follow, newest first.
export const feed = query({
  args: {},
  handler: async (ctx) => {
    const me = await optionalUserId(ctx);
    if (me === null) return null;
    const follows = await ctx.db
      .query("follows")
      .withIndex("by_follower", (q) => q.eq("followerId", me))
      .take(200);
    const books = new Map<Id<"books">, Doc<"books"> | null>();
    const found: { chapter: Doc<"chapters">; book: Doc<"books">; at: number }[] = [];
    for (const follow of follows) {
      // Chapters come with their whole text: stop before the read budget is gone.
      if ((await ctx.meta.getTransactionMetrics()).bytesRead.remaining < READ_RESERVE_BYTES) break;
      const { rows: recent } = await takeBounded(
        ctx,
        ctx.db
          .query("chapters")
          .withIndex("by_author_and_status", (q) => q.eq("authorId", follow.followeeId).eq("status", "published"))
          .order("desc"),
        15,
      );
      for (const chapter of recent) {
        if (!books.has(chapter.bookId)) books.set(chapter.bookId, await ctx.db.get(chapter.bookId));
        const book = books.get(chapter.bookId);
        if (!book || book.visibility !== "public") continue;
        found.push({ chapter, book, at: chapter.announcedAt ?? chapter.createdAt });
      }
    }
    found.sort((a, b) => b.at - a.at);
    const names = new Map<Id<"users">, string | null>();
    const items = [];
    for (const { chapter, book, at } of found.slice(0, 40)) {
      if (!names.has(chapter.authorId)) {
        const author = await ctx.db.get(chapter.authorId);
        names.set(
          chapter.authorId,
          author?.classicAuthor ??
            ((await ctx.runQuery(components.authUsername.public.getUsername, { userId: chapter.authorId })) as string | null),
        );
      }
      items.push({
        _id: chapter._id,
        title: chapter.title,
        words: chapter.words ?? wordsIn(chapter.content),
        at,
        authorId: chapter.authorId,
        authorName: names.get(chapter.authorId) ?? null,
        bookId: book._id,
        bookTitle: book.title,
        bookAdult: book.adult === true || book.smut === true,
        bookSmut: book.smut === true,
        coverStorageId: book.coverStorageId ?? null,
        isBranch: chapter.authorId !== book.ownerId,
      });
    }
    return { following: follows.length, items };
  },
});

// The writers I follow, for the feed's side list.
export const myFollowing = query({
  args: {},
  handler: async (ctx) => {
    const me = await optionalUserId(ctx);
    if (me === null) return [];
    const follows = await ctx.db
      .query("follows")
      .withIndex("by_follower", (q) => q.eq("followerId", me))
      .take(200);
    const out = [];
    for (const follow of follows) {
      const user = await ctx.db.get(follow.followeeId);
      if (!user || user.deletedAt !== undefined) continue;
      const name =
        user.classicAuthor ??
        ((await ctx.runQuery(components.authUsername.public.getUsername, { userId: user._id })) as string | null);
      out.push({ _id: user._id, name, avatarStorageId: user.avatarStorageId ?? null });
    }
    return out;
  },
});

// How many words I and the writers I follow wrote yesterday, today and over
// the last seven days, for the "who wrote how much" board. Only counts, never
// text; a writer who turned sharing off (users.shareWriting) is not on it.
// Each person's days are their own (their time zone).
const BOARD_PEOPLE = 60;

async function wordsLately(ctx: { db: import("./lib/functions").QueryCtx["db"] }, user: Doc<"users">, now: number) {
  const today = dayKey(now, user.tzOffset ?? DEFAULT_TZ_OFFSET);
  const yesterday = previousDay(today);
  let weekStart = today;
  for (let i = 0; i < 6; i++) weekStart = previousDay(weekStart);
  const rows = await ctx.db
    .query("dailyActivity")
    .withIndex("by_user_and_day", (q) => q.eq("userId", user._id).gte("day", weekStart).lte("day", today))
    .take(8);
  const on = (day: string) => Math.max(0, rows.find((row) => row.day === day)?.wordsWritten ?? 0);
  return { today: on(today), yesterday: on(yesterday), week: rows.reduce((sum, row) => sum + Math.max(0, row.wordsWritten), 0) };
}

export const writingBoard = query({
  args: {},
  handler: async (ctx) => {
    const me = await optionalUserId(ctx);
    if (me === null) return null;
    const self = await ctx.db.get(me);
    if (!self) return null;
    const now = Date.now();
    const follows = await ctx.db
      .query("follows")
      .withIndex("by_follower", (q) => q.eq("followerId", me))
      .take(BOARD_PEOPLE);
    const people = [];
    for (const follow of follows) {
      const user = await ctx.db.get(follow.followeeId);
      if (!user || user.deletedAt !== undefined || user.classicAuthor !== undefined || user.shareWriting === false) continue;
      const name = (await ctx.runQuery(components.authUsername.public.getUsername, { userId: user._id })) as string | null;
      people.push({ _id: user._id, name, avatarStorageId: user.avatarStorageId ?? null, ...(await wordsLately(ctx, user, now)) });
    }
    people.sort((a, b) => b.week - a.week || b.yesterday - a.yesterday);
    return {
      following: follows.length,
      sharing: self.shareWriting !== false,
      me: { _id: self._id, avatarStorageId: self.avatarStorageId ?? null, ...(await wordsLately(ctx, self, now)) },
      people,
    };
  },
});
