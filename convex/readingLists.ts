import { v } from "convex/values";
import { mutation, query } from "./lib/functions";
import type { MutationCtx, QueryCtx } from "./lib/functions";
import type { Doc, Id } from "./_generated/dataModel";
import { components } from "./_generated/api";
import { canWriteBook, optionalUserId, publicBook, viewableBook } from "./access";
import { contentMarks } from "./contentFlags";
import { rateLimiter } from "./rateLimit";
import { requireUserId } from "./users";
import { MAX_BOOKS, MAX_DESCRIPTION, MAX_LISTS, MAX_TITLE } from "./readingListLimits";

const visibilityValidator = v.union(v.literal("public"), v.literal("private"));

function cleanTitle(title: string) {
  const text = title.trim();
  if (text.length === 0) throw new Error("Liste adı boş olamaz.");
  if (text.length > MAX_TITLE) throw new Error("Liste adı en fazla 80 karakter olabilir.");
  return text;
}

function cleanDescription(description: string | undefined) {
  const text = description?.trim();
  if (text && text.length > MAX_DESCRIPTION) throw new Error("Liste açıklaması en fazla 400 karakter olabilir.");
  return text || undefined;
}

// The viewer's own list; a missing one and someone else's fail the same way.
async function ownList(ctx: QueryCtx, listId: Id<"readingLists">, userId: Id<"users">) {
  const list = await ctx.db.get(listId);
  if (list === null || list.ownerId !== userId) throw new Error("Liste bulunamadı.");
  return list;
}

async function rows(ctx: QueryCtx, listId: Id<"readingLists">) {
  return await ctx.db
    .query("readingListBooks")
    .withIndex("by_list_and_order", (q) => q.eq("listId", listId))
    .take(MAX_BOOKS);
}

// A writing that shows in a list for this viewer: one they may open and that
// is not in the trash.
async function shownBook(ctx: QueryCtx, bookId: Id<"books">, viewerId: Id<"users"> | null) {
  const book = await viewableBook(ctx, bookId, viewerId);
  return book !== null && book.trashedAt === undefined ? book : null;
}

// What a list shows of a writing in its stack of covers.
export interface ListCover {
  _id: Id<"books">;
  title: string;
  coverStorageId?: Id<"_storage">;
  kind?: Doc<"books">["kind"];
  genre?: Doc<"books">["genre"];
  adult: boolean;
  smut: boolean;
  mine: boolean;
}

// A list as a card: its name, size and first covers.
export interface ReadingListSummary {
  _id: Id<"readingLists">;
  title: string;
  description?: string;
  visibility: "public" | "private";
  bookCount: number;
  updatedAt: number;
  covers: ListCover[];
}

const cover = (book: Doc<"books">, viewerId: Id<"users"> | null): ListCover => ({
  _id: book._id,
  title: book.title,
  coverStorageId: book.coverStorageId,
  kind: book.kind,
  genre: book.genre,
  ...contentMarks(book),
  mine: viewerId !== null && book.ownerId === viewerId,
});

// The first three writings the viewer can see, for the stack of covers.
async function firstCovers(ctx: QueryCtx, listId: Id<"readingLists">, viewerId: Id<"users"> | null) {
  const covers: ListCover[] = [];
  const first = await ctx.db
    .query("readingListBooks")
    .withIndex("by_list_and_order", (q) => q.eq("listId", listId))
    .take(30);
  for (const row of first) {
    const book = await shownBook(ctx, row.bookId, viewerId);
    if (book) covers.push(cover(book, viewerId));
    if (covers.length === 3) break;
  }
  return covers;
}

async function summary(ctx: QueryCtx, list: Doc<"readingLists">, viewerId: Id<"users"> | null): Promise<ReadingListSummary> {
  return {
    _id: list._id,
    title: list.title,
    description: list.description,
    visibility: list.visibility,
    bookCount: list.bookCount,
    updatedAt: list.updatedAt,
    covers: await firstCovers(ctx, list._id, viewerId),
  };
}

export const create = mutation({
  args: { title: v.string(), description: v.optional(v.string()), visibility: visibilityValidator },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const title = cleanTitle(args.title);
    const description = cleanDescription(args.description);
    if (!(await rateLimiter.limit(ctx, "listCreate", { key: userId })).ok) {
      throw new Error("Çok hızlı gidiyorsun, birazdan tekrar dene.");
    }
    const owned = await ctx.db
      .query("readingLists")
      .withIndex("by_owner", (q) => q.eq("ownerId", userId))
      .take(MAX_LISTS);
    if (owned.length >= MAX_LISTS) throw new Error("En fazla 30 liste oluşturabilirsin.");
    const now = Date.now();
    return await ctx.db.insert("readingLists", {
      ownerId: userId,
      title,
      description,
      visibility: args.visibility,
      createdAt: now,
      updatedAt: now,
      bookCount: 0,
    });
  },
});

export const update = mutation({
  args: {
    listId: v.id("readingLists"),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    visibility: v.optional(visibilityValidator),
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const list = await ownList(ctx, args.listId, userId);
    await ctx.db.patch(list._id, {
      ...(args.title !== undefined ? { title: cleanTitle(args.title) } : {}),
      // An empty description clears it.
      ...(args.description !== undefined ? { description: cleanDescription(args.description) } : {}),
      ...(args.visibility !== undefined ? { visibility: args.visibility } : {}),
      updatedAt: Date.now(),
    });
    return null;
  },
});

export const remove = mutation({
  args: { listId: v.id("readingLists") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const list = await ownList(ctx, args.listId, userId);
    for (const row of await rows(ctx, list._id)) await ctx.db.delete(row._id);
    await ctx.db.delete(list._id);
    return null;
  },
});

export const addBook = mutation({
  args: { listId: v.id("readingLists"), bookId: v.id("books") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    if (!(await rateLimiter.limit(ctx, "socialAction", { key: userId })).ok) {
      throw new Error("Çok hızlı gidiyorsun, birazdan tekrar dene.");
    }
    const list = await ownList(ctx, args.listId, userId);
    const book = await viewableBook(ctx, args.bookId, userId);
    // A private writing goes only into the lists of the people who write it.
    const allowed =
      book !== null &&
      book.trashedAt === undefined &&
      (book.visibility === "public" || (await canWriteBook(ctx, book, userId)));
    if (!allowed) throw new Error("Kitap bulunamadı.");
    const existing = await ctx.db
      .query("readingListBooks")
      .withIndex("by_list_and_book", (q) => q.eq("listId", list._id).eq("bookId", args.bookId))
      .unique();
    if (existing) throw new Error("Bu kitap listede zaten var.");
    if (list.bookCount >= MAX_BOOKS) throw new Error("Bir listeye en fazla 200 kitap eklenebilir.");
    const last = await ctx.db
      .query("readingListBooks")
      .withIndex("by_list_and_order", (q) => q.eq("listId", list._id))
      .order("desc")
      .first();
    const now = Date.now();
    await ctx.db.insert("readingListBooks", {
      listId: list._id,
      bookId: args.bookId,
      addedAt: now,
      order: last ? last.order + 1 : 0,
    });
    await ctx.db.patch(list._id, { bookCount: list.bookCount + 1, updatedAt: now });
    return null;
  },
});

export const removeBook = mutation({
  args: { listId: v.id("readingLists"), bookId: v.id("books") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const list = await ownList(ctx, args.listId, userId);
    const row = await ctx.db
      .query("readingListBooks")
      .withIndex("by_list_and_book", (q) => q.eq("listId", list._id).eq("bookId", args.bookId))
      .unique();
    if (row === null) return null;
    await ctx.db.delete(row._id);
    await ctx.db.patch(list._id, { bookCount: Math.max(0, list.bookCount - 1), updatedAt: Date.now() });
    return null;
  },
});

// Moves a writing one place up or down among the ones the owner sees; the ones
// hidden from them (trashed, gone private) keep their places.
export const reorder = mutation({
  args: {
    listId: v.id("readingLists"),
    bookId: v.id("books"),
    direction: v.union(v.literal("up"), v.literal("down")),
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const list = await ownList(ctx, args.listId, userId);
    const all = await rows(ctx, list._id);
    const from = all.findIndex((row) => row.bookId === args.bookId);
    if (from === -1) throw new Error("Kitap listede yok.");
    const step = args.direction === "up" ? -1 : 1;
    for (let i = from + step; i >= 0 && i < all.length; i += step) {
      if ((await shownBook(ctx, all[i].bookId, userId)) === null) continue;
      await ctx.db.patch(all[from]._id, { order: all[i].order });
      await ctx.db.patch(all[i]._id, { order: all[from].order });
      await ctx.db.patch(list._id, { updatedAt: Date.now() });
      break;
    }
    return null;
  },
});

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return [];
    const lists = await ctx.db
      .query("readingLists")
      .withIndex("by_owner", (q) => q.eq("ownerId", userId))
      .order("desc")
      .take(MAX_LISTS);
    return await Promise.all(lists.map((list) => summary(ctx, list, userId)));
  },
});

// A public list is for anyone with the link, a private one only for its owner.
// Writings the viewer may not see are left out, not reported.
export const get = query({
  args: { listId: v.id("readingLists") },
  handler: async (ctx, args) => {
    const viewerId = await optionalUserId(ctx);
    const list = await ctx.db.get(args.listId);
    if (list === null || (list.visibility === "private" && list.ownerId !== viewerId)) return null;
    const owner = await ctx.db.get(list.ownerId);
    if (owner === null || owner.deletedAt !== undefined) return null;
    const username: string | null = await ctx.runQuery(components.authUsername.public.getUsername, {
      userId: list.ownerId,
    });
    const books = [];
    for (const row of await rows(ctx, list._id)) {
      const book = await shownBook(ctx, row.bookId, viewerId);
      if (book) books.push({ ...publicBook(book), ...contentMarks(book), mine: viewerId !== null && book.ownerId === viewerId });
    }
    return {
      _id: list._id,
      title: list.title,
      description: list.description,
      visibility: list.visibility,
      updatedAt: list.updatedAt,
      isOwner: list.ownerId === viewerId,
      owner: { _id: list.ownerId, username },
      books,
    };
  },
});

// My lists, each with whether it already holds this writing: the add-to-list
// popup's checklist.
export const listsContaining = query({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return [];
    const lists = await ctx.db
      .query("readingLists")
      .withIndex("by_owner", (q) => q.eq("ownerId", userId))
      .order("desc")
      .take(MAX_LISTS);
    return await Promise.all(
      lists.map(async (list) => ({
        _id: list._id,
        title: list.title,
        visibility: list.visibility,
        bookCount: list.bookCount,
        contains:
          (await ctx.db
            .query("readingListBooks")
            .withIndex("by_list_and_book", (q) => q.eq("listId", list._id).eq("bookId", args.bookId))
            .unique()) !== null,
      })),
    );
  },
});

export const publicListsByUser = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const viewerId = await optionalUserId(ctx);
    const owner = await ctx.db.get(args.userId);
    if (owner === null || owner.deletedAt !== undefined) return [];
    const lists = (
      await ctx.db
        .query("readingLists")
        .withIndex("by_owner", (q) => q.eq("ownerId", args.userId))
        .order("desc")
        .take(MAX_LISTS)
    ).filter((list) => list.visibility === "public");
    return await Promise.all(lists.map((list) => summary(ctx, list, viewerId)));
  },
});

// Lets go of a writing that is deleted for good (convex/cleanup.ts): its
// rows go and each list's count follows. True while rows may remain.
export async function dropBookFromLists(ctx: MutationCtx, bookId: Id<"books">, batch: number) {
  const found = await ctx.db.query("readingListBooks").withIndex("by_book", (q) => q.eq("bookId", bookId)).take(batch);
  for (const row of found) {
    await ctx.db.delete(row._id);
    const list = await ctx.db.get(row.listId);
    if (list) await ctx.db.patch(list._id, { bookCount: Math.max(0, list.bookCount - 1) });
  }
  return found.length === batch;
}

// A deleted account's lists, with their rows. True while some may remain.
export async function dropListsOf(ctx: MutationCtx, userId: Id<"users">) {
  const lists = await ctx.db.query("readingLists").withIndex("by_owner", (q) => q.eq("ownerId", userId)).take(5);
  for (const list of lists) {
    for (const row of await rows(ctx, list._id)) await ctx.db.delete(row._id);
    await ctx.db.delete(list._id);
  }
  return lists.length === 5;
}
