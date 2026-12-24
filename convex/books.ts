import { internalMutation, mutation, query, type MutationCtx } from "./lib/functions";
import type { DataModel, Doc } from "./_generated/dataModel";
import { v, type Infer } from "convex/values";
import { paginationOptsValidator, type OrderedQuery } from "convex/server";
import { internal } from "./_generated/api";
import { deleteOwnedBlob } from "./uploads";
import { requireUserId } from "./users";
import { optionalUserId, publicBook, viewableBook, withAuthors } from "./access";
import { bookLanguageValidator, bookStatusValidator, genreValidator, writingKindValidator } from "./writingKinds";
import { rateLimiter } from "./rateLimit";
import { ensureBookWorld, followBookTitle } from "./worldLinks";
import { contentFlagsArgs, normalizeFlags } from "./contentFlags";
import { searchTextOf } from "./searchText";

const MAX_TITLE = 160;
const MAX_DESCRIPTION = 4000;

function assertTextLengths(args: { title?: string; description?: string }) {
  if (args.title !== undefined && args.title.length > MAX_TITLE) {
    throw new Error("Başlık en fazla 160 karakter olabilir.");
  }
  if (args.description !== undefined && args.description.length > MAX_DESCRIPTION) {
    throw new Error("Açıklama en fazla 4000 karakter olabilir.");
  }
}

export const create = mutation({
  args: {
    title: v.string(),
    description: v.optional(v.string()),
    kind: v.optional(writingKindValidator),
    language: v.optional(bookLanguageValidator),
    visibility: v.union(v.literal("public"), v.literal("private")),
    ...contentFlagsArgs,
  },
  handler: async (ctx, args) => {
    assertTextLengths(args);
    const userId = await requireUserId(ctx);
    if (!(await rateLimiter.limit(ctx, "bookCreate", { key: userId })).ok) {
      throw new Error("Çok fazla yeni kitap açtın, birazdan tekrar dene.");
    }
    const bookId = await ctx.db.insert("books", {
      title: args.title,
      description: args.description,
      ownerId: userId,
      kind: args.kind ?? "book",
      language: args.language,
      visibility: args.visibility,
      ...normalizeFlags(args),
      likeCount: 0,
      popScore: 0,
      shareCount: 0,
      createdAt: Date.now(),
    });
    // Every writing gets a world of its own name, to hold its characters,
    // places and events, until the writer links it to a bigger one.
    const created = await ctx.db.get(bookId);
    if (created) await ensureBookWorld(ctx, created);
    return bookId;
  },
});

export const get = query({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    // Open writings, and private ones for their owner, co-writers and beta
    // readers; one in the trash only for its owner.
    const book = await viewableBook(ctx, args.bookId, await optionalUserId(ctx));
    return book === null ? null : publicBook(book);
  },
});

export const COMMUNITY_BOOK_THRESHOLD = 100;

// Browsing and social features stay hidden until the platform has this many
// writings; until then a book is reached only through a shared link. Only
// writings with at least one chapter count — opening the "new writing" chooser
// creates an empty one, and those shouldn't fill the threshold.
export const communityStatus = query({
  args: {},
  handler: async (ctx) => {
    // Classics brought in from open libraries don't count: the threshold is
    // about people writing here.
    const books = (
      await ctx.db
        .query("books")
        .withIndex("by_root_chapter", (q) => q.gt("rootChapterId", undefined))
        .take(COMMUNITY_BOOK_THRESHOLD + 500)
    )
      .filter((book) => book.classic === undefined)
      .slice(0, COMMUNITY_BOOK_THRESHOLD);
    return {
      open: books.length >= COMMUNITY_BOOK_THRESHOLD,
      bookCount: books.length,
      threshold: COMMUNITY_BOOK_THRESHOLD,
    };
  },
});

export const discoverSortValidator = v.union(
  v.literal("new"),
  v.literal("popular"),
  v.literal("rising"),
  v.literal("complete"),
);
export type DiscoverSort = Infer<typeof discoverSortValidator>;

// The most rows one page of Discover looks through. The ranking's own index
// serves the sort and, where it has room, one filter; anything else (a kind
// or genre on a ranking by popularity, say) is checked row by row, so such a
// page may come back short — "load more" carries on from where it stopped.
const DISCOVER_SCAN_LIMIT = 500;
// Rankings sort missing numbers first; these skip the writings without one.
const RANKED_POP = 0;
const RANKED_TREND = -1e9;

// The community's open writings, never classics (they have their own shelf)
// and never private or trashed ones (a writing in the trash is private).
// `sort`: newest first (default), most popular, rising now, or finished
// ones. `kind` and `genre` narrow any of them.
export const listPublic = query({
  args: {
    paginationOpts: paginationOptsValidator,
    sort: v.optional(discoverSortValidator),
    kind: v.optional(writingKindValidator),
    genre: v.optional(genreValidator),
  },
  handler: async (ctx, args) => {
    const { kind, genre } = args;
    const books = ctx.db.query("books");
    let ordered: OrderedQuery<DataModel["books"]>;
    let kindInIndex = false;
    let genreInIndex = false;
    switch (args.sort ?? "new") {
      case "popular":
        ordered = books
          .withIndex("by_visibility_and_pop", (q) => q.eq("visibility", "public").gte("popScore", RANKED_POP))
          .order("desc");
        break;
      case "rising":
        ordered = books
          .withIndex("by_visibility_and_trend", (q) => q.eq("visibility", "public").gt("trendScore", RANKED_TREND))
          .order("desc");
        break;
      case "complete":
        ordered = books
          .withIndex("by_visibility_and_status", (q) => q.eq("visibility", "public").eq("status", "complete"))
          .order("desc");
        break;
      default:
        kindInIndex = kind !== undefined;
        genreInIndex = !kindInIndex && genre !== undefined;
        ordered = (
          kind !== undefined
            ? books.withIndex("by_visibility_and_kind", (q) => q.eq("visibility", "public").eq("kind", kind))
            : genre !== undefined
              ? books.withIndex("by_visibility_and_genre", (q) => q.eq("visibility", "public").eq("genre", genre))
              : books.withIndex("by_visibility", (q) => q.eq("visibility", "public"))
        ).order("desc");
    }
    const result = await ordered
      .filter((q) =>
        q.and(
          q.eq(q.field("classic"), undefined),
          ...(kind !== undefined && !kindInIndex ? [q.eq(q.field("kind"), kind)] : []),
          ...(genre !== undefined && !genreInIndex ? [q.eq(q.field("genre"), genre)] : []),
        ),
      )
      .paginate({
        ...args.paginationOpts,
        maximumRowsRead: Math.min(args.paginationOpts.maximumRowsRead ?? DISCOVER_SCAN_LIMIT, DISCOVER_SCAN_LIMIT),
      });
    return { ...result, page: await withAuthors(ctx, result.page) };
  },
});

// A writer's open writings, for the shelf on their profile.
export const listPublicByOwner = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const books = await ctx.db
      .query("books")
      .withIndex("by_owner", (q) => q.eq("ownerId", args.userId))
      .order("desc")
      .take(200);
    return books
      .filter((b) => b.visibility === "public" && b.trashedAt === undefined && b.classic === undefined)
      .map((b) => ({
        _id: b._id,
        title: b.title,
        kind: b.kind,
        genre: b.genre,
        coverStorageId: b.coverStorageId,
        adult: b.adult,
        smut: b.smut,
        wordCount: b.wordCount ?? 0,
        chapterCount: b.chapterCount ?? 0,
      }));
  },
});

export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const books = await ctx.db
      .query("books")
      .withIndex("by_owner", (q) => q.eq("ownerId", userId))
      .order("desc")
      .take(200);
    return books.filter((b) => b.trashedAt === undefined).map(publicBook);
  },
});

// The writer's desk: their writings, most recently worked on first, each
// with the chapter to pick up again.
export const myDesk = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const books = await ctx.db
      .query("books")
      .withIndex("by_owner_and_edited", (q) => q.eq("ownerId", userId))
      .order("desc")
      .take(200)
      .then((all) => all.filter((b) => b.trashedAt === undefined));
    // Writings never written in (no edit yet) go after the rest, newest first.
    books.sort((a, b) => (b.lastEditedAt ?? b.createdAt) - (a.lastEditedAt ?? a.createdAt));
    return await Promise.all(
      books.map(async (book) => {
        const last = book.lastEditedChapterId ? await ctx.db.get(book.lastEditedChapterId) : null;
        return {
          ...publicBook(book),
          lastChapter: last ? { _id: last._id, title: last.title, status: last.status } : null,
          // The first words of that chapter, for the desk under the shelf.
          excerpt: last ? (last.searchText ?? searchTextOf(last.content)).slice(0, 220).trim() : "",
        };
      }),
    );
  },
});

export const update = mutation({
  args: {
    bookId: v.id("books"),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    visibility: v.optional(v.union(v.literal("public"), v.literal("private"))),
    language: v.optional(bookLanguageValidator),
    genre: v.optional(v.union(genreValidator, v.null())),
    status: v.optional(bookStatusValidator),
    ...contentFlagsArgs,
  },
  handler: async (ctx, args) => {
    assertTextLengths(args);
    const userId = await requireUserId(ctx);
    const book = await ctx.db.get(args.bookId);
    if (!book || book.ownerId !== userId) {
      throw new Error("Bu kitabı düzenleyemezsin.");
    }
    if (book.trashedAt !== undefined && args.visibility !== undefined) {
      throw new Error("Çöp kutusundaki bir yazının görünürlüğü değişmez; önce geri yükle.");
    }
    const { bookId, genre, adult, smut, ...patch } = args;
    if (patch.title !== undefined && patch.title !== book.title) await followBookTitle(ctx, book, patch.title);
    // null clears the genre; omitted leaves it as it was. Smut implies +18.
    const flags =
      adult !== undefined || smut !== undefined
        ? normalizeFlags({ adult: adult ?? book.adult, smut: smut ?? book.smut })
        : undefined;
    await ctx.db.patch(bookId, { ...patch, ...flags, ...(genre !== undefined ? { genre: genre ?? undefined } : {}) });
    return null;
  },
});

export const TRASH_DAYS = 30;
const DAY_MS = 86_400_000;

// Deleting a writing moves it to the trash: from then on only its owner sees
// it, and it is deleted for good after TRASH_DAYS unless restored.
export const remove = mutation({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const book = await ctx.db.get(args.bookId);
    if (!book || book.ownerId !== userId) {
      throw new Error("Bu yazıyı silemezsin.");
    }
    if (book.trashedAt !== undefined) return null;
    const trashedAt = Date.now();
    await ctx.db.patch(book._id, { trashedAt, trashedVisibility: book.visibility, visibility: "private" });
    await ctx.scheduler.runAfter(TRASH_DAYS * DAY_MS, internal.books.emptyFromTrash, { bookId: book._id, trashedAt });
    return null;
  },
});

// Takes a writing out of the trash, as open or private as it was.
export const restore = mutation({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const book = await ctx.db.get(args.bookId);
    if (!book || book.ownerId !== userId) throw new Error("Bu yazıyı geri yükleyemezsin.");
    if (book.trashedAt === undefined) return null;
    await ctx.db.patch(book._id, {
      trashedAt: undefined,
      trashedVisibility: undefined,
      visibility: book.trashedVisibility ?? "private",
    });
    return null;
  },
});

// The owner's trash, newest first, with when each goes for good.
export const trashed = query({
  args: {},
  handler: async (ctx) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return [];
    const books = await ctx.db
      .query("books")
      .withIndex("by_owner", (q) => q.eq("ownerId", userId))
      .order("desc")
      .take(500);
    return books
      .filter((b) => b.trashedAt !== undefined)
      .sort((a, b) => b.trashedAt! - a.trashedAt!)
      .map((b) => ({
        _id: b._id,
        title: b.title,
        kind: b.kind ?? "book",
        coverStorageId: b.coverStorageId ?? null,
        chapterCount: b.chapterCount ?? 0,
        wordCount: b.wordCount ?? 0,
        trashedAt: b.trashedAt!,
        deletesAt: b.trashedAt! + TRASH_DAYS * DAY_MS,
      }));
  },
});

// When the time is up — if it is still in the trash from that same day.
export const emptyFromTrash = internalMutation({
  args: { bookId: v.id("books"), trashedAt: v.number() },
  handler: async (ctx, args) => {
    const book = await ctx.db.get(args.bookId);
    if (!book || book.trashedAt !== args.trashedAt) return null;
    await destroy(ctx, book);
    return null;
  },
});

// Deletes a writing in the trash for good, now. It cannot be undone.
export const deleteForever = mutation({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const book = await ctx.db.get(args.bookId);
    if (!book || book.ownerId !== userId) {
      throw new Error("Bu yazıyı silemezsin.");
    }
    if (book.trashedAt === undefined) throw new Error("Önce yazıyı çöp kutusuna taşı.");
    await destroy(ctx, book);
    return null;
  },
});

async function destroy(ctx: MutationCtx, book: Doc<"books">) {
  if (book.coverStorageId) await deleteOwnedBlob(ctx, book.ownerId, book.coverStorageId);
  await ctx.db.delete(book._id);
  await ctx.scheduler.runAfter(0, internal.cleanup.purgeBook, { bookId: book._id });
  await ctx.scheduler.runAfter(0, internal.cleanup.purgeTarget, { targetType: "book", targetId: book._id });
}
