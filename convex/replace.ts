import { mutation, query, type QueryCtx } from "./lib/functions";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { canWriteBook, optionalUserId } from "./access";
import { requireUserId } from "./users";
import { snapshotBeforeChange, wordsIn } from "./versions";
import { searchTextOf } from "./searchText";
import { assertChapterSize } from "./chapters";
import { takeBounded } from "./lib/bounded";
import { recordDeskChange } from "./desk";
import { recordWriting } from "./goals";

// Find and replace across a whole writing: a character renamed, a place
// respelled. Only the writer's own chapters change; each one's previous
// text goes into its version history first. A match is found inside one
// run of text (a word split by bold in the middle isn't).

const MAX_CHAPTERS = 400;
// What an apply leaves unread: its changes are written too.
const WRITE_ROOM_BYTES = 6 * 1024 * 1024;
// Chapters changed per call; the client calls again while there are more.
const APPLY_BATCH = 40;

const options = {
  bookId: v.id("books"),
  find: v.string(),
  matchCase: v.boolean(),
  wholeWord: v.boolean(),
};

type Node = { type?: string; text?: string; content?: Node[] };

function pattern(find: string, matchCase: boolean, wholeWord: boolean) {
  const escaped = find.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const body = wholeWord ? `(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])` : escaped;
  return new RegExp(body, matchCase ? "gu" : "giu");
}

function textNodes(doc: Node, visit: (node: Node) => void) {
  if (doc.type === "text" && typeof doc.text === "string") visit(doc);
  doc.content?.forEach((child) => textNodes(child, visit));
}

function parse(content: string): Node | null {
  try {
    return JSON.parse(content) as Node;
  } catch {
    return null;
  }
}

// Matches in a chapter, with a few lines of context.
function scan(content: string, re: RegExp) {
  const doc = parse(content);
  if (!doc) return { count: 0, snippets: [] as { before: string; match: string; after: string }[] };
  let count = 0;
  const snippets: { before: string; match: string; after: string }[] = [];
  textNodes(doc, (node) => {
    for (const m of node.text!.matchAll(re)) {
      count += 1;
      if (snippets.length < 3) {
        const at = m.index ?? 0;
        snippets.push({
          before: node.text!.slice(Math.max(0, at - 40), at),
          match: m[0],
          after: node.text!.slice(at + m[0].length, at + m[0].length + 40),
        });
      }
    }
  });
  return { count, snippets };
}

async function writable(ctx: QueryCtx, bookId: Id<"books">, userId: Id<"users"> | null) {
  const book = await ctx.db.get(bookId);
  if (!book || !(await canWriteBook(ctx, book, userId))) return null;
  return book;
}

export const preview = query({
  args: options,
  handler: async (ctx, args) => {
    const userId = await optionalUserId(ctx);
    const book = await writable(ctx, args.bookId, userId);
    if (!book) return null;
    if (args.find.trim().length === 0) return { chapters: [], total: 0, othersCount: 0 };
    const re = pattern(args.find, args.matchCase, args.wholeWord);
    const { rows: chapters } = await takeBounded(
      ctx,
      ctx.db.query("chapters").withIndex("by_book", (q) => q.eq("bookId", book._id)),
      MAX_CHAPTERS,
    );
    const out = [];
    let othersCount = 0;
    for (const chapter of chapters) {
      const { count, snippets } = scan(chapter.content, re);
      if (count === 0) continue;
      // Other people's chapters are theirs to change.
      if (chapter.authorId !== userId) {
        othersCount += count;
        continue;
      }
      out.push({ _id: chapter._id, title: chapter.title, status: chapter.status, count, snippets });
    }
    return { chapters: out, total: out.reduce((s, c) => s + c.count, 0), othersCount };
  },
});

export const apply = mutation({
  args: { ...options, replace: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const book = await writable(ctx, args.bookId, userId);
    if (!book) throw new Error("Bu yazıda değişiklik yapamazsın.");
    if (args.find.trim().length === 0) throw new Error("Aranacak bir şey yaz.");
    if (args.replace.length > 500 || args.find.length > 500) throw new Error("Metin çok uzun.");
    const re = pattern(args.find, args.matchCase, args.wholeWord);
    // Only the writer's own chapters change, so only they are read.
    const { rows: mine, more: cut } = await takeBounded(
      ctx,
      ctx.db
        .query("chapters")
        .withIndex("by_book_and_author", (q) => q.eq("bookId", book._id).eq("authorId", userId)),
      MAX_CHAPTERS,
      WRITE_ROOM_BYTES,
    );

    let changedChapters = 0;
    let replacements = 0;
    let more = false;
    for (const chapter of mine) {
      const doc = parse(chapter.content);
      if (!doc) continue;
      let here = 0;
      textNodes(doc, (node) => {
        node.text = node.text!.replace(re, () => {
          here += 1;
          return args.replace;
        });
      });
      // Empty text nodes aren't allowed in a document.
      const prune = (node: Node) => {
        if (node.content) {
          node.content = node.content.filter((c) => !(c.type === "text" && c.text === ""));
          node.content.forEach(prune);
        }
      };
      prune(doc);
      if (here === 0) continue;
      const next = JSON.stringify(doc);
      assertChapterSize(undefined, next);
      // Each change writes the new text and keeps the old in the history.
      const room = (await ctx.meta.getTransactionMetrics()).bytesWritten.remaining;
      if (changedChapters === APPLY_BATCH || room < (next.length + chapter.content.length) * 3 + 256 * 1024) {
        more = true;
        break;
      }
      await change(ctx, chapter, next, userId);
      changedChapters += 1;
      replacements += here;
    }
    // Chapters left unread are met on the next call, if this one got anywhere.
    return { changedChapters, replacements, more: more || (cut && changedChapters > 0) };
  },
});

export async function change(
  ctx: import("./lib/functions").MutationCtx,
  chapter: Doc<"chapters">,
  content: string,
  userId: Id<"users">,
) {
  await snapshotBeforeChange(ctx, chapter, { content }, true);
  const before = chapter.words ?? wordsIn(chapter.content);
  const after = wordsIn(content);
  await ctx.db.patch(chapter._id, { content, searchText: searchTextOf(content), words: after, updatedAt: Date.now() });
  await recordDeskChange(ctx, chapter.bookId, chapter, { words: after - before, chapters: 0, touched: false });
  await recordWriting(ctx, userId, after - before);
}
