import { mutation, query, type MutationCtx, type QueryCtx } from "./lib/functions";
import { v } from "convex/values";
import { components } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { canWriteBook, isGroupReader, optionalUserId } from "./access";
import { assertChapterSize } from "./chapters";
import { notify } from "./notifications";
import { change } from "./replace";
import { rateLimiter } from "./rateLimit";
import { requireUserId } from "./users";

// Spelling suggestions: a reading-group reader selects a mistake in a shared
// writing and proposes the words that should stand there. It is stored as a
// note (convex/beta.ts) that also carries the `suggestion`, so the writer
// sees it beside every other note; here it can be taken (the replacement is
// made in the chapter text) or turned down. "Mark seen" is the notes'
// ordinary resolve.

const MAX_QUOTE = 400;
const MAX_SUGGESTION = 400;
const MAX_COMMENT = 500;
// Waiting suggestions one reader may have on one writing.
const MAX_OPEN = 200;
const MAX_INBOX = 200;

type Node = { type?: string; text?: string; content?: Node[] };

const squash = (s: string) => s.replace(/\s+/gu, "");

// Puts `suggestion` where `quote` stands in a Tiptap document, when there is
// exactly one such place. The words must lie inside one run of text (a quote
// reaching across bold or a paragraph break isn't found). Several places are
// told apart by the words that came before (`before`, as a note keeps it);
// if that doesn't settle it the answer is "ambiguous", never a guess.
export function replaceQuote(content: string, quote: string, before: string, suggestion: string) {
  let doc: Node;
  try {
    doc = JSON.parse(content) as Node;
  } catch {
    return "missing" as const;
  }
  const runs: Node[] = [];
  const walk = (node: Node) => {
    if (node.type === "text" && typeof node.text === "string") runs.push(node);
    node.content?.forEach(walk);
  };
  walk(doc);
  const flat = squash(runs.map((run) => run.text!).join(""));
  const wanted = squash(before);
  const hits: { run: Node; at: number; after: number }[] = [];
  let seen = 0;
  for (const run of runs) {
    const text = run.text!;
    for (let at = text.indexOf(quote); at >= 0; at = text.indexOf(quote, at + 1)) {
      hits.push({ run, at, after: seen + squash(text.slice(0, at)).length });
    }
    seen += squash(text).length;
  }
  if (hits.length === 0) return "missing" as const;
  let pick = hits.length === 1 ? hits[0] : undefined;
  if (!pick && wanted) {
    const same = hits.filter((hit) => flat.slice(Math.max(0, hit.after - wanted.length), hit.after) === wanted);
    if (same.length === 1) pick = same[0];
  }
  if (!pick) return "ambiguous" as const;
  pick.run.text = pick.run.text!.slice(0, pick.at) + suggestion + pick.run.text!.slice(pick.at + quote.length);
  return JSON.stringify(doc);
}

async function nameOf(ctx: QueryCtx, userId: Id<"users">) {
  return (await ctx.runQuery(components.authUsername.public.getUsername, { userId })) as string | null;
}

// The writing a reader may leave suggestions on in this chapter: it is
// published, the writing is not in the trash, and the reader sits in a group
// it is shared with without writing in it themselves.
async function suggestibleBook(ctx: QueryCtx, chapter: Doc<"chapters">, userId: Id<"users"> | null) {
  if (userId === null || chapter.status !== "published" || chapter.authorId === userId) return null;
  const book = await ctx.db.get(chapter.bookId);
  if (!book || book.trashedAt !== undefined || (await canWriteBook(ctx, book, userId))) return null;
  return (await isGroupReader(ctx, book._id, userId)) ? book : null;
}

// Those who write a chapter: its author, and the writing's owner and co-authors.
async function writesChapter(ctx: QueryCtx, chapter: Doc<"chapters">, userId: Id<"users">) {
  if (chapter.authorId === userId) return true;
  const book = await ctx.db.get(chapter.bookId);
  return book !== null && (await canWriteBook(ctx, book, userId));
}

// Whether the viewer is offered "report a spelling mistake" in this chapter.
export const canSuggest = query({
  args: { chapterId: v.id("chapters") },
  handler: async (ctx, args) => {
    const userId = await optionalUserId(ctx);
    const chapter = await ctx.db.get(args.chapterId);
    return chapter !== null && (await suggestibleBook(ctx, chapter, userId)) !== null;
  },
});

export const add = mutation({
  args: {
    chapterId: v.id("chapters"),
    quote: v.string(),
    before: v.string(),
    suggestion: v.string(),
    comment: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const chapter = await ctx.db.get(args.chapterId);
    const book = chapter ? await suggestibleBook(ctx, chapter, userId) : null;
    if (!chapter || !book) throw new Error("Bu bölüme öneri bırakamazsın.");
    const quote = args.quote.trim();
    const suggestion = args.suggestion.trim();
    const comment = args.comment?.trim() ?? "";
    if (!quote) throw new Error("Önce metinden bir yer seç.");
    if (!suggestion) throw new Error("Doğru yazımı yaz.");
    if (quote.length > MAX_QUOTE) throw new Error("Seçim en fazla 400 karakter olabilir.");
    if (suggestion.length > MAX_SUGGESTION) throw new Error("Öneri en fazla 400 karakter olabilir.");
    if (suggestion === quote) throw new Error("Öneri seçilen metinle aynı.");
    if (comment.length > MAX_COMMENT) throw new Error("Not çok uzun.");
    const open = await ctx.db
      .query("notes")
      .withIndex("by_book_and_user_and_resolved", (q) => q.eq("bookId", book._id).eq("userId", userId).eq("resolved", false))
      .take(MAX_OPEN);
    if (open.length >= MAX_OPEN) throw new Error("Bu yazıda yanıt bekleyen çok fazla önerin var.");
    if (!(await rateLimiter.limit(ctx, "typoSuggest", { key: userId })).ok) {
      throw new Error("Çok fazla öneri bıraktın, birazdan tekrar dene.");
    }
    const noteId = await ctx.db.insert("notes", {
      bookId: book._id,
      chapterId: chapter._id,
      userId,
      quote,
      before: args.before.slice(-60),
      body: comment,
      suggestion,
      resolved: false,
      createdAt: Date.now(),
    });
    // The chapter's writer hears of it, and the writing's owner.
    for (const who of new Set([chapter.authorId, book.ownerId])) {
      await notify(ctx, { userId: who, kind: "note", actorId: userId, bookId: book._id, chapterId: chapter._id });
    }
    return noteId;
  },
});

// The writers' inbox for a writing: the suggestions still waiting, newest
// first, with who left each. `canApply` is whether the viewer may change that
// chapter's text (only its author may).
export const forBook = query({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    const userId = await optionalUserId(ctx);
    const book = await ctx.db.get(args.bookId);
    if (!book || !(await canWriteBook(ctx, book, userId))) return null;
    const rows = (
      await ctx.db
        .query("notes")
        .withIndex("by_book_and_resolved", (q) => q.eq("bookId", book._id).eq("resolved", false))
        .order("desc")
        .take(MAX_INBOX)
    ).filter((note) => note.suggestion !== undefined);
    const chapters = new Map<Id<"chapters">, Doc<"chapters"> | null>();
    const names = new Map<Id<"users">, string | null>();
    const suggestions = [];
    for (const note of rows) {
      if (!chapters.has(note.chapterId)) chapters.set(note.chapterId, await ctx.db.get(note.chapterId));
      const chapter = chapters.get(note.chapterId);
      if (!chapter) continue;
      if (!names.has(note.userId)) names.set(note.userId, await nameOf(ctx, note.userId));
      suggestions.push({
        _id: note._id,
        chapterId: chapter._id,
        chapterTitle: chapter.title,
        quote: note.quote,
        suggestion: note.suggestion!,
        comment: note.body || null,
        readerName: names.get(note.userId) ?? null,
        createdAt: note.createdAt,
        canApply: chapter.authorId === userId,
      });
    }
    return suggestions;
  },
});

// Loads an open suggestion the viewer writes the chapter of.
async function openSuggestion(ctx: MutationCtx, noteId: Id<"notes">, userId: Id<"users">) {
  const note = await ctx.db.get(noteId);
  const chapter = note ? await ctx.db.get(note.chapterId) : null;
  if (!note || !chapter || note.suggestion === undefined) throw new Error("Bu öneri bulunamadı.");
  if (!(await writesChapter(ctx, chapter, userId))) throw new Error("Önerileri yalnızca yazarlar yanıtlar.");
  if (note.resolved) throw new Error("Bu öneri zaten yanıtlandı.");
  return { note, chapter, suggestion: note.suggestion };
}

// Takes the suggestion: its words replace the quote in the chapter, the old
// text going to the chapter's history. Only the chapter's author changes its
// text; and only where the quote stands once (or, among several, once after
// the same words), so nothing is ever replaced by guesswork.
export const accept = mutation({
  args: { noteId: v.id("notes") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const { note, chapter, suggestion } = await openSuggestion(ctx, args.noteId, userId);
    if (chapter.authorId !== userId) throw new Error("Bu bölümün metnini yalnızca yazarı değiştirebilir.");
    const next = replaceQuote(chapter.content, note.quote, note.before, suggestion);
    if (next === "missing") throw new Error("Önerinin yeri metinde artık bulunamadı; metin değişmiş olabilir.");
    if (next === "ambiguous") throw new Error("Bu öneri metinde birden fazla yerde geçiyor; elle düzelt.");
    assertChapterSize(undefined, next);
    await change(ctx, chapter, next, userId);
    await ctx.db.patch(note._id, { resolved: true, outcome: "accepted" });
    return null;
  },
});

export const decline = mutation({
  args: { noteId: v.id("notes") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const { note } = await openSuggestion(ctx, args.noteId, userId);
    await ctx.db.patch(note._id, { resolved: true, outcome: "declined" });
    return null;
  },
});
