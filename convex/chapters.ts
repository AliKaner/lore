import { internalMutation, mutation, query } from "./lib/functions";
import { v } from "convex/values";
import { components, internal } from "./_generated/api";
import { requireUserId } from "./users";
import { isOpenToBranches } from "./writingKinds";
import { canViewChapter, isMember, optionalUserId, viewableBook } from "./access";
import { snapshotBeforeChange, wordsIn } from "./versions";
import { searchTextOf } from "./searchText";
import { recordDeskChange } from "./desk";
import { recordWriting } from "./goals";
import { announceChapter, notify } from "./notifications";
import { rateLimiter } from "./rateLimit";
import { takeBounded } from "./lib/bounded";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./lib/functions";

type RichNode = { marks?: { type: string }[]; content?: RichNode[] };

function stripNotes(node: RichNode) {
  if (node.marks) {
    node.marks = node.marks.filter((mark) => mark.type !== "authorNote");
    if (node.marks.length === 0) delete node.marks;
  }
  node.content?.forEach(stripNotes);
}

// Author notes are the writer's private margin: they stay in the stored text
// but are removed before anyone else receives it.
export function withoutAuthorNotes(content: string): string {
  if (!content.includes('"authorNote"')) return content;
  try {
    const doc = JSON.parse(content) as RichNode;
    stripNotes(doc);
    return JSON.stringify(doc);
  } catch {
    return content;
  }
}

function forViewer(chapter: Doc<"chapters">, viewerId: Id<"users"> | null) {
  return chapter.authorId === viewerId
    ? chapter
    : { ...chapter, content: withoutAuthorNotes(chapter.content) };
}

// A chapter without its text, for lists and trees: titles, status and words
// are all they show. The text comes through `get`.
export type ChapterSummary = Omit<Doc<"chapters">, "content" | "searchText"> & { words: number };

export function chapterSummary(chapter: Doc<"chapters">): ChapterSummary {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { content, searchText, ...rest } = chapter;
  return { ...rest, words: chapter.words ?? wordsIn(content) };
}

export const MAX_TITLE = 200;
export const MAX_CONTENT = 900_000;
// However many people write under one chapter, the book stays readable.
const MAX_CHILDREN = 50;
const MAX_BRANCHES_PER_AUTHOR = 30;
const MAX_TREE = 500;
const MAX_LIST = 200;

export function assertChapterSize(title: string | undefined, content: string | undefined) {
  if (title !== undefined && title.length > MAX_TITLE) {
    throw new Error("Bölüm başlığı en fazla 200 karakter olabilir.");
  }
  if (content !== undefined && content.length > MAX_CONTENT) {
    throw new Error("Bu bölüm çok uzun; daha küçük bölümlere ayır.");
  }
}

function assertNotHidden(chapter: Doc<"chapters">) {
  if (chapter.hiddenByOwner) {
    throw new Error("Bu dalı kitabın sahibi gizledi; yeniden yayımlayamazsın.");
  }
}

async function assertCanBranch(
  ctx: MutationCtx,
  book: Doc<"books">,
  userId: Id<"users">,
  parent: Doc<"chapters"> | null,
) {
  if (book.ownerId === userId) return;
  // Co-authors write in it as its owner does, but not while it is in the trash.
  if (book.trashedAt === undefined && (await isMember(ctx, book._id, userId))) return;
  if (!isOpenToBranches(book)) {
    throw new Error("Bu yazıya yalnızca yazarı ekleme yapabilir.");
  }
  if (book.visibility !== "public") {
    throw new Error("Bu kitaba dal ekleyemezsin.");
  }
  if (parent === null) {
    throw new Error("Kök bölümü sadece kitabın sahibi yazabilir.");
  }
  if (parent.status !== "published") {
    throw new Error("Sadece yayınlanmış bir bölümden kendi dalını açabilirsin.");
  }
  const mine = await takeBounded(
    ctx,
    ctx.db
      .query("chapters")
      .withIndex("by_book_and_author", (q) => q.eq("bookId", book._id).eq("authorId", userId)),
    MAX_BRANCHES_PER_AUTHOR,
  );
  if (mine.more || mine.rows.length >= MAX_BRANCHES_PER_AUTHOR) {
    throw new Error("Bu kitapta en fazla 30 dal açabilirsin.");
  }
}

export const create = mutation({
  args: {
    bookId: v.id("books"),
    parentChapterId: v.optional(v.id("chapters")),
    title: v.string(),
    content: v.string(),
    status: v.union(v.literal("draft"), v.literal("published")),
    // Brought in from a file: not words written today.
    imported: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    if (!(await rateLimiter.limit(ctx, "chapterWrite", { key: userId })).ok) {
      throw new Error("Çok hızlı yeni bölüm açıyorsun, birazdan tekrar dene.");
    }
    const book = await ctx.db.get(args.bookId);
    if (!book) throw new Error("Kitap bulunamadı.");
    // The parent must be a chapter of this very book, for everyone: a parent
    // from elsewhere would let a branch notify strangers.
    const parent = args.parentChapterId === undefined ? null : await ctx.db.get(args.parentChapterId);
    if (args.parentChapterId !== undefined && (parent === null || parent.bookId !== args.bookId)) {
      throw new Error("Bölüm bulunamadı.");
    }
    await assertCanBranch(ctx, book, userId, parent);
    assertChapterSize(args.title, args.content);

    const siblings = await takeBounded(
      ctx,
      ctx.db
        .query("chapters")
        .withIndex("by_book_and_parent", (q) =>
          q.eq("bookId", args.bookId).eq("parentChapterId", args.parentChapterId),
        )
        .order("desc"),
      MAX_CHILDREN,
    );
    if (siblings.more || siblings.rows.length >= MAX_CHILDREN) {
      throw new Error("Bu bölümün altında en fazla 50 dal olabilir.");
    }

    const now = Date.now();
    const words = wordsIn(args.content);
    const chapterId = await ctx.db.insert("chapters", {
      bookId: args.bookId,
      parentChapterId: args.parentChapterId,
      authorId: userId,
      title: args.title,
      content: args.content,
      searchText: searchTextOf(args.content),
      order: siblings.rows.reduce((next, c) => Math.max(next, c.order + 1), 0),
      isCanonical: siblings.rows.length === 0,
      status: args.status,
      words,
      updatedAt: now,
      likeCount: 0,
      shareCount: 0,
      createdAt: now,
    });

    if (args.parentChapterId === undefined && book.rootChapterId === undefined) {
      await ctx.db.patch(args.bookId, { rootChapterId: chapterId });
    }
    await recordDeskChange(ctx, args.bookId, { _id: chapterId, authorId: userId }, {
      words,
      chapters: 1,
      touched: true,
    });
    if (!args.imported) await recordWriting(ctx, userId, words);
    const created = await ctx.db.get(chapterId);
    if (created) await announceChapter(ctx, created);

    return chapterId;
  },
});

export const get = query({
  args: { chapterId: v.id("chapters") },
  handler: async (ctx, args) => {
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter) return null;
    const userId = await optionalUserId(ctx);
    return (await canViewChapter(ctx, chapter, userId)) ? forViewer(chapter, userId) : null;
  },
});

export const listChildren = query({
  args: { bookId: v.id("books"), parentChapterId: v.optional(v.id("chapters")) },
  handler: async (ctx, args) => {
    const userId = await optionalUserId(ctx);
    if ((await viewableBook(ctx, args.bookId, userId)) === null) return [];
    const { rows } = await takeBounded(
      ctx,
      ctx.db
        .query("chapters")
        .withIndex("by_book_and_parent", (q) =>
          q.eq("bookId", args.bookId).eq("parentChapterId", args.parentChapterId),
        )
        .order("asc"),
      MAX_LIST,
    );
    return rows
      .filter((c) => c.status === "published" || c.authorId === userId)
      .map(chapterSummary);
  },
});

export const getTree = query({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    const userId = await optionalUserId(ctx);
    if ((await viewableBook(ctx, args.bookId, userId)) === null) return [];
    const { rows } = await takeBounded(
      ctx,
      ctx.db.query("chapters").withIndex("by_book", (q) => q.eq("bookId", args.bookId)),
      MAX_TREE,
    );
    return rows
      .filter((c) => c.status === "published" || c.authorId === userId)
      .map(chapterSummary);
  },
});

export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const { rows } = await takeBounded(
      ctx,
      ctx.db.query("chapters").withIndex("by_author", (q) => q.eq("authorId", userId)).order("desc"),
      MAX_LIST,
    );
    return rows.map(chapterSummary);
  },
});

export const update = mutation({
  args: {
    chapterId: v.id("chapters"),
    title: v.optional(v.string()),
    content: v.optional(v.string()),
    status: v.optional(v.union(v.literal("draft"), v.literal("published"))),
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    if (!(await rateLimiter.limit(ctx, "chapterAutosave", { key: userId })).ok) {
      throw new Error("Çok hızlı gidiyorsun, birazdan tekrar dene.");
    }
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter || chapter.authorId !== userId) {
      throw new Error("Bu bölümü düzenleyemezsin.");
    }
    assertChapterSize(args.title, args.content);
    if (args.status === "published") assertNotHidden(chapter);
    const { chapterId, ...patch } = args;
    await snapshotBeforeChange(ctx, chapter, patch);
    const textChanged =
      (patch.content !== undefined && patch.content !== chapter.content) ||
      (patch.title !== undefined && patch.title !== chapter.title);
    const before = chapter.words ?? wordsIn(chapter.content);
    const after = patch.content !== undefined ? wordsIn(patch.content) : before;
    await ctx.db.patch(chapterId, {
      ...patch,
      // Only a changed text pays for new search words.
      ...(patch.content !== undefined && patch.content !== chapter.content ? { searchText: searchTextOf(patch.content) } : {}),
      words: after,
      ...(textChanged ? { updatedAt: Date.now() } : {}),
    });
    await recordDeskChange(ctx, chapter.bookId, chapter, {
      words: after - before,
      chapters: 0,
      touched: textChanged || patch.status !== undefined,
    });
    await recordWriting(ctx, userId, after - before);
    // Only a draft going out is news; saving a live chapter is not.
    if (chapter.status === "draft" && patch.status === "published") {
      const updated = await ctx.db.get(chapterId);
      if (updated) await announceChapter(ctx, updated);
    }
    return null;
  },
});

// The owner takes a branch down. Its author can't put it back (publishing,
// scheduling) until the owner lets it back with `unhideBranch`.
export const hideBranch = mutation({
  args: { chapterId: v.id("chapters") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter) throw new Error("Bölüm bulunamadı.");
    const book = await ctx.db.get(chapter.bookId);
    if (!book || book.ownerId !== userId) {
      throw new Error("Sadece kitabın sahibi bir dalı gizleyebilir.");
    }
    const theirs = chapter.authorId !== userId;
    await ctx.db.patch(args.chapterId, {
      status: "draft",
      // A set time would put it back out by itself.
      publishAt: undefined,
      publishOpensBook: undefined,
      ...(theirs ? { hiddenByOwner: true } : {}),
    });
    if (theirs) {
      await notify(ctx, { userId: chapter.authorId, kind: "branchHidden", actorId: userId, bookId: book._id, chapterId: chapter._id });
    }
    return null;
  },
});

export const unhideBranch = mutation({
  args: { chapterId: v.id("chapters") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter) throw new Error("Bölüm bulunamadı.");
    const book = await ctx.db.get(chapter.bookId);
    if (!book || book.ownerId !== userId) {
      throw new Error("Sadece kitabın sahibi bir dalı yeniden açabilir.");
    }
    if (chapter.hiddenByOwner) await ctx.db.patch(args.chapterId, { hiddenByOwner: undefined });
    return null;
  },
});

// Branches the owner hid, across their writings, for the moderation page.
export const hiddenBranches = query({
  args: {},
  handler: async (ctx) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return [];
    const books = await ctx.db
      .query("books")
      .withIndex("by_owner", (q) => q.eq("ownerId", userId))
      .order("desc")
      .take(MAX_LIST);
    const out: (ChapterSummary & { bookTitle: string; authorName: string | null })[] = [];
    const names = new Map<Id<"users">, string | null>();
    for (const book of books) {
      if (book.trashedAt !== undefined || out.length >= 100) continue;
      const { rows } = await takeBounded(
        ctx,
        ctx.db
          .query("chapters")
          .withIndex("by_book_and_hidden", (q) => q.eq("bookId", book._id).eq("hiddenByOwner", true)),
        20,
      );
      for (const chapter of rows) {
        if (!names.has(chapter.authorId)) {
          names.set(
            chapter.authorId,
            (await ctx.runQuery(components.authUsername.public.getUsername, { userId: chapter.authorId })) as string | null,
          );
        }
        out.push({ ...chapterSummary(chapter), bookTitle: book.title, authorName: names.get(chapter.authorId) ?? null });
      }
    }
    return out;
  },
});

// Deletes one chapter. Its author or the book's owner may do it, but only for
// a chapter nothing continues from — deleting the middle of a story would
// orphan every branch below it.
export const remove = mutation({
  args: { chapterId: v.id("chapters") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter) throw new Error("Bölüm bulunamadı.");
    const book = await ctx.db.get(chapter.bookId);
    if (chapter.authorId !== userId && book?.ownerId !== userId) {
      throw new Error("Bu bölümü silemezsin.");
    }
    const child = await ctx.db
      .query("chapters")
      .withIndex("by_book_and_parent", (q) =>
        q.eq("bookId", chapter.bookId).eq("parentChapterId", chapter._id),
      )
      .first();
    if (child !== null) {
      throw new Error("Bu bölümün devamı var; önce devamındaki bölümleri sil.");
    }

    await ctx.db.delete(chapter._id);

    if (book && book.rootChapterId === chapter._id) {
      await ctx.db.patch(book._id, { rootChapterId: undefined });
    }
    await recordDeskChange(ctx, chapter.bookId, chapter, {
      words: -(chapter.words ?? wordsIn(chapter.content)),
      chapters: -1,
      touched: false,
    });
    if (chapter.isCanonical) {
      const heir = await ctx.db
        .query("chapters")
        .withIndex("by_book_and_parent", (q) =>
          q.eq("bookId", chapter.bookId).eq("parentChapterId", chapter.parentChapterId),
        )
        .first();
      if (heir) await ctx.db.patch(heir._id, { isCanonical: true });
    }

    await ctx.scheduler.runAfter(0, internal.cleanup.purgeTarget, {
      targetType: "chapter",
      targetId: chapter._id,
    });
    return { parentChapterId: chapter.parentChapterId ?? null };
  },
});

export const markCanonical = mutation({
  args: { chapterId: v.id("chapters") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter) throw new Error("Bölüm bulunamadı.");
    const book = await ctx.db.get(chapter.bookId);
    if (!book || book.ownerId !== userId) {
      throw new Error("Sadece kitabın sahibi resmi hattı seçebilir.");
    }
    // Whoever else is canonical here loses it; a parent whose branches can't
    // all be read at once must be thinned out first.
    const { rows: siblings, more } = await takeBounded(
      ctx,
      ctx.db
        .query("chapters")
        .withIndex("by_book_and_parent", (q) =>
          q.eq("bookId", chapter.bookId).eq("parentChapterId", chapter.parentChapterId),
        ),
      MAX_LIST,
    );
    if (more) throw new Error("Bu bölümün altında çok fazla dal var; önce bazılarını gizle ya da sil.");
    for (const sibling of siblings) {
      if (sibling.isCanonical !== (sibling._id === chapter._id)) {
        await ctx.db.patch(sibling._id, {
          isCanonical: sibling._id === chapter._id,
        });
      }
    }
    return null;
  },
});

// Cuts a chapter in two where the writer put the cursor: the text before it
// stays, the rest becomes a new chapter right after it, and whatever came
// after the old chapter now continues from the new one. For long texts that
// arrive as one piece (a classic brought in from a library, say).
export const splitAt = mutation({
  args: {
    chapterId: v.id("chapters"),
    head: v.string(),
    tail: v.string(),
    tailTitle: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    if (!(await rateLimiter.limit(ctx, "chapterWrite", { key: userId })).ok) {
      throw new Error("Çok hızlı yeni bölüm açıyorsun, birazdan tekrar dene.");
    }
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter || chapter.authorId !== userId) throw new Error("Bu bölümü yalnızca yazarı bölebilir.");
    assertChapterSize(args.tailTitle, args.tail);
    assertChapterSize(undefined, args.head);
    const headWords = wordsIn(args.head);
    const tailWords = wordsIn(args.tail);
    if (headWords === 0 || tailWords === 0) throw new Error("Bölünecek bir yer seç: imleç metnin başında ya da sonunda.");

    await snapshotBeforeChange(ctx, chapter, { content: args.head, status: "published" });
    const before = chapter.words ?? wordsIn(chapter.content);
    const now = Date.now();
    await ctx.db.patch(chapter._id, { content: args.head, searchText: searchTextOf(args.head), words: headWords, updatedAt: now });

    const children = await ctx.db
      .query("chapters")
      .withIndex("by_book_and_parent", (q) => q.eq("bookId", chapter.bookId).eq("parentChapterId", chapter._id))
      .take(200);
    const tailId = await ctx.db.insert("chapters", {
      bookId: chapter.bookId,
      parentChapterId: chapter._id,
      authorId: userId,
      title: args.tailTitle.trim() || chapter.title,
      content: args.tail,
      searchText: searchTextOf(args.tail),
      order: 0,
      isCanonical: true,
      status: chapter.status,
      ...(chapter.hiddenByOwner ? { hiddenByOwner: true } : {}),
      words: tailWords,
      updatedAt: now,
      likeCount: 0,
      shareCount: 0,
      createdAt: now,
    });
    for (const child of children) await ctx.db.patch(child._id, { parentChapterId: tailId });

    await recordDeskChange(ctx, chapter.bookId, { _id: tailId, authorId: userId }, {
      words: headWords + tailWords - before,
      chapters: 1,
      touched: true,
    });
    return tailId;
  },
});

const MAX_BRANCH_DELETE = 200;

async function subtree(ctx: MutationCtx | QueryCtx, chapter: Doc<"chapters">) {
  const out: Doc<"chapters">[] = [];
  const queue = [chapter];
  while (queue.length > 0 && out.length <= MAX_BRANCH_DELETE) {
    const next = queue.shift()!;
    out.push(next);
    const children = await ctx.db
      .query("chapters")
      .withIndex("by_book_and_parent", (q) => q.eq("bookId", next.bookId).eq("parentChapterId", next._id))
      .take(MAX_BRANCH_DELETE);
    queue.push(...children);
  }
  return out;
}

// How many chapters follow this one, for the owner deciding to delete it
// with everything after it.
export const continuationCount = query({
  args: { chapterId: v.id("chapters") },
  handler: async (ctx, args) => {
    const userId = await optionalUserId(ctx);
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter || userId === null) return null;
    const book = await ctx.db.get(chapter.bookId);
    if (!book || book.ownerId !== userId) return null;
    return (await subtree(ctx, chapter)).length - 1;
  },
});

// The book's owner deletes a chapter and every chapter that continues from
// it, whoever wrote them.
export const removeWithContinuations = mutation({
  args: { chapterId: v.id("chapters") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter) throw new Error("Bölüm bulunamadı.");
    const book = await ctx.db.get(chapter.bookId);
    if (!book || book.ownerId !== userId) {
      throw new Error("Devamıyla birlikte silmeyi yalnızca yazının sahibi yapabilir.");
    }
    const all = await subtree(ctx, chapter);
    if (all.length > MAX_BRANCH_DELETE) {
      throw new Error("Bu dal bir seferde silinemeyecek kadar büyük; önce uçlarından birkaç bölüm sil.");
    }
    for (const doomed of all) {
      await ctx.db.delete(doomed._id);
      await recordDeskChange(ctx, doomed.bookId, doomed, {
        words: -(doomed.words ?? wordsIn(doomed.content)),
        chapters: -1,
        touched: false,
      });
      await ctx.scheduler.runAfter(0, internal.cleanup.purgeTarget, { targetType: "chapter", targetId: doomed._id });
    }
    if (book.rootChapterId === chapter._id) await ctx.db.patch(book._id, { rootChapterId: undefined });
    if (chapter.isCanonical) {
      const heir = await ctx.db
        .query("chapters")
        .withIndex("by_book_and_parent", (q) => q.eq("bookId", chapter.bookId).eq("parentChapterId", chapter.parentChapterId))
        .first();
      if (heir) await ctx.db.patch(heir._id, { isCanonical: true });
    }
    return { parentChapterId: chapter.parentChapterId ?? null, deleted: all.length };
  },
});

// The writer's unpublished chapters, most recently touched first, for the desk.
export const myDrafts = query({
  args: {},
  handler: async (ctx) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return [];
    const { rows: mine } = await takeBounded(
      ctx,
      ctx.db
        .query("chapters")
        .withIndex("by_author_and_status", (q) => q.eq("authorId", userId).eq("status", "draft"))
        .order("desc"),
      100,
    );
    const drafts = mine
      .sort((a, b) => (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt))
      .slice(0, 12);
    const books = new Map<Id<"books">, Doc<"books"> | null>();
    const out = [];
    for (const c of drafts) {
      if (!books.has(c.bookId)) books.set(c.bookId, await ctx.db.get(c.bookId));
      const book = books.get(c.bookId);
      if (!book || book.trashedAt !== undefined) continue;
      const next = await ctx.db
        .query("chapters")
        .withIndex("by_book_and_parent", (q) => q.eq("bookId", c.bookId).eq("parentChapterId", c._id))
        .first();
      out.push({
        _id: c._id,
        bookId: c.bookId,
        title: c.title,
        excerpt: firstWords(c.content),
        words: c.words ?? wordsIn(c.content),
        updatedAt: c.updatedAt ?? c.createdAt,
        bookTitle: book.title,
        bookKind: book.kind ?? null,
        bookPrivate: book.visibility === "private",
        ownsBook: book.ownerId === userId,
        hasContinuations: next !== null,
        publishAt: c.publishAt ?? null,
        publishOpensBook: c.publishOpensBook ?? false,
      });
    }
    return out;
  },
});

// The opening of a chapter as plain text, for lists.
export function firstWords(content: string, max = 140) {
  let text = "";
  try {
    const walk = (node: { text?: string; content?: unknown[] }): string =>
      (node.text ?? "") + (node.content ?? []).map((child) => walk(child as typeof node)).join(" ");
    text = walk(JSON.parse(content) as { text?: string; content?: unknown[] });
  } catch {
    text = content.replace(/<[^<>]+>/gu, " ");
  }
  const flat = text.replace(/\s+/gu, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

// Publishes a draft; for a private writing's owner, optionally opens the
// writing too, so the chapter is really seen.
export const publishDraft = mutation({
  args: { chapterId: v.id("chapters"), openBook: v.boolean() },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter || chapter.authorId !== userId) throw new Error("Bu bölümü düzenleyemezsin.");
    if (chapter.status === "draft") assertNotHidden(chapter);
    const book = await ctx.db.get(chapter.bookId);
    if (!book) throw new Error("Kitap bulunamadı.");
    if (args.openBook) {
      if (book.ownerId !== userId) throw new Error("Yazıyı yalnızca sahibi herkese açabilir.");
      if (book.visibility !== "public") await ctx.db.patch(book._id, { visibility: "public" });
    }
    if (chapter.status === "published") return null;
    await snapshotBeforeChange(ctx, chapter, { status: "published" });
    await ctx.db.patch(chapter._id, { status: "published" });
    await recordDeskChange(ctx, chapter.bookId, chapter, { words: 0, chapters: 0, touched: true });
    await announceChapter(ctx, { ...chapter, status: "published" });
    return null;
  },
});

const MIN_AHEAD_MS = 60_000;
const MAX_AHEAD_MS = 366 * 86_400_000;

// Sets a draft to publish itself at a given time (or changes the time).
export const schedulePublish = mutation({
  args: { chapterId: v.id("chapters"), at: v.number(), openBook: v.boolean() },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter || chapter.authorId !== userId) throw new Error("Bu bölümü düzenleyemezsin.");
    if (chapter.status !== "draft") throw new Error("Bu bölüm zaten yayında.");
    assertNotHidden(chapter);
    const book = await ctx.db.get(chapter.bookId);
    if (!book) throw new Error("Kitap bulunamadı.");
    if (args.openBook && book.ownerId !== userId) throw new Error("Yazıyı yalnızca sahibi herkese açabilir.");
    const now = Date.now();
    if (args.at < now + MIN_AHEAD_MS) throw new Error("Yayın zamanı en az bir dakika sonrası olmalı.");
    if (args.at > now + MAX_AHEAD_MS) throw new Error("En fazla bir yıl sonrasına zamanlayabilirsin.");
    await ctx.db.patch(chapter._id, { publishAt: args.at, publishOpensBook: args.openBook || undefined });
    await ctx.scheduler.runAt(args.at, internal.chapters.publishOnTime, { chapterId: chapter._id, at: args.at });
    return null;
  },
});

export const cancelSchedule = mutation({
  args: { chapterId: v.id("chapters") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter || chapter.authorId !== userId) throw new Error("Bu bölümü düzenleyemezsin.");
    await ctx.db.patch(chapter._id, { publishAt: undefined, publishOpensBook: undefined });
    return null;
  },
});

// Runs at the set time; does nothing if the time was changed or cancelled,
// or the chapter went out by hand in the meantime.
export const publishOnTime = internalMutation({
  args: { chapterId: v.id("chapters"), at: v.number() },
  handler: async (ctx, args) => {
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter || chapter.status !== "draft" || chapter.publishAt !== args.at || chapter.hiddenByOwner) return null;
    const book = await ctx.db.get(chapter.bookId);
    if (!book || book.trashedAt !== undefined) return null;
    if (chapter.publishOpensBook && book.ownerId === chapter.authorId && book.visibility !== "public") {
      await ctx.db.patch(book._id, { visibility: "public" });
    }
    await snapshotBeforeChange(ctx, chapter, { status: "published" });
    await ctx.db.patch(chapter._id, { status: "published" });
    await recordDeskChange(ctx, chapter.bookId, chapter, { words: 0, chapters: 0, touched: true });
    await announceChapter(ctx, { ...chapter, status: "published" });
    return null;
  },
});
