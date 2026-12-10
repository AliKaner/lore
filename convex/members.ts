import { mutation, query, type QueryCtx } from "./lib/functions";
import { v } from "convex/values";
import { dropInviteNotes, notify } from "./notifications";
import { components } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { requireUserId } from "./users";
import { canWriteBook, isMember, optionalUserId, viewableBook } from "./access";
import { contentMarks } from "./contentFlags";
import { rateLimiter } from "./rateLimit";

// Co-authors: people the owner invites by username. Once they accept they see
// the writing even when it's private, write chapters in it, plan on its
// corkboard and suggest changes to its chapters. Until then the row is a
// "pending" invitation that gives no rights at all (see isMember in
// access.ts); it lapses after INVITE_DAYS. Only the owner invites, cancels
// or removes; the invitee accepts or declines; a co-author may leave.

const MAX_MEMBERS = 20;
const INVITE_DAYS = 30;
const INVITE_MS = INVITE_DAYS * 24 * 60 * 60 * 1000;

// An accepted co-author, or an invitation not yet lapsed.
const isLive = (row: Doc<"bookMembers">, now: number) => row.status !== "pending" || now - row.addedAt < INVITE_MS;

async function usernameOf(ctx: QueryCtx, userId: Id<"users">) {
  return (await ctx.runQuery(components.authUsername.public.getUsername, { userId })) as string | null;
}

async function memberRow(ctx: QueryCtx, bookId: Id<"books">, userId: Id<"users">) {
  return await ctx.db
    .query("bookMembers")
    .withIndex("by_book_and_user", (q) => q.eq("bookId", bookId).eq("userId", userId))
    .unique();
}

// The owner sees who is invited and who accepted; a co-author sees only
// those who accepted.
export const list = query({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    const viewerId = await optionalUserId(ctx);
    const book = await ctx.db.get(args.bookId);
    if (!book || !(await canWriteBook(ctx, book, viewerId))) return null;
    const viewerIsOwner = book.ownerId === viewerId;
    const now = Date.now();
    const rows = (
      await ctx.db
        .query("bookMembers")
        .withIndex("by_book", (q) => q.eq("bookId", args.bookId))
        .take(MAX_MEMBERS)
    ).filter((row) => isLive(row, now) && (viewerIsOwner || row.status !== "pending"));
    const owner = { userId: book.ownerId, username: await usernameOf(ctx, book.ownerId), owner: true, pending: false };
    const members = await Promise.all(
      rows.map(async (row) => ({
        userId: row.userId,
        username: await usernameOf(ctx, row.userId),
        owner: false,
        pending: row.status === "pending",
      })),
    );
    return { people: [owner, ...members], viewerIsOwner };
  },
});

// Invites someone by username. Nothing is granted until they accept; asking
// again while the invitation stands changes nothing and rings nobody twice.
export const add = mutation({
  args: { bookId: v.id("books"), username: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const book = await ctx.db.get(args.bookId);
    if (!book || book.ownerId !== userId) throw new Error("Ortak yazarları yalnızca yazının sahibi ekler.");
    if (!(await rateLimiter.limit(ctx, "memberAdd", { key: userId })).ok) {
      throw new Error("Çok fazla ortak yazar ekledin, birazdan tekrar dene.");
    }
    const name = args.username.trim().replace(/^@/u, "");
    if (!name) throw new Error("Bir kullanıcı adı yaz.");
    const memberId = (await ctx.runQuery(components.authUsername.public.getUserIdByUsername, {
      username: name,
    })) as Id<"users"> | null;
    if (memberId === null) throw new Error("Bu kullanıcı adıyla kimse yok.");
    if (memberId === book.ownerId) throw new Error("Sen zaten bu yazının sahibisin.");
    const now = Date.now();
    const existing = await memberRow(ctx, book._id, memberId);
    if (existing) {
      if (isLive(existing, now)) return null;
      // A lapsed invitation makes way for a fresh one.
      await ctx.db.delete(existing._id);
    }
    const rows = await ctx.db
      .query("bookMembers")
      .withIndex("by_book", (q) => q.eq("bookId", book._id))
      .take(MAX_MEMBERS);
    if (rows.filter((row) => isLive(row, now)).length >= MAX_MEMBERS) {
      throw new Error("Bir yazının en fazla 20 ortak yazarı olabilir.");
    }
    // Inviting the same person over and over (after declines) is pestering.
    if (!(await rateLimiter.limit(ctx, "memberReinvite", { key: `${userId}:${memberId}` })).ok) {
      throw new Error("Bu kişiyi çok sık davet ettin, daha sonra tekrar dene.");
    }
    await ctx.db.insert("bookMembers", { bookId: book._id, userId: memberId, addedAt: now, status: "pending" });
    await notify(ctx, { userId: memberId, kind: "invite", actorId: userId, bookId: book._id });
    return null;
  },
});

// The owner takes a co-author out or cancels an invitation; anyone may take
// themselves out (leave, or turn an invitation down).
export const remove = mutation({
  args: { bookId: v.id("books"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const viewerId = await requireUserId(ctx);
    const book = await ctx.db.get(args.bookId);
    if (!book) throw new Error("Yazı bulunamadı.");
    if (book.ownerId !== viewerId && args.userId !== viewerId) {
      throw new Error("Ortak yazarları yalnızca yazının sahibi çıkarır.");
    }
    const row = await memberRow(ctx, book._id, args.userId);
    if (row) {
      await ctx.db.delete(row._id);
      await dropInviteNotes(ctx, args.userId, book._id);
    }
    return null;
  },
});

// Invitations waiting for the viewer, newest first.
export const invitations = query({
  args: {},
  handler: async (ctx) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return [];
    const now = Date.now();
    const rows = (
      await ctx.db
        .query("bookMembers")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .order("desc")
        .take(100)
    ).filter((row) => row.status === "pending" && isLive(row, now));
    const out = [];
    for (const row of rows) {
      const book = await ctx.db.get(row.bookId);
      if (!book || book.trashedAt !== undefined) continue;
      out.push({
        bookId: book._id,
        title: book.title,
        kind: book.kind ?? "book",
        ...contentMarks(book),
        ownerName: await usernameOf(ctx, book.ownerId),
        invitedAt: row.addedAt,
        expiresAt: row.addedAt + INVITE_MS,
      });
    }
    return out;
  },
});

export const accept = mutation({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const book = await ctx.db.get(args.bookId);
    const row = await memberRow(ctx, args.bookId, userId);
    if (!book || book.trashedAt !== undefined || !row || row.status !== "pending") {
      throw new Error("Bu davet artık geçerli değil.");
    }
    if (!isLive(row, Date.now())) throw new Error("Bu davetin süresi dolmuş.");
    await ctx.db.patch(row._id, { status: "accepted" });
    await dropInviteNotes(ctx, userId, args.bookId);
    return null;
  },
});

export const decline = mutation({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const row = await memberRow(ctx, args.bookId, userId);
    if (!row || row.status !== "pending") throw new Error("Bu davet artık geçerli değil.");
    await ctx.db.delete(row._id);
    await dropInviteNotes(ctx, userId, args.bookId);
    return null;
  },
});

// Writings someone writes in with others, for their desk.
export const sharedWithMe = query({
  args: {},
  handler: async (ctx) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return [];
    const rows = await ctx.db
      .query("bookMembers")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .take(100);
    const books = await Promise.all(rows.filter((row) => row.status !== "pending").map((row) => ctx.db.get(row.bookId)));
    return await Promise.all(
      books
        .filter((b) => b !== null && b.trashedAt === undefined)
        .map((b) => b!)
        .map(async (book) => ({
          _id: book._id,
          title: book.title,
          kind: book.kind ?? "book",
          ...contentMarks(book),
          rootChapterId: book.rootChapterId ?? null,
          coverStorageId: book.coverStorageId ?? null,
          ownerName: await usernameOf(ctx, book.ownerId),
          lastEditedAt: book.lastEditedAt ?? null,
        })),
    );
  },
});

// The viewer's part in a writing: its owner, a co-author, or neither.
export const myRole = query({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    const userId = await optionalUserId(ctx);
    const book = await ctx.db.get(args.bookId);
    if (!book || userId === null) return null;
    if (book.ownerId === userId) return "owner" as const;
    return (await isMember(ctx, book._id, userId)) ? ("coauthor" as const) : null;
  },
});

// Who wrote the chapters of a writing, by user id, for its story map.
export const chapterAuthors = query({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    const viewerId = await optionalUserId(ctx);
    if ((await viewableBook(ctx, args.bookId, viewerId)) === null) return {};
    const chapters = await ctx.db
      .query("chapters")
      .withIndex("by_book", (q) => q.eq("bookId", args.bookId))
      .take(500);
    const ids = [...new Set(chapters.map((c) => c.authorId))].slice(0, 100);
    const names: Record<string, string | null> = {};
    for (const id of ids) names[id] = await usernameOf(ctx, id);
    return names;
  },
});
