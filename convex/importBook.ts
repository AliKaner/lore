import { mutation } from "./lib/functions";
import { v } from "convex/values";
import { requireUserId } from "./users";
import { bookLanguageValidator, writingKindValidator } from "./writingKinds";
import { rateLimiter } from "./rateLimit";
import { ensureBookWorld } from "./worldLinks";
import { wordsIn } from "./versions";
import { searchTextOf } from "./searchText";
import { recordDeskChange } from "./desk";
import { assertChapterSize } from "./chapters";
import type { Id } from "./_generated/dataModel";

const MAX_CHAPTERS = 200;
// One transaction writes at most 16 MiB, the text and its search words both.
const MAX_TOTAL_CHARS = 5_000_000;

// Brings a manuscript in as a new private writing, all its chapters in one
// go: either the whole book exists afterwards or nothing does (a failure
// rolls the transaction back), and it counts as one new book for the rate
// limit instead of one write per chapter. Chapters follow one another, all
// published, like the ones written by hand; the words are not "written
// today" (see `imported` in chapters.create).
export const create = mutation({
  args: {
    title: v.string(),
    description: v.optional(v.string()),
    kind: v.optional(writingKindValidator),
    language: v.optional(bookLanguageValidator),
    chapters: v.array(v.object({ title: v.string(), content: v.string() })),
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    if (!(await rateLimiter.limit(ctx, "bookCreate", { key: userId })).ok) {
      throw new Error("Çok fazla yeni kitap açtın, birazdan tekrar dene.");
    }
    if (args.title.length > 160) throw new Error("Başlık en fazla 160 karakter olabilir.");
    if (args.description !== undefined && args.description.length > 4000) {
      throw new Error("Açıklama en fazla 4000 karakter olabilir.");
    }
    if (args.chapters.length === 0) throw new Error("İçe aktarılacak bölüm yok.");
    if (args.chapters.length > MAX_CHAPTERS) {
      throw new Error("Bir seferde en fazla 200 bölüm içe aktarılabilir.");
    }
    let total = 0;
    for (const chapter of args.chapters) {
      assertChapterSize(chapter.title, chapter.content);
      total += chapter.content.length;
    }
    if (total > MAX_TOTAL_CHARS) throw new Error("Bu dosya tek seferde içe aktarılamayacak kadar büyük.");

    const now = Date.now();
    const bookId = await ctx.db.insert("books", {
      title: args.title,
      description: args.description,
      ownerId: userId,
      kind: args.kind ?? "book",
      language: args.language,
      visibility: "private",
      likeCount: 0,
      popScore: 0,
      shareCount: 0,
      createdAt: now,
    });
    const created = await ctx.db.get(bookId);
    if (created) await ensureBookWorld(ctx, created);

    let parent: Id<"chapters"> | undefined;
    let words = 0;
    for (const chapter of args.chapters) {
      const chapterWords = wordsIn(chapter.content);
      words += chapterWords;
      const chapterId: Id<"chapters"> = await ctx.db.insert("chapters", {
        bookId,
        parentChapterId: parent,
        authorId: userId,
        title: chapter.title,
        content: chapter.content,
        searchText: searchTextOf(chapter.content),
        order: 0,
        isCanonical: true,
        status: "published",
        words: chapterWords,
        updatedAt: now,
        likeCount: 0,
        shareCount: 0,
        createdAt: now,
        // Nobody follows a private writing; nothing to announce.
        announcedAt: now,
      });
      if (parent === undefined) await ctx.db.patch(bookId, { rootChapterId: chapterId });
      parent = chapterId;
    }
    // The desk's numbers, once for the whole book.
    await recordDeskChange(ctx, bookId, { _id: parent!, authorId: userId }, {
      words,
      chapters: args.chapters.length,
      touched: true,
    });
    return bookId;
  },
});
