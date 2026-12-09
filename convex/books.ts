import { internalMutation, mutation, query, type MutationCtx } from "./lib/functions";
import type { Doc } from "./_generated/dataModel";
import { v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import { internal } from "./_generated/api";
import { deleteOwnedBlob } from "./uploads";
import { requireUserId } from "./users";
import { isMember, optionalUserId, publicBook, viewableBook } from "./access";
import { bookLanguageValidator, genreValidator, writingKindValidator } from "./writingKinds";
import { rateLimiter } from "./rateLimit";
import { ensureBookWorld, followBookTitle } from "./worldLinks";
import { contentFlagsArgs, normalizeFlags } from "./contentFlags";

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

export const listPublic = query({
  args: {
    paginationOpts: paginationOptsValidator,
    kind: v.optional(writingKindValidator),
  },
  handler: async (ctx, args) => {
    const { kind } = args;
    const result =
      kind !== undefined
        ? await ctx.db
            .query("books")
            .withIndex("by_visibility_and_kind", (q) => q.eq("visibility", "public").eq("kind", kind))
            .order("desc")
            .paginate(args.paginationOpts)
        : await ctx.db
            .query("books")
            .withIndex("by_visibility", (q) => q.eq("visibility", "public"))
            .order("desc")
            .paginate(args.paginationOpts);
    return { ...result, page: result.page.map(publicBook) };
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
