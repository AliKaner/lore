import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { requireUserId } from "./users";

const workLogKind = v.union(
  v.literal("work"),
  v.literal("meeting"),
  v.literal("said"),
  v.literal("done"),
  v.literal("help"),
  v.literal("learning"),
);

const entryValidator = v.object({
  _id: v.id("workLogEntries"),
  day: v.string(),
  kind: workLogKind,
  title: v.string(),
  body: v.string(),
  createdAt: v.number(),
  updatedAt: v.number(),
});

async function ownDiary(ctx: QueryCtx | MutationCtx, bookId: Id<"books">, userId: Id<"users">) {
  const book = await ctx.db.get(bookId);
  if (!book || book.ownerId !== userId || book.kind !== "diary") throw new Error("Bu yazı bir iş günlüğü değil.");
  return book;
}

export const list = query({
  args: { bookId: v.id("books") },
  returns: v.array(entryValidator),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    await ownDiary(ctx, args.bookId, userId);
    const rows = await ctx.db
      .query("workLogEntries")
      .withIndex("by_book_and_day", (q) => q.eq("bookId", args.bookId))
      .order("desc")
      .take(500);
    return rows.map(({ _id, day, kind, title, body, createdAt, updatedAt }) => ({
      _id,
      day,
      kind,
      title,
      body,
      createdAt,
      updatedAt,
    }));
  },
});

export const create = mutation({
  args: {
    bookId: v.id("books"),
    day: v.string(),
    kind: workLogKind,
    title: v.string(),
    body: v.string(),
  },
  returns: v.id("workLogEntries"),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    await ownDiary(ctx, args.bookId, userId);
    const title = args.title.trim().slice(0, 160);
    const body = args.body.trim().slice(0, 10_000);
    if (!title && !body) throw new Error("İş günlüğü kaydı boş olamaz.");
    const now = Date.now();
    return await ctx.db.insert("workLogEntries", {
      bookId: args.bookId,
      ownerId: userId,
      day: args.day.slice(0, 10),
      kind: args.kind,
      title: title || "Kısa not",
      body,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = mutation({
  args: {
    entryId: v.id("workLogEntries"),
    day: v.string(),
    kind: workLogKind,
    title: v.string(),
    body: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const entry = await ctx.db.get(args.entryId);
    if (!entry || entry.ownerId !== userId) throw new Error("Bu kaydı düzenleyemezsin.");
    const title = args.title.trim().slice(0, 160);
    const body = args.body.trim().slice(0, 10_000);
    if (!title && !body) throw new Error("İş günlüğü kaydı boş olamaz.");
    await ctx.db.patch(args.entryId, {
      day: args.day.slice(0, 10),
      kind: args.kind,
      title: title || "Kısa not",
      body,
      updatedAt: Date.now(),
    });
    return null;
  },
});

export const remove = mutation({
  args: { entryId: v.id("workLogEntries") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const entry = await ctx.db.get(args.entryId);
    if (!entry || entry.ownerId !== userId) throw new Error("Bu kaydı silemezsin.");
    await ctx.db.delete(args.entryId);
    return null;
  },
});
