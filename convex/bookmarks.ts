import { mutation, query } from "./lib/functions";
import { v } from "convex/values";
import { requireUserId } from "./users";
import { canViewChapter, optionalUserId } from "./access";
import { bookmarkStyleValidator } from "./bookmarkStyles";
import { markColorValidator } from "./markColors";
import { requirePlus } from "./plus";

const MAX_ANCHOR = 400;

// A reader's own bookmark in a chapter: not a note for anyone else, just
// where they chose to leave off. One per reader per chapter.
export const mine = query({
  args: { chapterId: v.id("chapters") },
  handler: async (ctx, args) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return null;
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter || !(await canViewChapter(ctx, chapter, userId))) return null;
    return await ctx.db
      .query("bookmarks")
      .withIndex("by_user_and_chapter", (q) => q.eq("userId", userId).eq("chapterId", args.chapterId))
      .unique();
  },
});

// Drop it wherever the reader clicked: replaces any earlier bookmark in
// this chapter, since there is only ever one.
export const set = mutation({
  args: { chapterId: v.id("chapters"), quote: v.string(), before: v.string(), style: v.optional(bookmarkStyleValidator), color: v.optional(markColorValidator) },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter || !(await canViewChapter(ctx, chapter, userId))) {
      throw new Error("Bölüm bulunamadı.");
    }
    // A colour of one's own is part of Plus; without one the look keeps its colour.
    if (args.color) await requirePlus(ctx, userId);
    const quote = args.quote.trim().slice(0, MAX_ANCHOR);
    if (!quote) throw new Error("Ayracı koyacağın bir yer seç.");
    const before = args.before.trim().slice(0, MAX_ANCHOR);
    const existing = await ctx.db
      .query("bookmarks")
      .withIndex("by_user_and_chapter", (q) => q.eq("userId", userId).eq("chapterId", args.chapterId))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, { quote, before, createdAt: Date.now(), color: args.color, ...(args.style ? { style: args.style } : {}) });
      return existing._id;
    }
    return await ctx.db.insert("bookmarks", {
      bookId: chapter.bookId,
      chapterId: args.chapterId,
      userId,
      quote,
      before,
      style: args.style,
      color: args.color,
      createdAt: Date.now(),
    });
  },
});

// Changes how an existing bookmark looks, leaving it where it is.
export const restyle = mutation({
  args: { chapterId: v.id("chapters"), style: bookmarkStyleValidator, color: v.optional(markColorValidator) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    if (args.color) await requirePlus(ctx, userId);
    const existing = await ctx.db
      .query("bookmarks")
      .withIndex("by_user_and_chapter", (q) => q.eq("userId", userId).eq("chapterId", args.chapterId))
      .unique();
    if (existing) await ctx.db.patch(existing._id, { style: args.style, color: args.color });
    return null;
  },
});

export const remove = mutation({
  args: { chapterId: v.id("chapters") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const existing = await ctx.db
      .query("bookmarks")
      .withIndex("by_user_and_chapter", (q) => q.eq("userId", userId).eq("chapterId", args.chapterId))
      .unique();
    if (existing) await ctx.db.delete(existing._id);
    return null;
  },
});
