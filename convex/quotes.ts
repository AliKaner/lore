import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { requireUserId } from "./users";
import { canViewChapter, optionalUserId } from "./access";

// A reader's saved excerpts ("Alıntılarım"): underlining a line while
// reading keeps it here, and the underline reappears next time. There is
// no body text, just the words — for that, see postits.ts.

const MAX_ANCHOR = 400;
const MAX_PER_CHAPTER = 200;

export const forChapter = query({
  args: { chapterId: v.id("chapters") },
  handler: async (ctx, args) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return [];
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter || !(await canViewChapter(ctx, chapter, userId))) return [];
    return await ctx.db
      .query("quotes")
      .withIndex("by_user_and_chapter", (q) => q.eq("userId", userId).eq("chapterId", args.chapterId))
      .take(MAX_PER_CHAPTER);
  },
});

export const add = mutation({
  args: { chapterId: v.id("chapters"), quote: v.string(), before: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter || !(await canViewChapter(ctx, chapter, userId))) throw new Error("Bölüm bulunamadı.");
    const quote = args.quote.trim().slice(0, MAX_ANCHOR);
    if (!quote) throw new Error("Altını çizecek bir yer seç.");
    const before = args.before.trim().slice(0, MAX_ANCHOR);
    const existing = await ctx.db
      .query("quotes")
      .withIndex("by_user_and_chapter", (q) => q.eq("userId", userId).eq("chapterId", args.chapterId))
      .take(MAX_PER_CHAPTER);
    if (existing.some((row) => row.quote === quote && row.before === before)) {
      throw new Error("Bu satırın altı zaten çizili.");
    }
    return await ctx.db.insert("quotes", {
      bookId: chapter.bookId,
      chapterId: args.chapterId,
      userId,
      quote,
      before,
      createdAt: Date.now(),
    });
  },
});

export const remove = mutation({
  args: { quoteId: v.id("quotes") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const row = await ctx.db.get(args.quoteId);
    if (!row || row.userId !== userId) throw new Error("Bu alıntıyı silemezsin.");
    await ctx.db.delete(args.quoteId);
    return null;
  },
});

// Every quote the reader has saved, newest first, for "Alıntılarım".
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return [];
    const rows = await ctx.db
      .query("quotes")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .order("desc")
      .take(300);
    return await Promise.all(
      rows.map(async (row) => {
        const [book, chapter] = await Promise.all([ctx.db.get(row.bookId), ctx.db.get(row.chapterId)]);
        return {
          _id: row._id,
          quote: row.quote,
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
