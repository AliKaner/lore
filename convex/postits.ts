import { mutation, query } from "./lib/functions";
import { v } from "convex/values";
import { requireUserId } from "./users";
import { canViewChapter, optionalUserId } from "./access";
import { isPlusColor, markColorValidator } from "./markColors";
import { requirePlus } from "./plus";

// A reader's own sticky notes on a passage: a colour, a short name, and
// optionally a few words — capped per reader across every writing, since
// unlike a bookmark or an underline there's no natural limit otherwise.

const MAX_ANCHOR = 400;
const MAX_NAME = 60;
const MAX_BODY = 600;
const MAX_PER_USER = 40;

export const forChapter = query({
  args: { chapterId: v.id("chapters") },
  handler: async (ctx, args) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return [];
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter || !(await canViewChapter(ctx, chapter, userId))) return [];
    return await ctx.db
      .query("postits")
      .withIndex("by_user_and_chapter", (q) => q.eq("userId", userId).eq("chapterId", args.chapterId))
      .take(MAX_PER_USER);
  },
});

export const add = mutation({
  args: {
    chapterId: v.id("chapters"),
    quote: v.string(),
    before: v.string(),
    color: markColorValidator,
    name: v.string(),
    body: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter || !(await canViewChapter(ctx, chapter, userId))) throw new Error("Bölüm bulunamadı.");
    const quote = args.quote.trim().slice(0, MAX_ANCHOR);
    if (!quote) throw new Error("Postiti koyacağın bir yer seç.");
    const name = args.name.trim().slice(0, MAX_NAME);
    if (!name) throw new Error("Postite bir ad ver.");
    if (isPlusColor(args.color)) await requirePlus(ctx, userId);
    const before = args.before.trim().slice(0, MAX_ANCHOR);
    const body = args.body?.trim().slice(0, MAX_BODY) || undefined;
    const existing = await ctx.db
      .query("postits")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .take(MAX_PER_USER + 1);
    if (existing.length >= MAX_PER_USER) throw new Error("Postitlerin doldu; yeni biri için önce birini kaldır.");
    return await ctx.db.insert("postits", {
      bookId: chapter.bookId,
      chapterId: args.chapterId,
      userId,
      quote,
      before,
      color: args.color,
      name,
      body,
      createdAt: Date.now(),
    });
  },
});

export const remove = mutation({
  args: { postitId: v.id("postits") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const row = await ctx.db.get(args.postitId);
    if (!row || row.userId !== userId) throw new Error("Bu postiti silemezsin.");
    await ctx.db.delete(args.postitId);
    return null;
  },
});

// Every post-it the reader has, newest first — findable on its own, or
// followed back to its book.
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return [];
    const rows = await ctx.db
      .query("postits")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .order("desc")
      .take(MAX_PER_USER);
    return await Promise.all(
      rows.map(async (row) => {
        const [book, chapter] = await Promise.all([ctx.db.get(row.bookId), ctx.db.get(row.chapterId)]);
        return {
          _id: row._id,
          quote: row.quote,
          color: row.color,
          name: row.name,
          body: row.body ?? null,
          createdAt: row.createdAt,
          bookId: row.bookId,
          chapterId: row.chapterId,
          bookTitle: book?.title ?? null,
          chapterTitle: chapter?.title ?? null,
        };
      }),
    );
  },
});
