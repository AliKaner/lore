import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { requireUserId } from "./users";

// A book's own tags: freeform labels the writer gives it ("zaman yolculuğu",
// "düşman kardeşler"), searchable from the public shelf. One row per tag so
// a search can use an index instead of scanning every book's tag list.

const MAX_TAGS = 8;
const MAX_TAG_LENGTH = 24;
const MAX_MATCHES = 60;

function normalize(tag: string) {
  return tag.trim().toLocaleLowerCase("tr-TR").slice(0, MAX_TAG_LENGTH);
}

export const forBook = query({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("bookTags")
      .withIndex("by_book", (q) => q.eq("bookId", args.bookId))
      .take(MAX_TAGS);
    return rows.map((row) => row.tag);
  },
});

export const set = mutation({
  args: { bookId: v.id("books"), tags: v.array(v.string()) },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const book = await ctx.db.get(args.bookId);
    if (!book || book.ownerId !== userId) throw new Error("Bu kitabı düzenleyemezsin.");

    const normalized = Array.from(new Set(args.tags.map(normalize).filter((tag) => tag.length > 0))).slice(
      0,
      MAX_TAGS,
    );
    const existing = await ctx.db
      .query("bookTags")
      .withIndex("by_book", (q) => q.eq("bookId", args.bookId))
      .take(MAX_TAGS);
    for (const row of existing) await ctx.db.delete(row._id);
    for (const tag of normalized) await ctx.db.insert("bookTags", { bookId: args.bookId, tag });
    return null;
  },
});

// Public books carrying this tag, for the discover page's tag search.
export const searchPublic = query({
  args: { tag: v.string() },
  handler: async (ctx, args) => {
    const tag = normalize(args.tag);
    if (!tag) return [];
    const rows = await ctx.db
      .query("bookTags")
      .withIndex("by_tag", (q) => q.eq("tag", tag))
      .take(MAX_MATCHES);
    const books = await Promise.all(rows.map((row) => ctx.db.get(row.bookId)));
    return books
      .filter((book): book is NonNullable<typeof book> => book !== null)
      .filter((book) => book.visibility === "public" && book.trashedAt === undefined)
      .sort((a, b) => b.createdAt - a.createdAt);
  },
});
