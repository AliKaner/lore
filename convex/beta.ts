import { mutation, query, type MutationCtx, type QueryCtx } from "./lib/functions";
import { v } from "convex/values";
import { components } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { canWriteBook, isBetaReader, optionalUserId } from "./access";
import { contentMarks } from "./contentFlags";
import { requireUserId } from "./users";
import { notify } from "./notifications";

// Beta readers: people a writer lets into a writing before it is open to
// everyone, through a link. They read what is published in it (even while
// the writing is private) and leave notes on passages. Drafts stay the
// writer's.

const MAX_READERS = 50;
const MAX_NOTE = 2000;
const MAX_QUOTE = 400;

async function nameOf(ctx: QueryCtx, userId: Id<"users">) {
  return (await ctx.runQuery(components.authUsername.public.getUsername, { userId })) as string | null;
}

async function ownBook(ctx: MutationCtx, bookId: Id<"books">, userId: Id<"users">) {
  const book = await ctx.db.get(bookId);
  if (!book || book.ownerId !== userId || book.trashedAt !== undefined) throw new Error("Beta okurları yalnızca yazının sahibi yönetir.");
  return book;
}

// ---------- the invitation link ----------

export const openLink = mutation({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const book = await ownBook(ctx, args.bookId, userId);
    if (book.betaToken) return book.betaToken;
    const token = crypto.randomUUID().replace(/-/g, "");
    await ctx.db.patch(book._id, { betaToken: token });
    return token;
  },
});

// Closes the link; those already in stay until removed.
export const closeLink = mutation({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const book = await ownBook(ctx, args.bookId, userId);
    await ctx.db.patch(book._id, { betaToken: undefined });
    return null;
  },
});

async function byToken(ctx: QueryCtx, token: string) {
  if (!/^[0-9a-f]{32}$/.test(token)) return null;
  const book = await ctx.db
    .query("books")
    .withIndex("by_beta_token", (q) => q.eq("betaToken", token))
    .unique();
  return book && book.trashedAt === undefined ? book : null;
}

// What the invitation page shows.
export const invitation = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const book = await byToken(ctx, args.token);
    if (!book) return null;
    const viewerId = await optionalUserId(ctx);
    return {
      bookId: book._id,
      title: book.title,
      kind: book.kind ?? "book",
      coverStorageId: book.coverStorageId ?? null,
      ...contentMarks(book),
      mine: viewerId !== null && viewerId === book.ownerId,
      ownerName: await nameOf(ctx, book.ownerId),
      signedIn: viewerId !== null,
      already: viewerId !== null && (viewerId === book.ownerId || (await canWriteBook(ctx, book, viewerId)) || (await isBetaReader(ctx, book._id, viewerId))),
    };
  },
});

export const join = mutation({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const book = await byToken(ctx, args.token);
    if (!book) throw new Error("Bu davet bağlantısı artık geçerli değil.");
    if (book.ownerId === userId || (await isBetaReader(ctx, book._id, userId))) return book._id;
    const count = await ctx.db
      .query("betaReaders")
      .withIndex("by_book", (q) => q.eq("bookId", book._id))
      .take(MAX_READERS);
    if (count.length >= MAX_READERS) throw new Error("Bu yazının beta okur listesi dolu.");
    await ctx.db.insert("betaReaders", { bookId: book._id, userId, addedAt: Date.now() });
    await notify(ctx, { userId: book.ownerId, kind: "betaJoined", actorId: userId, bookId: book._id });
    return book._id;
  },
});

// For the writer's panel: the link and who is in.
export const panel = query({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    const userId = await optionalUserId(ctx);
    const book = await ctx.db.get(args.bookId);
    if (!book || userId === null || book.ownerId !== userId) return null;
    const rows = await ctx.db
      .query("betaReaders")
      .withIndex("by_book", (q) => q.eq("bookId", book._id))
      .take(MAX_READERS);
    const notes = await ctx.db
      .query("notes")
      .withIndex("by_book", (q) => q.eq("bookId", book._id))
      .take(2000);
    const readers = [];
    for (const row of rows) {
      readers.push({
        userId: row.userId,
        name: await nameOf(ctx, row.userId),
        addedAt: row.addedAt,
        notes: notes.filter((n) => n.userId === row.userId).length,
      });
    }
    return { token: book.betaToken ?? null, readers };
  },
});

export const removeReader = mutation({
  args: { bookId: v.id("books"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const me = await requireUserId(ctx);
    await ownBook(ctx, args.bookId, me);
    const row = await ctx.db
      .query("betaReaders")
      .withIndex("by_book_and_user", (q) => q.eq("bookId", args.bookId).eq("userId", args.userId))
      .unique();
    if (row) await ctx.db.delete(row._id);
    return null;
  },
});

// ---------- notes on passages ----------

// Who may leave notes on a chapter: its writers, and beta readers.
async function noteRole(ctx: QueryCtx, chapter: Doc<"chapters">, userId: Id<"users"> | null) {
  if (userId === null) return null;
  const book = await ctx.db.get(chapter.bookId);
  if (!book || book.trashedAt !== undefined) return null;
  if (chapter.authorId === userId || (await canWriteBook(ctx, book, userId))) return { book, writer: true };
  if (chapter.status === "published" && (await isBetaReader(ctx, book._id, userId))) return { book, writer: false };
  return null;
}

// The notes a viewer sees on a chapter: writers see all, a beta reader their own.
export const forChapter = query({
  args: { chapterId: v.id("chapters") },
  handler: async (ctx, args) => {
    const userId = await optionalUserId(ctx);
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter) return null;
    const role = await noteRole(ctx, chapter, userId);
    if (!role) return null;
    const rows = await ctx.db
      .query("notes")
      .withIndex("by_chapter", (q) => q.eq("chapterId", chapter._id))
      .take(500);
    const names = new Map<Id<"users">, string | null>();
    const notes = [];
    for (const row of rows) {
      if (!role.writer && row.userId !== userId) continue;
      if (!names.has(row.userId)) names.set(row.userId, await nameOf(ctx, row.userId));
      notes.push({ ...row, name: names.get(row.userId) ?? null, mine: row.userId === userId });
    }
    return { writer: role.writer, canEdit: chapter.authorId === userId, notes };
  },
});

export const addNote = mutation({
  args: { chapterId: v.id("chapters"), quote: v.string(), before: v.string(), body: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter) throw new Error("Bölüm bulunamadı.");
    const role = await noteRole(ctx, chapter, userId);
    if (!role) throw new Error("Bu bölüme not bırakamazsın.");
    const body = args.body.trim();
    const quote = args.quote.trim();
    if (!body) throw new Error("Not boş olamaz.");
    if (!quote) throw new Error("Önce metinden bir yer seç.");
    if (body.length > MAX_NOTE) throw new Error("Not çok uzun.");
    const noteId = await ctx.db.insert("notes", {
      bookId: chapter.bookId,
      chapterId: chapter._id,
      userId,
      quote: quote.slice(0, MAX_QUOTE),
      before: args.before.slice(-60),
      body,
      resolved: false,
      createdAt: Date.now(),
    });
    // The chapter's writer hears of it, and the writing's owner.
    for (const who of new Set([chapter.authorId, role.book.ownerId])) {
      await notify(ctx, { userId: who, kind: "note", actorId: userId, bookId: chapter.bookId, chapterId: chapter._id });
    }
    return noteId;
  },
});

export const resolveNote = mutation({
  args: { noteId: v.id("notes"), resolved: v.boolean() },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const note = await ctx.db.get(args.noteId);
    if (!note) return null;
    const chapter = await ctx.db.get(note.chapterId);
    const role = chapter ? await noteRole(ctx, chapter, userId) : null;
    if (!role?.writer) throw new Error("Notları yalnızca yazarlar kapatır.");
    // A spelling suggestion opened again is no longer taken or turned down.
    await ctx.db.patch(note._id, { resolved: args.resolved, ...(args.resolved ? {} : { outcome: undefined }) });
    return null;
  },
});

export const removeNote = mutation({
  args: { noteId: v.id("notes") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const note = await ctx.db.get(args.noteId);
    if (!note) return null;
    const chapter = await ctx.db.get(note.chapterId);
    const role = chapter ? await noteRole(ctx, chapter, userId) : null;
    if (note.userId !== userId && !role?.writer) throw new Error("Bu notu silemezsin.");
    await ctx.db.delete(note._id);
    return null;
  },
});
