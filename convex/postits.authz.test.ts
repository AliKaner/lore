/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

const doc = (text: string) =>
  JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

async function cast() {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const coAuthor = await signInAsNewUser(t, authApi);
  const beta = await signInAsNewUser(t, authApi);
  const stranger = await signInAsNewUser(t, authApi);
  const bookId = await owner.t.mutation(api.books.create, { title: "Gizli", visibility: "private" });
  await t.run(async (ctx) => {
    await ctx.db.insert("bookMembers", { bookId, userId: coAuthor.userId, addedAt: 1 });
    await ctx.db.insert("betaReaders", { bookId, userId: beta.userId, addedAt: 1 });
  });
  const published = await owner.t.mutation(api.chapters.create, { bookId, title: "Yayında", content: doc("Rüzgâr esti."), status: "published" });
  const draft = await owner.t.mutation(api.chapters.create, { bookId, title: "Taslak", content: doc("Henüz bitmedi."), status: "draft" });
  const note = (chapterId: typeof published, extra: { quote?: string; name?: string; body?: string; before?: string } = {}) => ({
    chapterId,
    quote: "Rüzgâr",
    before: "",
    color: "sage" as const,
    name: "not",
    ...extra,
  });
  return { t, owner, coAuthor, beta, stranger, bookId, published, draft, note };
}

describe("who may pin a post-it on a chapter", () => {
  test("anyone who can read the chapter: owner, co-author, beta reader — a stranger or signed-out visitor cannot", async () => {
    const { t, owner, coAuthor, beta, stranger, published, note } = await cast();
    for (const who of [owner, coAuthor, beta]) await who.t.mutation(api.postits.add, note(published));
    await expect(stranger.t.mutation(api.postits.add, note(published))).rejects.toThrow();
    await expect(t.mutation(api.postits.add, note(published))).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("postits").collect())).toHaveLength(3);
  });

  test("on a public book a stranger can; a draft chapter stays closed to everyone but its author", async () => {
    const { t, owner, coAuthor, stranger, bookId, published, draft, note } = await cast();
    await owner.t.mutation(api.books.update, { bookId, visibility: "public" });
    await stranger.t.mutation(api.postits.add, note(published));
    await expect(stranger.t.mutation(api.postits.add, note(draft))).rejects.toThrow();
    await expect(coAuthor.t.mutation(api.postits.add, note(draft))).rejects.toThrow();
    await owner.t.mutation(api.postits.add, note(draft));
    expect(await stranger.t.query(api.postits.forChapter, { chapterId: draft })).toEqual([]);
    expect(await t.query(api.postits.forChapter, { chapterId: published })).toEqual([]);
  });

  test("a branch author keeps access to their own draft even if the book is private", async () => {
    const { t, stranger, draft, note } = await cast();
    await t.run((ctx) => ctx.db.patch(draft, { authorId: stranger.userId }));
    await stranger.t.mutation(api.postits.add, note(draft));
    expect(await stranger.t.query(api.postits.forChapter, { chapterId: draft })).toHaveLength(1);
  });

  test("once a book goes private, a stranger's earlier post-its stop being listed but the owner can't remove them", async () => {
    const { t, owner, stranger, bookId, published, note } = await cast();
    await owner.t.mutation(api.books.update, { bookId, visibility: "public" });
    const id = await stranger.t.mutation(api.postits.add, note(published));
    await owner.t.mutation(api.books.update, { bookId, visibility: "private" });
    expect(await stranger.t.query(api.postits.forChapter, { chapterId: published })).toEqual([]);
    await expect(owner.t.mutation(api.postits.remove, { postitId: id })).rejects.toThrow();
    // Still the reader's own: they can take it down.
    await stranger.t.mutation(api.postits.remove, { postitId: id });
    expect(await t.run((ctx) => ctx.db.get(id))).toBeNull();
  });

  test("a trashed book closes its chapters to co-authors and beta readers, but not to the owner", async () => {
    const { t, owner, coAuthor, beta, bookId, published, note } = await cast();
    await t.run((ctx) => ctx.db.patch(bookId, { trashedAt: Date.now() }));
    for (const who of [coAuthor, beta]) await expect(who.t.mutation(api.postits.add, note(published))).rejects.toThrow();
    await owner.t.mutation(api.postits.add, note(published)); // the owner's own chapter
    expect(await owner.t.query(api.postits.forChapter, { chapterId: published })).toHaveLength(1);
  });
});

describe("post-its are private to their reader", () => {
  test("forChapter and mine show only the caller's; remove is refused to anyone else and to signed-out callers", async () => {
    const { t, owner, coAuthor, beta, published, note } = await cast();
    const a = await coAuthor.t.mutation(api.postits.add, note(published, { name: "yazarın" }));
    await beta.t.mutation(api.postits.add, note(published, { name: "okurun" }));
    expect((await coAuthor.t.query(api.postits.forChapter, { chapterId: published })).map((p) => p.name)).toEqual(["yazarın"]);
    expect((await beta.t.query(api.postits.mine, {})).map((p) => p.name)).toEqual(["okurun"]);
    expect(await owner.t.query(api.postits.mine, {})).toEqual([]);
    expect(await t.query(api.postits.mine, {})).toEqual([]);
    for (const who of [owner.t, beta.t, t]) await expect(who.mutation(api.postits.remove, { postitId: a })).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.get(a))).not.toBeNull();
  });

  test("the book/chapter a post-it points at is taken from the chapter, never from the caller", async () => {
    const { t, coAuthor, bookId, published, note } = await cast();
    const id = await coAuthor.t.mutation(api.postits.add, note(published));
    expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({ bookId, chapterId: published, userId: coAuthor.userId });
  });

  test("mine survives a deleted chapter or book, showing blank titles", async () => {
    const { t, coAuthor, bookId, published, note } = await cast();
    await coAuthor.t.mutation(api.postits.add, note(published));
    await t.run(async (ctx) => {
      await ctx.db.delete(published);
      await ctx.db.delete(bookId);
    });
    expect(await coAuthor.t.query(api.postits.mine, {})).toMatchObject([{ bookTitle: null, chapterTitle: null }]);
  });
});

describe("content bounds", () => {
  test("anchor text is trimmed and cut at 400, the name at 60, the body at 600; blank body is dropped", async () => {
    const { t, owner, published, note } = await cast();
    const id = await owner.t.mutation(api.postits.add, note(published, { quote: ` ${"q".repeat(500)} `, before: "b".repeat(500), name: ` ${"n".repeat(90)} `, body: "x".repeat(900) }));
    expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({ quote: "q".repeat(400), before: "b".repeat(400), name: "n".repeat(60), body: "x".repeat(600) });
    const bare = await owner.t.mutation(api.postits.add, note(published, { body: "   " }));
    expect((await t.run((ctx) => ctx.db.get(bare)))?.body).toBeUndefined();
  });

  test("a post-it needs both an anchor and a name", async () => {
    const { t, owner, published, note } = await cast();
    await expect(owner.t.mutation(api.postits.add, note(published, { quote: "  " }))).rejects.toThrow();
    await expect(owner.t.mutation(api.postits.add, note(published, { name: "  " }))).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("postits").collect())).toEqual([]);
  });

  test("each reader may keep 40 across all writings, and the cap is theirs alone", async () => {
    const { t, owner, coAuthor, published, note } = await cast();
    await t.run(async (ctx) => {
      for (let i = 0; i < 40; i++) {
        await ctx.db.insert("postits", { bookId: (await ctx.db.get(published))!.bookId, chapterId: published, userId: owner.userId, quote: `q${i}`, before: "", color: "rose", name: "n", createdAt: i });
      }
    });
    await expect(owner.t.mutation(api.postits.add, note(published))).rejects.toThrow();
    await coAuthor.t.mutation(api.postits.add, note(published));
    const first = (await t.run((ctx) => ctx.db.query("postits").withIndex("by_user", (q) => q.eq("userId", owner.userId)).first()))!;
    await owner.t.mutation(api.postits.remove, { postitId: first._id });
    await owner.t.mutation(api.postits.add, note(published));
  });

  test("mine lists newest first", async () => {
    const { t, owner, published, note } = await cast();
    const first = await owner.t.mutation(api.postits.add, note(published, { name: "ilk" }));
    const second = await owner.t.mutation(api.postits.add, note(published, { name: "ikinci" }));
    await t.run(async (ctx) => {
      await ctx.db.patch(first, { createdAt: 1 });
      await ctx.db.patch(second, { createdAt: 2 });
    });
    expect((await owner.t.query(api.postits.mine, {})).map((p) => p.name)).toEqual(["ikinci", "ilk"]);
  });
});

describe("the Plus colours", () => {
  test("a post-it or a bookmark takes one only with Plus", async () => {
    const { owner, published, note } = await cast();
    const plus = "Booktions Plus";
    await expect(owner.t.mutation(api.postits.add, { ...note(published), color: "coral" })).rejects.toThrow(plus);
    await expect(owner.t.mutation(api.bookmarks.set, { chapterId: published, quote: "Rüzgâr", before: "", color: "sage" })).rejects.toThrow(plus);
    await expect(owner.t.mutation(api.quotes.add, { chapterId: published, quote: "Rüzgâr", before: "", color: "teal" })).rejects.toThrow(plus);
    await owner.t.mutation(api.quotes.add, { chapterId: published, quote: "Rüzgâr", before: "", color: "sage" });
  });
});
