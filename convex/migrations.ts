import { adoptUpload } from "./uploads";
import { internalMutation } from "./lib/functions";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { wordsIn } from "./versions";
import { searchTextOf } from "./searchText";
import { ensureBookWorld } from "./worldLinks";
import { refreshPopularity } from "./popularity";

// One-off: fill in the desk numbers (words, chapter count, last edit) for
// writings and chapters created before they were tracked. Run with
// `npx convex run migrations:backfillDeskStats`; it pages through every
// writing and reschedules itself.
export const backfillDeskStats = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, args) => {
    const page = await ctx.db
      .query("books")
      .paginate({ cursor: args.cursor ?? null, numItems: 20 });
    for (const book of page.page) {
      const chapters = await ctx.db
        .query("chapters")
        .withIndex("by_book", (q) => q.eq("bookId", book._id))
        .take(1000);
      let words = 0;
      let count = 0;
      let last: { id: (typeof chapters)[number]["_id"]; at: number } | null = null;
      for (const chapter of chapters) {
        const chapterWords = chapter.words ?? wordsIn(chapter.content);
        const at = chapter.updatedAt ?? chapter.createdAt;
        if (chapter.words === undefined || chapter.updatedAt === undefined) {
          await ctx.db.patch(chapter._id, { words: chapterWords, updatedAt: at });
        }
        if (chapter.authorId !== book.ownerId) continue;
        words += chapterWords;
        count += 1;
        if (!last || at > last.at) last = { id: chapter._id, at };
      }
      await ctx.db.patch(book._id, {
        wordCount: words,
        chapterCount: count,
        lastEditedAt: last?.at,
        lastEditedChapterId: last?.id,
      });
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.migrations.backfillDeskStats, {
        cursor: page.continueCursor,
      });
    }
    return page.page.length;
  },
});

// One-off: every writing gets the world named like it (new writings get it
// on creation). Run with `npx convex run migrations:backfillBookWorlds`; it
// pages through every writing and reschedules itself. Safe to run twice.
export const backfillBookWorlds = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, args) => {
    const page = await ctx.db.query("books").paginate({ cursor: args.cursor ?? null, numItems: 20 });
    for (const book of page.page) {
      if (book.classic !== undefined) continue;
      await ensureBookWorld(ctx, book);
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.migrations.backfillBookWorlds, { cursor: page.continueCursor });
    }
    return page.page.length;
  },
});


// One-off: copy every username onto its user so the search box finds people
// who signed up before it existed. Run with `npx convex run migrations:backfillUsernames`;
// it pages through every user and reschedules itself. Safe to run twice.
export const backfillUsernames = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, args) => {
    const page = await ctx.db.query("users").paginate({ cursor: args.cursor ?? null, numItems: 50 });
    for (const user of page.page) {
      if (user.username === undefined) await ctx.runMutation(internal.users.mirrorUsername, { userId: user._id });
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.migrations.backfillUsernames, { cursor: page.continueCursor });
    }
    return page.page.length;
  },
});

const BATCH_SIZE = 100;

// One-off: books created before writing kinds existed have no `kind`.
// Run with `npx convex run migrations:backfillBookKinds`; it reschedules
// itself until every book has a kind.
export const backfillBookKinds = internalMutation({
  args: {},
  handler: async (ctx) => {
    let patched = 0;
    for (const visibility of ["public", "private"] as const) {
      const legacy = await ctx.db
        .query("books")
        .withIndex("by_visibility_and_kind", (q) =>
          q.eq("visibility", visibility).eq("kind", undefined),
        )
        .take(BATCH_SIZE - patched);
      for (const book of legacy) {
        await ctx.db.patch(book._id, { kind: "book" });
      }
      patched += legacy.length;
      if (patched >= BATCH_SIZE) break;
    }
    if (patched >= BATCH_SIZE) {
      await ctx.scheduler.runAfter(0, internal.migrations.backfillBookKinds, {});
    }
    return patched;
  },
});

// One-off: fill in the searchable words of chapters and project documents
// written before searching inside texts existed. Run with
// `npx convex run migrations:backfillSearchText`; it pages through every
// chapter, then every project document, and reschedules itself. Pages are
// small because a text can be large. Safe to run twice.
export const backfillSearchText = internalMutation({
  args: {
    stage: v.optional(v.union(v.literal("chapters"), v.literal("projectItems"))),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const stage = args.stage ?? "chapters";
    const paging = { cursor: args.cursor ?? null, numItems: 10, maximumBytesRead: 4_000_000 };
    let done: boolean;
    let next: string;
    let seen: number;
    if (stage === "chapters") {
      const page = await ctx.db.query("chapters").paginate(paging);
      for (const chapter of page.page) {
        if (chapter.searchText === undefined) await ctx.db.patch(chapter._id, { searchText: searchTextOf(chapter.content) });
      }
      done = page.isDone;
      next = page.continueCursor;
      seen = page.page.length;
    } else {
      const page = await ctx.db.query("projectItems").paginate(paging);
      for (const item of page.page) {
        if (item.searchText === undefined && item.content !== "") {
          await ctx.db.patch(item._id, { searchText: searchTextOf(item.content) });
        }
      }
      done = page.isDone;
      next = page.continueCursor;
      seen = page.page.length;
    }
    if (!done) {
      await ctx.scheduler.runAfter(0, internal.migrations.backfillSearchText, { stage, cursor: next });
    } else if (stage === "chapters") {
      await ctx.scheduler.runAfter(0, internal.migrations.backfillSearchText, { stage: "projectItems", cursor: null });
    }
    return seen;
  },
});

// One-off, run right after the deploy that added `uploads`: records who
// owns every stored file a record already points at (a writing's cover and
// a profile's avatar and wallpaper, an entity's pictures, a board picture),
// so nobody's own files are refused, and no one else's are deleted. A file
// already owned by someone keeps its owner. Run with
// `npx convex run migrations:backfillUploads`; it pages through each table
// and reschedules itself. Safe to run twice.
export const backfillUploads = internalMutation({
  args: {
    stage: v.optional(v.union(v.literal("books"), v.literal("users"), v.literal("entities"), v.literal("boardItems"))),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const stage = args.stage ?? "books";
    const paging = { cursor: args.cursor ?? null, numItems: 50 };
    let done: boolean;
    let next: string;
    let seen: number;
    if (stage === "books") {
      const page = await ctx.db.query("books").paginate(paging);
      for (const book of page.page) if (book.coverStorageId) await adoptUpload(ctx, book.ownerId, book.coverStorageId);
      ({ isDone: done, continueCursor: next } = page);
      seen = page.page.length;
    } else if (stage === "users") {
      const page = await ctx.db.query("users").paginate(paging);
      for (const user of page.page) {
        if (user.avatarStorageId) await adoptUpload(ctx, user._id, user.avatarStorageId);
        if (user.wallpaperStorageId) await adoptUpload(ctx, user._id, user.wallpaperStorageId);
      }
      ({ isDone: done, continueCursor: next } = page);
      seen = page.page.length;
    } else if (stage === "entities") {
      const page = await ctx.db.query("entities").paginate(paging);
      for (const entity of page.page) {
        for (const image of entity.images) await adoptUpload(ctx, entity.creatorId, image.storageId);
      }
      ({ isDone: done, continueCursor: next } = page);
      seen = page.page.length;
    } else {
      const page = await ctx.db.query("boardItems").paginate(paging);
      for (const item of page.page) if (item.storageId) await adoptUpload(ctx, item.ownerId, item.storageId);
      ({ isDone: done, continueCursor: next } = page);
      seen = page.page.length;
    }
    if (!done) {
      await ctx.scheduler.runAfter(0, internal.migrations.backfillUploads, { stage, cursor: next });
    } else if (stage !== "boardItems") {
      const following = { books: "users", users: "entities", entities: "boardItems" } as const;
      await ctx.scheduler.runAfter(0, internal.migrations.backfillUploads, { stage: following[stage], cursor: null });
    }
    return seen;
  },
});

// One-off: give every writing that has none its Discover ranking numbers
// (convex/popularity.ts), counted from its likes, comments and readers so far.
// Run with `npx convex run migrations:backfillPopularity`; it pages through
// every writing (a few at a time: each one reads its recent activity) and
// reschedules itself. Classics are never ranked. Safe to run twice.
export const backfillPopularity = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, args) => {
    const page = await ctx.db.query("books").paginate({ cursor: args.cursor ?? null, numItems: 5 });
    for (const book of page.page) {
      if (book.classic === undefined && book.popScore === undefined) await refreshPopularity(ctx, book);
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.migrations.backfillPopularity, { cursor: page.continueCursor });
    }
    return page.page.length;
  },
});
