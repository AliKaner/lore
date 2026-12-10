import { mutation, query } from "./lib/functions";
import { v } from "convex/values";
import { levelForXp, requireUserId } from "./users";
import type { Id } from "./_generated/dataModel";
import { canViewChapter, optionalUserId, publicBook, viewableBook } from "./access";
import { bumpPopularity } from "./popularity";

const XP_PER_CHAPTER = 10;

export const markChapterRead = mutation({
  args: { chapterId: v.id("chapters") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter || !(await canViewChapter(ctx, chapter, userId))) {
      throw new Error("Bölüm bulunamadı.");
    }

    const existing = await ctx.db
      .query("chapterReads")
      .withIndex("by_user_and_chapter", (q) =>
        q.eq("userId", userId).eq("chapterId", args.chapterId),
      )
      .unique();
    if (existing) return null;

    await ctx.db.insert("chapterReads", {
      userId,
      bookId: chapter.bookId,
      chapterId: args.chapterId,
      createdAt: Date.now(),
    });
    await bumpPopularity(ctx, chapter.bookId);

    // Points are for reading what someone else wrote.
    const user = chapter.authorId === userId ? null : await ctx.db.get(userId);
    if (user) {
      const xp = user.xp + XP_PER_CHAPTER;
      await ctx.db.patch(userId, { xp, level: levelForXp(xp) });
    }
    return null;
  },
});

export const myLibrary = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const reads = await ctx.db
      .query("chapterReads")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .order("desc")
      .take(500);

    const perBook = new Map<
      Id<"books">,
      { bookId: Id<"books">; count: number; lastReadAt: number }
    >();
    for (const read of reads) {
      const key = read.bookId;
      const entry = perBook.get(key);
      if (entry) {
        entry.count += 1;
        entry.lastReadAt = Math.max(entry.lastReadAt, read.createdAt);
      } else {
        perBook.set(key, { bookId: read.bookId, count: 1, lastReadAt: read.createdAt });
      }
    }

    const results = await Promise.all(
      Array.from(perBook.values()).map(async (entry) => {
        // A writing that has since gone private or to the trash is no longer
        // theirs to see, even if they once read in it.
        const book = await viewableBook(ctx, entry.bookId, userId);
        return book ? { book: publicBook(book), chaptersRead: entry.count, lastReadAt: entry.lastReadAt } : null;
      }),
    );
    return results
      .filter((r) => r !== null)
      .sort((a, b) => b.lastReadAt - a.lastReadAt);
  },
});

// Which chapters of a writing the viewer has read, for the contents list
// and "continue reading".
export const readInBook = query({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return [];
    const rows = await ctx.db
      .query("chapterReads")
      .withIndex("by_user_and_book", (q) => q.eq("userId", userId).eq("bookId", args.bookId))
      .take(1000);
    return rows.map((row) => ({ chapterId: row.chapterId, at: row.createdAt }));
  },
});
