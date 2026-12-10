import { mutation, query } from "./lib/functions";
import { v } from "convex/values";
import { requireUserId } from "./users";
import { optionalUserId, viewableBook, withAuthors } from "./access";
import { discoverSortValidator } from "./books";
import { genreValidator, writingKindValidator } from "./writingKinds";

// A book's own tags: freeform labels the writer gives it ("zaman yolculuğu",
// "düşman kardeşler"), searchable from the public shelf. One row per tag so
// a search can use an index instead of scanning every book's tag list.

const MAX_TAGS = 8;
const MAX_TAG_LENGTH = 24;
const MAX_MATCHES = 60;
const MAX_TAG_SCAN = 500;
const MAX_POPULAR_TAGS = 24;

function normalize(tag: string) {
  return tag.trim().toLocaleLowerCase("tr-TR").slice(0, MAX_TAG_LENGTH);
}

export const forBook = query({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    if ((await viewableBook(ctx, args.bookId, await optionalUserId(ctx))) === null) return [];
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

// The most-used tags among public books, for a browsable cloud next to the
// search box — otherwise a tag is only findable by already knowing it.
// Tallied from a bounded, recent slice of tag rows, not every one ever
// written, so this stays a cheap, approximate "what's trending" rather than
// an exact lifetime count.
export const popularTags = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("bookTags").order("desc").take(MAX_TAG_SCAN);
    const counts = new Map<string, number>();
    const visibility = new Map<string, boolean>();
    for (const row of rows) {
      const key = row.bookId;
      let visible = visibility.get(key);
      if (visible === undefined) {
        const book = await ctx.db.get(row.bookId);
        visible = !!book && book.visibility === "public" && book.trashedAt === undefined;
        visibility.set(key, visible);
      }
      if (!visible) continue;
      counts.set(row.tag, (counts.get(row.tag) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, MAX_POPULAR_TAGS);
  },
});

// Public books carrying this tag, for the discover page's tag search.
export const searchPublic = query({
  args: {
    tag: v.string(),
    // The same sort, kind and genre choices as the shelf itself (books.listPublic).
    sort: v.optional(discoverSortValidator),
    kind: v.optional(writingKindValidator),
    genre: v.optional(genreValidator),
  },
  handler: async (ctx, args) => {
    const tag = normalize(args.tag);
    if (!tag) return [];
    const sort = args.sort ?? "new";
    const rows = await ctx.db
      .query("bookTags")
      .withIndex("by_tag", (q) => q.eq("tag", tag))
      .take(MAX_MATCHES);
    const books = await Promise.all(rows.map((row) => ctx.db.get(row.bookId)));
    const found = books
      .filter((book): book is NonNullable<typeof book> => book !== null)
      .filter(
        (book) =>
          book.visibility === "public" &&
          book.trashedAt === undefined &&
          book.classic === undefined &&
          (args.kind === undefined || book.kind === args.kind) &&
          (args.genre === undefined || book.genre === args.genre) &&
          (sort !== "complete" || book.status === "complete") &&
          (sort !== "popular" || book.popScore !== undefined) &&
          (sort !== "rising" || book.trendScore !== undefined),
      )
      .sort((a, b) =>
        sort === "popular"
          ? b.popScore! - a.popScore!
          : sort === "rising"
            ? b.trendScore! - a.trendScore!
            : b.createdAt - a.createdAt,
      );
    return await withAuthors(ctx, found);
  },
});
