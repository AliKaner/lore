import { internalMutation, mutation, query, type MutationCtx } from "./lib/functions";
import { v } from "convex/values";
import { components, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { optionalUserId } from "./access";
import { requireUserId } from "./users";
import type { NotificationKind } from "./notificationKinds";

// What reaches a writer when someone else does something with their work:
// a branch on their chapter, a comment, a proposed change, an invitation to
// co-write, a new follower, a new chapter by someone they follow.


const LIST = 40;
// A fan-out reads each follower's unread rows, so its batches stay small.
const FANOUT_BATCH = 50;
// Past this many unread a writer isn't told of more; reading them makes room.
const MAX_UNREAD = 200;
// Kinds whose chapter differs with every event: one unread row per actor and
// writing stands for all of them and points at the latest.
const ROLLING: NotificationKind[] = ["branch", "newChapter"];

export async function notify(
  ctx: MutationCtx,
  n: {
    userId: Id<"users">;
    kind: NotificationKind;
    actorId: Id<"users">;
    bookId?: Id<"books">;
    chapterId?: Id<"chapters">;
    groupId?: Id<"readingGroups">;
  },
) {
  // Nobody is told about their own doing.
  if (n.userId === n.actorId) return;
  // The same thing done again while still unread (a follow undone and done
  // again, a second comment on one chapter) doesn't ring twice, and a
  // writer's unread list can't grow without end.
  const unread = await ctx.db
    .query("notifications")
    .withIndex("by_user_and_read", (q) => q.eq("userId", n.userId).eq("read", false))
    .order("desc")
    .take(MAX_UNREAD);
  const rolling = ROLLING.includes(n.kind);
  const same = unread.find(
    (u) =>
      u.kind === n.kind &&
      u.actorId === n.actorId &&
      u.bookId === n.bookId &&
      u.groupId === n.groupId &&
      (rolling || u.chapterId === n.chapterId),
  );
  if (same) {
    if (rolling) await ctx.db.patch(same._id, { chapterId: n.chapterId, createdAt: Date.now() });
    return;
  }
  if (unread.length >= MAX_UNREAD) return;
  await ctx.db.insert("notifications", { ...n, read: false, createdAt: Date.now() });
}

// An invitation answered or cancelled no longer needs its bell entry.
export async function dropInviteNotes(ctx: MutationCtx, userId: Id<"users">, bookId: Id<"books">) {
  const rows = await ctx.db
    .query("notifications")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .order("desc")
    .take(MAX_UNREAD);
  for (const row of rows) if (row.kind === "invite" && row.bookId === bookId) await ctx.db.delete(row._id);
}

// A reading-group invitation answered or cancelled no longer needs its bell entry.
export async function dropGroupInviteNotes(ctx: MutationCtx, userId: Id<"users">, groupId: Id<"readingGroups">) {
  const rows = await ctx.db
    .query("notifications")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .order("desc")
    .take(MAX_UNREAD);
  for (const row of rows) if (row.kind === "groupInvite" && row.groupId === groupId) await ctx.db.delete(row._id);
}

// A chapter has just become readable: whoever it continues hears of it, the
// writing's owner too, and — for an open writing — everyone who follows its
// writer. Once per chapter, however often it goes back to draft and out again.
export async function announceChapter(ctx: MutationCtx, chapter: Doc<"chapters">) {
  if (chapter.status !== "published") return;
  // Out now, so no longer waiting for its time.
  if (chapter.publishAt !== undefined) await ctx.db.patch(chapter._id, { publishAt: undefined, publishOpensBook: undefined });
  if (chapter.announcedAt !== undefined) return;
  await ctx.db.patch(chapter._id, { announcedAt: Date.now() });
  const book = await ctx.db.get(chapter.bookId);
  if (!book) return;
  const told = new Set<Id<"users">>();
  if (chapter.parentChapterId) {
    const parent = await ctx.db.get(chapter.parentChapterId);
    if (parent && parent.authorId !== chapter.authorId) {
      told.add(parent.authorId);
      await notify(ctx, { userId: parent.authorId, kind: "branch", actorId: chapter.authorId, bookId: book._id, chapterId: chapter._id });
    }
  }
  if (book.ownerId !== chapter.authorId && !told.has(book.ownerId)) {
    told.add(book.ownerId);
    await notify(ctx, { userId: book.ownerId, kind: "branch", actorId: chapter.authorId, bookId: book._id, chapterId: chapter._id });
  }
  if (book.visibility === "public") {
    await ctx.scheduler.runAfter(0, internal.notifications.tellFollowers, {
      chapterId: chapter._id,
      cursor: null,
      skip: [...told],
    });
  }
}

export const tellFollowers = internalMutation({
  args: { chapterId: v.id("chapters"), cursor: v.union(v.string(), v.null()), skip: v.array(v.id("users")) },
  handler: async (ctx, args) => {
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter || chapter.status !== "published") return null;
    const page = await ctx.db
      .query("follows")
      .withIndex("by_followee", (q) => q.eq("followeeId", chapter.authorId))
      .paginate({ cursor: args.cursor, numItems: FANOUT_BATCH });
    for (const follow of page.page) {
      if (args.skip.includes(follow.followerId)) continue;
      await notify(ctx, {
        userId: follow.followerId,
        kind: "newChapter",
        actorId: chapter.authorId,
        bookId: chapter.bookId,
        chapterId: chapter._id,
      });
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.notifications.tellFollowers, { ...args, cursor: page.continueCursor });
    }
    return null;
  },
});

// The latest notifications, with the names and titles they need.
export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return [];
    const rows = await ctx.db
      .query("notifications")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .order("desc")
      .take(LIST);
    const names = new Map<Id<"users">, string | null>();
    const out = [];
    for (const row of rows) {
      if (!names.has(row.actorId)) {
        const actor = await ctx.db.get(row.actorId);
        names.set(
          row.actorId,
          actor?.classicAuthor ??
            ((await ctx.runQuery(components.authUsername.public.getUsername, { userId: row.actorId })) as string | null),
        );
      }
      const book = row.bookId ? await ctx.db.get(row.bookId) : null;
      const chapter = row.chapterId ? await ctx.db.get(row.chapterId) : null;
      const group = row.groupId ? await ctx.db.get(row.groupId) : null;
      // What it points at may have been deleted since.
      if ((row.bookId && !book) || (row.chapterId && !chapter) || (row.groupId && !group)) continue;
      out.push({
        _id: row._id,
        kind: row.kind,
        read: row.read,
        createdAt: row.createdAt,
        actorId: row.actorId,
        actorName: names.get(row.actorId) ?? null,
        bookId: row.bookId ?? null,
        bookTitle: book?.title ?? null,
        bookAdult: book?.adult === true || book?.smut === true,
        bookSmut: book?.smut === true,
        chapterId: row.chapterId ?? null,
        chapterTitle: chapter?.title ?? null,
        groupId: row.groupId ?? null,
        groupName: group?.name ?? null,
      });
    }
    return out.sort((a, b) => b.createdAt - a.createdAt);
  },
});

export const unreadCount = query({
  args: {},
  handler: async (ctx) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return 0;
    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_user_and_read", (q) => q.eq("userId", userId).eq("read", false))
      .take(100);
    return unread.length;
  },
});

export const markRead = mutation({
  args: { notificationId: v.id("notifications") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const row = await ctx.db.get(args.notificationId);
    if (row && row.userId === userId && !row.read) await ctx.db.patch(row._id, { read: true });
    return null;
  },
});

export const markAllRead = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_user_and_read", (q) => q.eq("userId", userId).eq("read", false))
      .take(200);
    for (const row of unread) await ctx.db.patch(row._id, { read: true });
    return null;
  },
});
