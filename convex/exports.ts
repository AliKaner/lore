import { query } from "./lib/functions";
import { v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import type { Doc, Id } from "./_generated/dataModel";
import { optionalUserId } from "./access";
import { components } from "./_generated/api";
import { withoutAuthorNotes } from "./chapters";
import { takeBounded } from "./lib/bounded";

type Chapter = Doc<"chapters">;

const MAX_EXPORT_CHAPTERS = 1000;

// A writer's writings, a page at a time, for the backup that exports each.
export const myBooksPage = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return { page: [], isDone: true, continueCursor: "" };
    const result = await ctx.db
      .query("books")
      .withIndex("by_owner", (q) => q.eq("ownerId", userId))
      .order("desc")
      .paginate(args.paginationOpts);
    return {
      ...result,
      page: result.page.filter((b) => b.trashedAt === undefined).map((b) => ({ _id: b._id, title: b.title })),
    };
  },
});

// Everything a writer needs to take a writing with them: the book and its
// chapters in reading order (depth-first, the main line first at every
// fork), each marked with its depth and whether it is on the main line.
// Only the owner may export; others' drafts in the book are left out.
export const bookForExport = query({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    const userId = await optionalUserId(ctx);
    const book = await ctx.db.get(args.bookId);
    if (!book || userId === null || book.ownerId !== userId) return null;

    const { rows: all, more } = await takeBounded(
      ctx,
      ctx.db.query("chapters").withIndex("by_book", (q) => q.eq("bookId", args.bookId)),
      MAX_EXPORT_CHAPTERS,
    );
    // Better to say so than to hand over a book with its end cut off.
    if (more) throw new Error("Bu yazı tek seferde dışa aktarılamayacak kadar büyük.");
    const visible = all.filter((c) => c.status === "published" || c.authorId === userId);

    const children = new Map<string, Chapter[]>();
    for (const chapter of visible) {
      const key = chapter.parentChapterId ?? "root";
      const list = children.get(key) ?? [];
      list.push(chapter);
      children.set(key, list);
    }
    for (const list of children.values()) {
      list.sort((a, b) =>
        a.isCanonical === b.isCanonical ? a.order - b.order : a.isCanonical ? -1 : 1,
      );
    }

    const ordered: {
      _id: Id<"chapters">;
      title: string;
      content: string;
      status: "draft" | "published";
      depth: number;
      onMainLine: boolean;
      byOwner: boolean;
    }[] = [];
    const walk = (parent: string, depth: number, mainLine: boolean) => {
      for (const chapter of children.get(parent) ?? []) {
        const onMainLine = mainLine && chapter.isCanonical;
        ordered.push({
          _id: chapter._id,
          title: chapter.title,
          // Other people's private margin notes are not the owner's to take.
          content: chapter.authorId === userId ? chapter.content : withoutAuthorNotes(chapter.content),
          status: chapter.status,
          depth,
          onMainLine,
          byOwner: chapter.authorId === userId,
        });
        walk(chapter._id, depth + 1, onMainLine);
      }
    };
    walk("root", 0, true);

    // For the e-book: who wrote it and its cover.
    const author: string | null = await ctx.runQuery(components.authUsername.public.getUsername, { userId });
    const coverUrl = book.coverStorageId ? await ctx.storage.getUrl(book.coverStorageId) : null;

    return {
      book: {
        _id: book._id,
        title: book.title,
        description: book.description,
        kind: book.kind ?? "book",
        visibility: book.visibility,
        createdAt: book.createdAt,
        language: book.language ?? null,
        author,
        coverUrl,
      },
      chapters: ordered,
    };
  },
});
