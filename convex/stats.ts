import { query } from "./lib/functions";
import { v } from "convex/values";
import { components } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { canWriteBook, optionalUserId } from "./access";
import { wordsIn } from "./versions";
import { takeBounded } from "./lib/bounded";

// How a writing is read, for its writers: readers chapter by chapter along
// the main line (where they stop), the branches, and reads over time. Reads
// are those of signed-in readers who opened a chapter.

const MAX_CHAPTERS = 400;
const MAX_READS_PER_CHAPTER = 5000;
const MAX_TIMES = 4000;

export const forBook = query({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    const userId = await optionalUserId(ctx);
    const book = await ctx.db.get(args.bookId);
    if (!book || userId === null || !(await canWriteBook(ctx, book, userId))) return null;

    // Chapters come with their whole text, so stop before the read budget
    // is gone; the reads and comments below need room too.
    const chapters = (
      await takeBounded(
        ctx,
        ctx.db.query("chapters").withIndex("by_book", (q) => q.eq("bookId", book._id)),
        MAX_CHAPTERS,
        6 * 1024 * 1024,
      )
    ).rows.filter((c) => c.status === "published");
    const byId = new Map(chapters.map((c) => [c._id, c]));

    // The main line: from the first chapter, the chosen continuation each step.
    const mainLine: Doc<"chapters">[] = [];
    let at = book.rootChapterId ? byId.get(book.rootChapterId) : chapters.find((c) => c.parentChapterId === undefined && c.isCanonical);
    const seen = new Set<Id<"chapters">>();
    while (at && !seen.has(at._id)) {
      seen.add(at._id);
      mainLine.push(at);
      const parentId: Id<"chapters"> = at._id;
      const children = chapters.filter((c) => c.parentChapterId === parentId);
      at = children.find((c) => c.isCanonical) ?? children[0];
    }

    const everyone = new Set<Id<"users">>();
    const times: number[] = [];
    let totalReads = 0;
    // A query may read about 32 000 documents: what the chapters leave is
    // shared between them, for their reads and comments.
    const docsLeft = (await ctx.meta.getTransactionMetrics()).documentsRead.remaining;
    const share = Math.max(10, Math.min(MAX_READS_PER_CHAPTER, Math.floor((docsLeft - 200) / (2 * Math.max(1, chapters.length)))));
    const measure = async (chapter: Doc<"chapters">) => {
      const reads = await ctx.db
        .query("chapterReads")
        .withIndex("by_chapter", (q) => q.eq("chapterId", chapter._id))
        .take(share);
      const readers = new Set(reads.map((r) => r.userId));
      // The writers' own visits don't count.
      readers.delete(book.ownerId);
      readers.delete(chapter.authorId);
      for (const r of reads) {
        if (!readers.has(r.userId)) continue;
        everyone.add(r.userId);
        totalReads += 1;
        if (times.length < MAX_TIMES) times.push(r.createdAt);
      }
      const comments = await ctx.db
        .query("comments")
        .withIndex("by_target", (q) => q.eq("targetType", "chapter").eq("targetId", chapter._id))
        .take(Math.min(1000, share));
      return {
        _id: chapter._id,
        title: chapter.title,
        words: chapter.words ?? wordsIn(chapter.content),
        readers: readers.size,
        likes: chapter.likeCount,
        comments: comments.length,
      };
    };

    const main = [];
    for (const chapter of mainLine) main.push(await measure(chapter));
    const names = new Map<Id<"users">, string | null>();
    const branches = [];
    for (const chapter of chapters) {
      if (seen.has(chapter._id)) continue;
      if (!names.has(chapter.authorId)) {
        names.set(
          chapter.authorId,
          (await ctx.runQuery(components.authUsername.public.getUsername, { userId: chapter.authorId })) as string | null,
        );
      }
      branches.push({ ...(await measure(chapter)), authorName: names.get(chapter.authorId) ?? null });
    }
    branches.sort((a, b) => b.readers - a.readers);

    return {
      bookTitle: book.title,
      readers: everyone.size,
      reads: totalReads,
      likes: chapters.reduce((s, c) => s + c.likeCount, 0) + book.likeCount,
      comments: main.concat(branches).reduce((s, c) => s + c.comments, 0),
      mainLine: main,
      branches: branches.slice(0, 50),
      readTimes: times,
    };
  },
});
