import { v } from "convex/values";
import { paginationOptsValidator, type PaginationOptions } from "convex/server";
import { query, type QueryCtx } from "./lib/functions";
import type { Doc, Id } from "./_generated/dataModel";
import { MAX_BOOKS } from "./readingListLimits";

// What search engines may know about, and nothing else: the feeds for the
// sitemap (app/sitemap.ts) and the public quote page (/quote/<id>). These
// queries take no sign-in into account on purpose — a crawler has none — so
// each one lists only what is open to everybody: an open writing that is not
// in the trash and carries no +18 / smut marker, its published chapters, and
// open reading lists. Pages are small and bounded; the caller walks the
// cursor.

const MAX_PAGE = 100;
const MAX_ROWS_READ = 1000;
// A chapter carries its whole text, so a page of them is also limited by
// bytes, well under the 16 MiB a query may read.
const MAX_CHAPTER_BYTES = 4 * 1024 * 1024;

function pageOf(opts: PaginationOptions, extra: Partial<PaginationOptions> = {}): PaginationOptions {
  return { ...opts, numItems: Math.min(opts.numItems, MAX_PAGE), maximumRowsRead: MAX_ROWS_READ, ...extra };
}

// An open, living, not-adult writing: the only kind a search engine lists.
export function isIndexableBook(book: Doc<"books">) {
  return book.visibility === "public" && book.trashedAt === undefined && book.adult !== true && book.smut !== true;
}

async function liveOwner(ctx: QueryCtx, ownerId: Id<"users">, seen: Map<Id<"users">, boolean>) {
  let live = seen.get(ownerId);
  if (live === undefined) {
    const owner = await ctx.db.get(ownerId);
    live = owner !== null && owner.deletedAt === undefined;
    seen.set(ownerId, live);
  }
  return live;
}

// Open writings, newest first. `ownerId` lets the caller derive the writers
// that have something public (their profile pages).
export const sitemapBooks = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const result = await ctx.db
      .query("books")
      .withIndex("by_visibility", (q) => q.eq("visibility", "public"))
      .order("desc")
      .filter((q) =>
        q.and(
          q.eq(q.field("trashedAt"), undefined),
          q.neq(q.field("adult"), true),
          q.neq(q.field("smut"), true),
        ),
      )
      .paginate(pageOf(args.paginationOpts));
    const owners = new Map<Id<"users">, boolean>();
    const page = [];
    for (const book of result.page) {
      if (!(await liveOwner(ctx, book.ownerId, owners))) continue;
      page.push({ id: book._id, ownerId: book.ownerId, updatedAt: book.lastEditedAt ?? book.createdAt });
    }
    return { ...result, page };
  },
});

// The published chapters of one open writing (none for any other).
export const sitemapChapters = query({
  args: { bookId: v.id("books"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const book = await ctx.db.get(args.bookId);
    if (book === null || !isIndexableBook(book)) return { page: [], isDone: true, continueCursor: "" };
    const result = await ctx.db
      .query("chapters")
      .withIndex("by_book", (q) => q.eq("bookId", args.bookId))
      .filter((q) => q.and(q.eq(q.field("status"), "published"), q.neq(q.field("hiddenByOwner"), true)))
      .paginate(pageOf(args.paginationOpts, { maximumBytesRead: MAX_CHAPTER_BYTES }));
    return {
      ...result,
      page: result.page.map((chapter) => ({ id: chapter._id, updatedAt: chapter.updatedAt ?? chapter.createdAt })),
    };
  },
});

// Open reading lists that hold at least one writing a search engine may list.
export const sitemapLists = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const result = await ctx.db
      .query("readingLists")
      .order("desc")
      .filter((q) => q.and(q.eq(q.field("visibility"), "public"), q.gt(q.field("bookCount"), 0)))
      .paginate(pageOf(args.paginationOpts));
    const owners = new Map<Id<"users">, boolean>();
    const page = [];
    for (const list of result.page) {
      if (!(await liveOwner(ctx, list.ownerId, owners))) continue;
      const rows = await ctx.db
        .query("readingListBooks")
        .withIndex("by_list_and_order", (q) => q.eq("listId", list._id))
        .take(MAX_BOOKS);
      let listed = false;
      for (const row of rows) {
        const book = await ctx.db.get(row.bookId);
        if (book !== null && isIndexableBook(book)) {
          listed = true;
          break;
        }
      }
      if (listed) page.push({ id: list._id, updatedAt: list.updatedAt });
    }
    return { ...result, page };
  },
});

// A quote its reader made public (quotes.share), for its permalink page.
// Found only while it is still true that anyone may read the passage: the
// chapter is published and the writing is open, not in the trash and not +18.
// Anything else — a malformed id, an unshared underline, a private writing —
// is the same `null`.
export const publicQuote = query({
  args: { quoteId: v.string() },
  handler: async (ctx, args) => {
    const quoteId = ctx.db.normalizeId("quotes", args.quoteId);
    if (quoteId === null) return null;
    const row = await ctx.db.get(quoteId);
    if (row === null || row.sharedAt === undefined) return null;
    const [book, chapter] = await Promise.all([ctx.db.get(row.bookId), ctx.db.get(row.chapterId)]);
    if (book === null || chapter === null || chapter.bookId !== book._id) return null;
    if (!isIndexableBook(book) || chapter.status !== "published") return null;
    if (!(await liveOwner(ctx, book.ownerId, new Map()))) return null;
    return {
      quote: row.quote,
      sharedAt: row.sharedAt,
      bookId: book._id,
      bookTitle: book.title,
      bookKind: book.kind ?? "book",
      language: book.language ?? null,
      classicAuthor: book.classic?.author ?? null,
      ownerId: book.ownerId,
      chapterId: chapter._id,
      chapterTitle: chapter.title,
    };
  },
});
