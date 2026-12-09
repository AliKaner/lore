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
  const draft = await owner.t.mutation(api.chapters.create, { bookId, title: "Taslak", content: doc("Bitmedi."), status: "draft" });
  return { t, owner, coAuthor, beta, stranger, bookId, published, draft };
}

describe("who may underline", () => {
  test("anyone who can read the chapter; strangers and signed-out visitors can't, drafts are the author's", async () => {
    const { t, owner, coAuthor, beta, stranger, published, draft } = await cast();
    for (const who of [owner, coAuthor, beta]) await who.t.mutation(api.quotes.add, { chapterId: published, quote: "Rüzgâr", before: "" });
    await expect(stranger.t.mutation(api.quotes.add, { chapterId: published, quote: "x", before: "" })).rejects.toThrow();
    await expect(t.mutation(api.quotes.add, { chapterId: published, quote: "x", before: "" })).rejects.toThrow();
    await expect(coAuthor.t.mutation(api.quotes.add, { chapterId: draft, quote: "x", before: "" })).rejects.toThrow();
    await owner.t.mutation(api.quotes.add, { chapterId: draft, quote: "Bitmedi", before: "" });
    expect(await t.run((ctx) => ctx.db.query("quotes").collect())).toHaveLength(4);
    expect(await stranger.t.query(api.quotes.forChapter, { chapterId: published })).toEqual([]);
  });

  test("a trashed book closes its chapters to everyone but the owner", async () => {
    const { t, owner, beta, bookId, published } = await cast();
    await t.run((ctx) => ctx.db.patch(bookId, { trashedAt: Date.now() }));
    await expect(beta.t.mutation(api.quotes.add, { chapterId: published, quote: "x", before: "" })).rejects.toThrow();
    expect(await beta.t.query(api.quotes.forChapter, { chapterId: published })).toEqual([]);
    expect(await beta.t.query(api.quotes.popularForChapter, { chapterId: published })).toEqual([]);
    await owner.t.mutation(api.quotes.add, { chapterId: published, quote: "x", before: "" });
    expect(await owner.t.query(api.quotes.popularForChapter, { chapterId: published })).toHaveLength(1);
  });
});

describe("quotes are their reader's own", () => {
  test("only the reader recolors or removes a quote, whoever else can see the chapter", async () => {
    const { t, owner, coAuthor, stranger, published } = await cast();
    const id = await coAuthor.t.mutation(api.quotes.add, { chapterId: published, quote: "Rüzgâr", before: "", color: "rose" });
    for (const who of [owner.t, stranger.t, t]) {
      await expect(who.mutation(api.quotes.recolor, { quoteId: id, color: "sage" })).rejects.toThrow();
      await expect(who.mutation(api.quotes.remove, { quoteId: id })).rejects.toThrow();
    }
    expect((await t.run((ctx) => ctx.db.get(id)))?.color).toBe("rose");
    await coAuthor.t.mutation(api.quotes.recolor, { quoteId: id, color: "sage" });
    expect((await t.run((ctx) => ctx.db.get(id)))?.color).toBe("sage");
    await coAuthor.t.mutation(api.quotes.remove, { quoteId: id });
    expect(await t.run((ctx) => ctx.db.get(id))).toBeNull();
  });

  test("forChapter and mine never show another reader's quotes", async () => {
    const { t, owner, coAuthor, published } = await cast();
    await owner.t.mutation(api.quotes.add, { chapterId: published, quote: "benimki", before: "" });
    await coAuthor.t.mutation(api.quotes.add, { chapterId: published, quote: "onunki", before: "" });
    expect((await owner.t.query(api.quotes.forChapter, { chapterId: published })).map((q) => q.quote)).toEqual(["benimki"]);
    expect((await coAuthor.t.query(api.quotes.mine, {})).map((q) => q.quote)).toEqual(["onunki"]);
    expect(await t.query(api.quotes.mine, {})).toEqual([]);
  });

  test("book and chapter come from the chapter itself", async () => {
    const { t, coAuthor, bookId, published } = await cast();
    const id = await coAuthor.t.mutation(api.quotes.add, { chapterId: published, quote: "Rüzgâr", before: "" });
    expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({ bookId, chapterId: published, userId: coAuthor.userId });
  });
});

describe("content rules", () => {
  test("anchor is trimmed and cut to 400; a blank one is refused; before is trimmed and cut too", async () => {
    const { t, owner, published } = await cast();
    await expect(owner.t.mutation(api.quotes.add, { chapterId: published, quote: "   ", before: "" })).rejects.toThrow();
    const id = await owner.t.mutation(api.quotes.add, { chapterId: published, quote: ` ${"q".repeat(450)} `, before: ` ${"b".repeat(450)}` });
    expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({ quote: "q".repeat(400), before: "b".repeat(400) });
  });

  test("the same words with the same lead-in can't be underlined twice, but other lead-ins or readers can", async () => {
    const { t, owner, coAuthor, published } = await cast();
    await owner.t.mutation(api.quotes.add, { chapterId: published, quote: "esti", before: "Rüzgâr" });
    await expect(owner.t.mutation(api.quotes.add, { chapterId: published, quote: " esti ", before: " Rüzgâr " })).rejects.toThrow();
    await owner.t.mutation(api.quotes.add, { chapterId: published, quote: "esti", before: "" });
    await coAuthor.t.mutation(api.quotes.add, { chapterId: published, quote: "esti", before: "Rüzgâr" });
    expect(await t.run((ctx) => ctx.db.query("quotes").collect())).toHaveLength(3);
  });

  test("a quote saved without a colour reads as the legacy colour; a chosen one is kept", async () => {
    const { owner, published } = await cast();
    await owner.t.mutation(api.quotes.add, { chapterId: published, quote: "a", before: "" });
    await owner.t.mutation(api.quotes.add, { chapterId: published, quote: "b", before: "", color: "rose" });
    const mine = await owner.t.query(api.quotes.mine, {});
    expect(mine.map((q) => [q.quote, q.color]).sort()).toEqual([["a", "sapphire"], ["b", "rose"]]);
  });

  test("mine is newest first and names the book and chapter, blank once they are gone", async () => {
    const { t, owner, bookId, published, draft } = await cast();
    const first = await owner.t.mutation(api.quotes.add, { chapterId: published, quote: "ilk", before: "" });
    const second = await owner.t.mutation(api.quotes.add, { chapterId: draft, quote: "ikinci", before: "" });
    await t.run(async (ctx) => {
      await ctx.db.patch(first, { createdAt: 1 });
      await ctx.db.patch(second, { createdAt: 2 });
    });
    const mine = await owner.t.query(api.quotes.mine, {});
    expect(mine.map((q) => q.quote)).toEqual(["ikinci", "ilk"]);
    expect(mine[0]).toMatchObject({ bookTitle: "Gizli", chapterTitle: "Taslak", bookId });
    await t.run(async (ctx) => {
      await ctx.db.delete(draft);
      await ctx.db.delete(bookId);
    });
    expect((await owner.t.query(api.quotes.mine, {}))[0]).toMatchObject({ bookTitle: null, chapterTitle: null });
  });
});

describe("forUser (a reader's public profile)", () => {
  async function profile() {
    const base = await cast();
    await base.owner.t.mutation(api.books.update, { bookId: base.bookId, visibility: "public" });
    await base.stranger.t.mutation(api.quotes.add, { chapterId: base.published, quote: "çizdim", before: "" });
    return base;
  }

  test("withholds the words of a +18 writing from everyone but their reader, keeping the fact that it exists", async () => {
    const { t, owner, stranger, bookId, published } = await profile();
    await t.run((ctx) => ctx.db.patch(bookId, { adult: true }));
    for (const viewer of [owner.t, t]) {
      const seen = await viewer.query(api.quotes.forUser, { userId: stranger.userId });
      expect(seen).toHaveLength(1);
      expect(seen[0]).toMatchObject({ quote: null, adult: true, chapterId: published });
    }
    expect((await stranger.t.query(api.quotes.forUser, { userId: stranger.userId }))[0]).toMatchObject({ quote: "çizdim", adult: true });
  });

  test("the same goes for a smut-flagged writing", async () => {
    const { t, bookId, stranger } = await profile();
    await t.run((ctx) => ctx.db.patch(bookId, { smut: true }));
    expect((await t.query(api.quotes.forUser, { userId: stranger.userId }))[0].quote).toBeNull();
  });

  test("a quote disappears from the profile when its chapter stops being visible to the viewer", async () => {
    const { t, owner, coAuthor, stranger, bookId, published } = await profile();
    expect(await t.query(api.quotes.forUser, { userId: stranger.userId })).toHaveLength(1);
    await owner.t.mutation(api.books.update, { bookId, visibility: "private" });
    expect(await t.query(api.quotes.forUser, { userId: stranger.userId })).toEqual([]);
    expect(await coAuthor.t.query(api.quotes.forUser, { userId: stranger.userId })).toHaveLength(1);
    // Back to public but the chapter pulled back to draft.
    await owner.t.mutation(api.books.update, { bookId, visibility: "public" });
    await t.run((ctx) => ctx.db.patch(published, { status: "draft" }));
    expect(await t.query(api.quotes.forUser, { userId: stranger.userId })).toEqual([]);
  });
});

describe("popularForChapter", () => {
  test("tallies identical lines across readers, most underlined first, without naming anyone", async () => {
    const { owner, coAuthor, beta, published } = await cast();
    const add = (who: typeof owner, quote: string) => who.t.mutation(api.quotes.add, { chapterId: published, quote, before: "" });
    await add(owner, "ortak");
    await add(coAuthor, "ortak");
    await add(beta, "ortak");
    await add(owner, "yalnız");
    const popular = await beta.t.query(api.quotes.popularForChapter, { chapterId: published });
    expect(popular.map((p) => [p.quote, p.count])).toEqual([["ortak", 3], ["yalnız", 1]]);
    expect(JSON.stringify(popular)).not.toContain(owner.userId);
  });

  test("only counts what happens inside the chapter asked about, and is closed to readers who can't see it", async () => {
    const { t, owner, stranger, published, draft } = await cast();
    await owner.t.mutation(api.quotes.add, { chapterId: published, quote: "a", before: "" });
    await owner.t.mutation(api.quotes.add, { chapterId: draft, quote: "b", before: "" });
    expect(await owner.t.query(api.quotes.popularForChapter, { chapterId: published })).toHaveLength(1);
    expect(await stranger.t.query(api.quotes.popularForChapter, { chapterId: published })).toEqual([]);
    expect(await t.query(api.quotes.popularForChapter, { chapterId: draft })).toEqual([]);
  });

  test("shows at most 20 lines", async () => {
    const { t, owner, published, bookId } = await cast();
    await t.run(async (ctx) => {
      for (let i = 0; i < 25; i++) {
        await ctx.db.insert("quotes", { bookId, chapterId: published, userId: owner.userId, quote: `q${i}`, before: "", createdAt: i });
      }
    });
    expect(await owner.t.query(api.quotes.popularForChapter, { chapterId: published })).toHaveLength(20);
  });
});
