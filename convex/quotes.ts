import { mutation, query } from "./lib/functions";
import { v } from "convex/values";
import { requireUserId } from "./users";
import { canViewChapter, optionalUserId } from "./access";
import { LEGACY_QUOTE_COLOR, isPlusColor, markColorValidator } from "./markColors";
import { requirePlus } from "./plus";
import { isIndexableBook } from "./seo";
import { searchTextOf } from "./searchText";

// A reader's saved excerpts ("Alıntılarım"): underlining a line while
// reading keeps it here, and the underline reappears next time. There is
// no body text, just the words — for that, see postits.ts.

const MAX_ANCHOR = 400;
const MAX_PER_CHAPTER = 200;
const MAX_CHAPTER_READ = 800;
const MAX_POPULAR = 20;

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
  args: { chapterId: v.id("chapters"), quote: v.string(), before: v.string(), color: v.optional(markColorValidator) },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter || !(await canViewChapter(ctx, chapter, userId))) throw new Error("Bölüm bulunamadı.");
    const quote = args.quote.trim().slice(0, MAX_ANCHOR);
    if (!quote) throw new Error("Altını çizecek bir yer seç.");
    const before = args.before.trim().slice(0, MAX_ANCHOR);
    if (args.color && isPlusColor(args.color)) await requirePlus(ctx, userId);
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
      color: args.color,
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

export const recolor = mutation({
  args: { quoteId: v.id("quotes"), color: markColorValidator },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const row = await ctx.db.get(args.quoteId);
    if (!row || row.userId !== userId) throw new Error("Bu alıntıyı değiştiremezsin.");
    if (isPlusColor(args.color)) await requirePlus(ctx, userId);
    await ctx.db.patch(args.quoteId, { color: args.color });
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
          color: row.color ?? LEGACY_QUOTE_COLOR,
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

// Another reader's saved quotes, for their profile — only the ones whose
// chapter this viewer can still see, in case a writing went private or a
// branch was never published after the quote was saved.
export const forUser = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const viewerId = await optionalUserId(ctx);
    const rows = await ctx.db
      .query("quotes")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .order("desc")
      .take(300);
    const shaped = await Promise.all(
      rows.map(async (row) => {
        const chapter = await ctx.db.get(row.chapterId);
        if (!chapter || !(await canViewChapter(ctx, chapter, viewerId))) return null;
        const book = await ctx.db.get(row.bookId);
        // An excerpt from a +18 writing is its reader's own business: on
        // someone else's profile only the fact that it exists shows.
        const adult = book?.adult === true || book?.smut === true;
        const withheld = adult && viewerId !== args.userId;
        return {
          _id: row._id,
          quote: withheld ? null : row.quote,
          adult,
          smut: book?.smut === true,
          createdAt: row.createdAt,
          bookId: row.bookId,
          chapterId: row.chapterId,
          bookTitle: book?.title ?? null,
          chapterTitle: chapter.title,
        };
      }),
    );
    return shaped.filter((row) => row !== null);
  },
});

// The lines readers underline most in this chapter — everyone's, tallied
// together and never attributed to anyone by name. Shown on the chapter
// page itself alongside the reader's own underline.
export const popularForChapter = query({
  args: { chapterId: v.id("chapters") },
  handler: async (ctx, args) => {
    const viewerId = await optionalUserId(ctx);
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter || !(await canViewChapter(ctx, chapter, viewerId))) return [];
    const rows = await ctx.db
      .query("quotes")
      .withIndex("by_chapter", (q) => q.eq("chapterId", args.chapterId))
      .take(MAX_CHAPTER_READ);
    const counts = new Map<string, { quote: string; before: string; count: number }>();
    for (const row of rows) {
      const existing = counts.get(row.quote);
      if (existing) existing.count++;
      else counts.set(row.quote, { quote: row.quote, before: row.before, count: 1 });
    }
    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, MAX_POPULAR);
  },
});

// Makes a passage of an open writing a public permalink (/quote/<id>) and
// gives back its id. The passage must really be in the chapter — the page
// shows these words under the writing's name, so nobody may put their own
// there — and the writing must be one anyone may read (open, not in the
// trash, not +18). A passage that is already one of the reader's quotes is
// reused; a new one is kept in "Alıntılarım" like any other, and deleting it
// there ends the permalink.
export const share = mutation({
  args: { chapterId: v.id("chapters"), quote: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter || chapter.status !== "published" || !(await canViewChapter(ctx, chapter, userId))) {
      throw new Error("Bölüm bulunamadı.");
    }
    const book = await ctx.db.get(chapter.bookId);
    if (!book || !isIndexableBook(book)) throw new Error("Bu yazıdan alıntı paylaşılamaz.");
    const quote = args.quote.replace(/\s+/gu, " ").trim().slice(0, MAX_ANCHOR);
    if (!quote) throw new Error("Altını çizecek bir yer seç.");
    const existing = await ctx.db
      .query("quotes")
      .withIndex("by_user_and_chapter", (q) => q.eq("userId", userId).eq("chapterId", args.chapterId))
      .take(MAX_PER_CHAPTER);
    const saved = existing.find((row) => row.quote.replace(/\s+/gu, " ").trim() === quote);
    if (saved) {
      if (saved.sharedAt === undefined) await ctx.db.patch(saved._id, { sharedAt: Date.now() });
      return saved._id;
    }
    const text = (chapter.searchText ?? searchTextOf(chapter.content)).replace(/\s+/gu, " ");
    if (!text.includes(quote)) throw new Error("Bu alıntı bölümde bulunamadı.");
    if (existing.length >= MAX_PER_CHAPTER) throw new Error("Bu bölümde çok fazla alıntı var.");
    const now = Date.now();
    return await ctx.db.insert("quotes", {
      bookId: chapter.bookId,
      chapterId: args.chapterId,
      userId,
      quote,
      before: "",
      createdAt: now,
      sharedAt: now,
    });
  },
});
