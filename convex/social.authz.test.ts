/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function world() {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const coauthor = await signInAsNewUser(t, authApi);
  const beta = await signInAsNewUser(t, authApi);
  const stranger = await signInAsNewUser(t, authApi);
  const other = await signInAsNewUser(t, authApi);

  // Books are inserted directly: books.create is rate limited to a few per hour.
  const make = async (visibility: "public" | "private") =>
    await t.run(async (ctx) => {
      const stamp = Date.now();
      const bookId = await ctx.db.insert("books", { title: "K", ownerId: owner.userId, visibility, likeCount: 0, shareCount: 0, createdAt: stamp });
      const chapter = (status: "draft" | "published", authorId: Id<"users">) =>
        ctx.db.insert("chapters", { bookId, authorId, title: "B", content: "{}", order: 0, isCanonical: true, status, likeCount: 0, shareCount: 0, createdAt: stamp });
      const chapterId = await chapter("published", owner.userId);
      const draftId = await chapter("draft", owner.userId);
      await ctx.db.insert("bookMembers", { bookId, userId: coauthor.userId, addedAt: stamp });
      await ctx.db.insert("betaReaders", { bookId, userId: beta.userId, addedAt: stamp });
      return { bookId, chapterId, draftId };
    });
  const counts = (ids: { bookId: Id<"books">; chapterId: Id<"chapters"> }) =>
    t.run(async (ctx) => {
      const book = await ctx.db.get(ids.bookId);
      const chapter = await ctx.db.get(ids.chapterId);
      return { bookLikes: book?.likeCount, bookShares: book?.shareCount, chapterLikes: chapter?.likeCount, chapterShares: chapter?.shareCount };
    });
  const rows = {
    likes: () => t.run((ctx) => ctx.db.query("likes").collect()),
    comments: () => t.run((ctx) => ctx.db.query("comments").collect()),
    favorites: () => t.run((ctx) => ctx.db.query("favorites").collect()),
    shares: () => t.run((ctx) => ctx.db.query("shares").collect()),
  };
  const anon = { t: t as unknown as typeof owner.t };
  return { t, owner, coauthor, beta, stranger, other, anon, make, counts, rows };
}

const page = { numItems: 50, cursor: null };

describe("who may react to what", () => {
  test("signed-out visitors cannot like, comment, share or favourite; reading comments of an open writing is allowed", async () => {
    const w = await world();
    const open = await w.make("public");
    await w.owner.t.mutation(api.social.addComment, { targetType: "book", targetId: open.bookId, content: "Merhaba" });
    const target = { targetType: "book", targetId: open.bookId } as const;
    await expect(w.t.mutation(api.social.toggleLike, target)).rejects.toThrow();
    await expect(w.t.mutation(api.social.addComment, { ...target, content: "x" })).rejects.toThrow();
    await expect(w.t.mutation(api.social.recordShare, target)).rejects.toThrow();
    await expect(w.t.mutation(api.social.toggleFavorite, target)).rejects.toThrow();
    expect(await w.t.query(api.social.hasLiked, target)).toBe(false);
    const list = await w.t.query(api.social.listComments, { ...target, paginationOpts: page });
    expect(list.page.map((c) => [c.content, c.canDelete])).toEqual([["Merhaba", false]]);
    expect((await w.rows.likes()).length + (await w.rows.shares()).length + (await w.rows.favorites()).length).toBe(0);
  });

  test("a private writing admits its owner, co-author and beta reader, and nobody else", async () => {
    const w = await world();
    const priv = await w.make("private");
    const target = { targetType: "book", targetId: priv.bookId } as const;
    for (const who of [w.stranger, w.other]) {
      await expect(who.t.mutation(api.social.toggleLike, target)).rejects.toThrow();
      await expect(who.t.mutation(api.social.addComment, { ...target, content: "x" })).rejects.toThrow();
      await expect(who.t.mutation(api.social.recordShare, target)).rejects.toThrow();
      await expect(who.t.mutation(api.social.toggleFavorite, target)).rejects.toThrow();
      expect(await who.t.query(api.social.listComments, { ...target, paginationOpts: page })).toMatchObject({ page: [], isDone: true });
    }
    for (const who of [w.owner, w.coauthor, w.beta]) {
      expect(await who.t.mutation(api.social.toggleLike, target)).toEqual({ liked: true });
      await who.t.mutation(api.social.addComment, { ...target, content: "ok" });
      await who.t.mutation(api.social.toggleFavorite, target);
    }
    expect((await w.counts(priv)).bookLikes).toBe(3);
    expect((await w.stranger.t.query(api.social.listComments, { ...target, paginationOpts: page })).page).toEqual([]);
    expect((await w.beta.t.query(api.social.listComments, { ...target, paginationOpts: page })).page).toHaveLength(3);
  });

  test("a draft chapter takes reactions only from its author; a missing target and a hidden one fail the same way", async () => {
    const w = await world();
    const open = await w.make("public");
    const draft = { targetType: "chapter", targetId: open.draftId } as const;
    await expect(w.coauthor.t.mutation(api.social.toggleLike, draft)).rejects.toThrow();
    await expect(w.stranger.t.mutation(api.social.addComment, { ...draft, content: "x" })).rejects.toThrow();
    expect((await w.stranger.t.query(api.social.listComments, { ...draft, paginationOpts: page })).page).toEqual([]);
    await w.owner.t.mutation(api.social.addComment, { ...draft, content: "kendi notum" });

    // Probing: a draft and a deleted chapter look identical from outside.
    const gone = await w.t.run(async (ctx) => {
      const id = await ctx.db.insert("chapters", { bookId: open.bookId, authorId: w.owner.userId, title: "x", content: "{}", order: 1, isCanonical: false, status: "published", likeCount: 0, shareCount: 0, createdAt: 1 });
      await ctx.db.delete(id);
      return id;
    });
    const message = async (targetId: string) => {
      try {
        await w.stranger.t.mutation(api.social.toggleLike, { targetType: "chapter", targetId });
      } catch (error) {
        return (error as Error).message;
      }
      return null;
    };
    const hidden = await message(open.draftId);
    expect(hidden).toBeTypeOf("string");
    expect(await message(gone)).toBe(hidden);
    expect(await message("not-an-id")).toBe(hidden);
  });

  test("a targetId from another table is not a book", async () => {
    const w = await world();
    const open = await w.make("public");
    await expect(w.stranger.t.mutation(api.social.toggleLike, { targetType: "book", targetId: open.chapterId })).rejects.toThrow();
    await expect(w.stranger.t.mutation(api.social.addComment, { targetType: "chapter", targetId: open.bookId, content: "x" })).rejects.toThrow();
    await expect(w.stranger.t.mutation(api.social.toggleFavorite, { targetType: "book", targetId: w.stranger.userId })).rejects.toThrow();
    expect((await w.rows.likes()).length + (await w.rows.comments()).length).toBe(0);
  });
});

describe("likes", () => {
  test("toggling keeps the row and the count in step, per target and per person", async () => {
    const w = await world();
    const open = await w.make("public");
    const book = { targetType: "book", targetId: open.bookId } as const;
    const chapter = { targetType: "chapter", targetId: open.chapterId } as const;

    expect(await w.stranger.t.mutation(api.social.toggleLike, book)).toEqual({ liked: true });
    expect(await w.other.t.mutation(api.social.toggleLike, book)).toEqual({ liked: true });
    expect(await w.stranger.t.mutation(api.social.toggleLike, chapter)).toEqual({ liked: true });
    expect(await w.counts(open)).toMatchObject({ bookLikes: 2, chapterLikes: 1 });
    expect(await w.stranger.t.query(api.social.hasLiked, book)).toBe(true);
    expect(await w.coauthor.t.query(api.social.hasLiked, book)).toBe(false);

    expect(await w.stranger.t.mutation(api.social.toggleLike, book)).toEqual({ liked: false });
    expect(await w.counts(open)).toMatchObject({ bookLikes: 1, chapterLikes: 1 });
    expect(await w.stranger.t.query(api.social.hasLiked, book)).toBe(false);
    expect((await w.rows.likes()).map((l) => [l.userId, l.targetType])).toEqual([[w.other.userId, "book"], [w.stranger.userId, "chapter"]]);

    // Back and forth never leaves a duplicate or a negative count.
    for (let i = 0; i < 4; i++) await w.other.t.mutation(api.social.toggleLike, book);
    expect((await w.rows.likes()).filter((l) => l.userId === w.other.userId)).toHaveLength(1);
    expect((await w.counts(open)).bookLikes).toBe(1);
  });

  test("a like can be taken back after the writing turned private; nobody new can add one", async () => {
    const w = await world();
    const open = await w.make("public");
    const book = { targetType: "book", targetId: open.bookId } as const;
    await w.stranger.t.mutation(api.social.toggleLike, book);
    await w.owner.t.mutation(api.books.update, { bookId: open.bookId, visibility: "private" });
    await expect(w.other.t.mutation(api.social.toggleLike, book)).rejects.toThrow();
    expect(await w.stranger.t.mutation(api.social.toggleLike, book)).toEqual({ liked: false });
    expect((await w.counts(open)).bookLikes).toBe(0);
  });

  test("socialAction is rate limited per person: 20 in a burst, then refused until time passes", async () => {
    const w = await world();
    const open = await w.make("public");
    const book = { targetType: "book", targetId: open.bookId } as const;
    for (let i = 0; i < 20; i++) await w.stranger.t.mutation(api.social.toggleLike, book);
    await expect(w.stranger.t.mutation(api.social.toggleLike, book)).rejects.toThrow();
    // The refused try did not flip anything; and the others are not slowed.
    expect((await w.counts(open)).bookLikes).toBe(0);
    await w.other.t.mutation(api.social.toggleLike, book);
    // Comments, shares and favourites draw on the same allowance.
    await expect(w.stranger.t.mutation(api.social.addComment, { ...book, content: "x" })).rejects.toThrow();
    await expect(w.stranger.t.mutation(api.social.recordShare, book)).rejects.toThrow();
    await expect(w.stranger.t.mutation(api.social.toggleFavorite, book)).rejects.toThrow();
    vi.setSystemTime(Date.now() + 5000);
    await w.stranger.t.mutation(api.social.toggleLike, book);
  });
});

describe("comments", () => {
  test("text is trimmed; 2000 characters pass, 2001 and empty do not; nothing is stored for a refusal", async () => {
    const w = await world();
    const open = await w.make("public");
    const target = { targetType: "book", targetId: open.bookId } as const;
    await w.stranger.t.mutation(api.social.addComment, { ...target, content: "  merhaba  " });
    await w.stranger.t.mutation(api.social.addComment, { ...target, content: `  ${"a".repeat(2000)}  ` });
    await expect(w.stranger.t.mutation(api.social.addComment, { ...target, content: "a".repeat(2001) })).rejects.toThrow();
    await expect(w.stranger.t.mutation(api.social.addComment, { ...target, content: " \n\t " })).rejects.toThrow();
    expect((await w.rows.comments()).map((c) => c.content.length)).toEqual([7, 2000]);
  });

  test("the owner hears of a comment on the book, the chapter's author and owner of one on a chapter; nobody hears of their own", async () => {
    const w = await world();
    const open = await w.make("public");
    await w.stranger.t.mutation(api.social.addComment, { targetType: "book", targetId: open.bookId, content: "x" });
    await w.stranger.t.mutation(api.social.addComment, { targetType: "chapter", targetId: open.chapterId, content: "y" });
    await w.owner.t.mutation(api.social.addComment, { targetType: "book", targetId: open.bookId, content: "kendime" });
    const mine = await w.owner.t.query(api.notifications.list, {});
    expect(mine.map((n) => n.kind)).toEqual(["comment", "comment"]);
    expect(await w.stranger.t.query(api.notifications.list, {})).toEqual([]);
    expect(await w.coauthor.t.query(api.notifications.list, {})).toEqual([]);
  });

  test("the writer and the writing's owner may delete a comment; nobody else, signed in or not", async () => {
    const w = await world();
    const open = await w.make("public");
    const target = { targetType: "book", targetId: open.bookId } as const;
    const add = () => w.stranger.t.mutation(api.social.addComment, { ...target, content: "yorum" });
    const first = await add();
    for (const who of [w.other, w.coauthor, w.beta, { t: w.t }]) {
      await expect(who.t.mutation(api.social.removeComment, { commentId: first })).rejects.toThrow();
    }
    expect(await w.rows.comments()).toHaveLength(1);

    // canDelete is what each viewer's screen shows.
    const flags = async (who: { t: typeof w.owner.t }) => (await who.t.query(api.social.listComments, { ...target, paginationOpts: page })).page.map((c) => c.canDelete);
    expect(await flags(w.stranger)).toEqual([true]);
    expect(await flags(w.owner)).toEqual([true]);
    expect(await flags(w.other)).toEqual([false]);
    expect(await flags(w.coauthor)).toEqual([false]);
    expect(await flags(w.anon)).toEqual([false]);
    const reportFlags = async (who: { t: typeof w.owner.t }) => (await who.t.query(api.social.listComments, { ...target, paginationOpts: page })).page.map((c) => c.canReport);
    expect(await reportFlags(w.stranger)).toEqual([false]);
    expect(await reportFlags(w.owner)).toEqual([true]);
    expect(await reportFlags(w.other)).toEqual([true]);
    expect(await reportFlags(w.anon)).toEqual([false]);

    await w.stranger.t.mutation(api.social.removeComment, { commentId: first });
    const second = await add();
    await w.owner.t.mutation(api.social.removeComment, { commentId: second });
    expect(await w.rows.comments()).toEqual([]);
    // Deleting what is already gone is not an error.
    expect(await w.owner.t.mutation(api.social.removeComment, { commentId: second })).toBeNull();
  });

  test("on a chapter, the writing's owner can delete too; the chapter's branch author cannot delete others' comments", async () => {
    const w = await world();
    const open = await w.make("public");
    const branch = await w.t.run((ctx) =>
      ctx.db.insert("chapters", { bookId: open.bookId, authorId: w.other.userId, parentChapterId: open.chapterId, title: "Dal", content: "{}", order: 1, isCanonical: false, status: "published", likeCount: 0, shareCount: 0, createdAt: 1 }),
    );
    const comment = await w.stranger.t.mutation(api.social.addComment, { targetType: "chapter", targetId: branch, content: "dal yorumu" });
    await expect(w.other.t.mutation(api.social.removeComment, { commentId: comment })).rejects.toThrow();
    await w.owner.t.mutation(api.social.removeComment, { commentId: comment });
    expect(await w.rows.comments()).toEqual([]);
  });

  test("questions and ordinary comments are listed apart, newest first, a page at a time", async () => {
    const w = await world();
    const open = await w.make("public");
    const chapter = { targetType: "chapter", targetId: open.chapterId } as const;
    for (const content of ["bir", "iki", "üç"]) {
      vi.setSystemTime(Date.now() + 10);
      await w.stranger.t.mutation(api.social.addComment, { ...chapter, content });
    }
    await w.other.t.mutation(api.social.addComment, { ...chapter, content: "soru?", kind: "question" });

    const first = await w.t.query(api.social.listComments, { ...chapter, paginationOpts: { numItems: 2, cursor: null } });
    expect(first.page.map((c) => c.content)).toEqual(["üç", "iki"]);
    expect(first.isDone).toBe(false);
    const second = await w.t.query(api.social.listComments, { ...chapter, paginationOpts: { numItems: 2, cursor: first.continueCursor } });
    expect(second.page.map((c) => c.content)).toEqual(["bir"]);
    const questions = await w.t.query(api.social.listComments, { ...chapter, kind: "question", paginationOpts: page });
    expect(questions.page.map((c) => c.content)).toEqual(["soru?"]);
  });
});

describe("favourites", () => {
  test("toggling is idempotent in state; the list is the viewer's own, newest first; unfavouriting works after access is lost", async () => {
    const w = await world();
    const open = await w.make("public");
    const second = await w.make("public");
    const book = { targetType: "book", targetId: open.bookId } as const;
    expect(await w.stranger.t.mutation(api.social.toggleFavorite, book)).toEqual({ favorited: true });
    vi.setSystemTime(Date.now() + 10);
    await w.stranger.t.mutation(api.social.toggleFavorite, { targetType: "book", targetId: second.bookId });
    await w.other.t.mutation(api.social.toggleFavorite, book);

    expect((await w.stranger.t.query(api.social.listMyFavorites, {})).map((f) => f.targetId)).toEqual([second.bookId, open.bookId]);
    expect((await w.other.t.query(api.social.listMyFavorites, {})).map((f) => f.userId)).toEqual([w.other.userId]);

    await w.owner.t.mutation(api.books.update, { bookId: open.bookId, visibility: "private" });
    expect(await w.stranger.t.mutation(api.social.toggleFavorite, book)).toEqual({ favorited: false });
    expect((await w.rows.favorites()).filter((f) => f.userId === w.stranger.userId).map((f) => f.targetId)).toEqual([second.bookId]);
    expect(await w.stranger.t.mutation(api.social.toggleFavorite, book).catch(() => "refused")).toBe("refused");
  });

  test("a character can be favourited by its creator or by someone who may see a writing it is in", async () => {
    const w = await world();
    const open = await w.make("public");
    const priv = await w.make("private");
    const [inOpen, inPrivate, loose] = [
      await w.owner.t.mutation(api.entities.create, { kind: "character", name: "A" }),
      await w.owner.t.mutation(api.entities.create, { kind: "character", name: "B" }),
      await w.owner.t.mutation(api.entities.create, { kind: "character", name: "C" }),
    ];
    await w.owner.t.mutation(api.entities.attachToBook, { bookId: open.bookId, entityId: inOpen });
    await w.owner.t.mutation(api.entities.attachToBook, { bookId: priv.bookId, entityId: inPrivate });

    const fav = (who: { t: typeof w.owner.t }, id: Id<"entities">) => who.t.mutation(api.social.toggleFavorite, { targetType: "entity", targetId: id });
    expect(await fav(w.stranger, inOpen)).toEqual({ favorited: true });
    await expect(fav(w.stranger, inPrivate)).rejects.toThrow();
    await expect(fav(w.stranger, loose)).rejects.toThrow();
    expect(await fav(w.beta, inPrivate)).toEqual({ favorited: true });
    expect(await fav(w.owner, loose)).toEqual({ favorited: true });
    expect((await w.stranger.t.query(api.social.listMyFavorites, { targetType: "entity" })).map((f) => f.targetId)).toEqual([inOpen]);
    expect(await w.stranger.t.query(api.social.listMyFavorites, { targetType: "book" })).toEqual([]);
  });
});

describe("shares", () => {
  test("one share per person and target counts once; chapter and book are separate counters", async () => {
    const w = await world();
    const open = await w.make("public");
    const book = { targetType: "book", targetId: open.bookId } as const;
    const chapter = { targetType: "chapter", targetId: open.chapterId } as const;
    await w.stranger.t.mutation(api.social.recordShare, book);
    await w.stranger.t.mutation(api.social.recordShare, book);
    await w.other.t.mutation(api.social.recordShare, book);
    await w.stranger.t.mutation(api.social.recordShare, chapter);
    expect(await w.counts(open)).toMatchObject({ bookShares: 2, chapterShares: 1 });
    expect(await w.rows.shares()).toHaveLength(3);
  });
});
