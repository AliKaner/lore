/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api, components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

const doc = (text: string) =>
  JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const words = (n: number) => Array.from({ length: n }, () => "söz").join(" ");

// A public writing by `owner` with a co-author, a beta reader, two readers and a stranger.
async function world() {
  const { t: raw, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(raw, authApi);
  const coauthor = await signInAsNewUser(raw, authApi);
  const beta = await signInAsNewUser(raw, authApi);
  const r1 = await signInAsNewUser(raw, authApi);
  const r2 = await signInAsNewUser(raw, authApi);
  const stranger = await signInAsNewUser(raw, authApi);
  const bookId = await owner.t.mutation(api.books.create, { title: "Kuzey", visibility: "public" });
  await raw.run(async (ctx) => {
    await ctx.db.insert("bookMembers", { bookId, userId: coauthor.userId, addedAt: 0 });
    await ctx.db.insert("betaReaders", { bookId, userId: beta.userId, addedAt: 0 });
    await ctx.runMutation(components.authUsername.public.setUsername, { userId: r1.userId, username: "birinci" });
  });
  const read = (userId: Id<"users">, chapterId: Id<"chapters">, createdAt = 1) =>
    raw.run((ctx) => ctx.db.insert("chapterReads", { userId, bookId, chapterId, createdAt }));
  return { raw, owner, coauthor, beta, r1, r2, stranger, bookId, read };
}

describe("stats.forBook access", () => {
  test("only the owner and co-authors see how a writing is read", async () => {
    const w = await world();
    await w.owner.t.mutation(api.chapters.create, { bookId: w.bookId, title: "Bir", content: doc("a"), status: "published" });
    for (const who of [w.owner, w.coauthor]) {
      expect((await who.t.query(api.stats.forBook, { bookId: w.bookId }))?.bookTitle).toBe("Kuzey");
    }
    for (const who of [w.beta, w.r1, w.stranger]) {
      expect(await who.t.query(api.stats.forBook, { bookId: w.bookId })).toBeNull();
    }
    expect(await w.raw.query(api.stats.forBook, { bookId: w.bookId })).toBeNull();
  });

  test("a private writing is just as closed to outsiders, and open to its owner", async () => {
    const w = await world();
    await w.owner.t.mutation(api.books.update, { bookId: w.bookId, visibility: "private" });
    expect(await w.owner.t.query(api.stats.forBook, { bookId: w.bookId })).not.toBeNull();
    expect(await w.stranger.t.query(api.stats.forBook, { bookId: w.bookId })).toBeNull();
  });

  test("a deleted writing gives nothing", async () => {
    const w = await world();
    await w.raw.run((ctx) => ctx.db.delete(w.bookId));
    expect(await w.owner.t.query(api.stats.forBook, { bookId: w.bookId })).toBeNull();
  });

  test("a writing with no chapters is empty, not an error", async () => {
    const w = await world();
    expect(await w.owner.t.query(api.stats.forBook, { bookId: w.bookId })).toEqual({
      bookTitle: "Kuzey",
      readers: 0,
      reads: 0,
      likes: 0,
      comments: 0,
      mainLine: [],
      branches: [],
      readTimes: [],
    });
  });
});

describe("stats.forBook numbers", () => {
  async function story() {
    const w = await world();
    const one = await w.owner.t.mutation(api.chapters.create, { bookId: w.bookId, title: "Bir", content: doc(words(10)), status: "published" });
    const two = await w.owner.t.mutation(api.chapters.create, { bookId: w.bookId, parentChapterId: one, title: "İki", content: doc(words(20)), status: "published" });
    // A second child of "Bir": not canonical, so a branch.
    const alt = await w.r1.t.mutation(api.chapters.create, { bookId: w.bookId, parentChapterId: one, title: "Başka", content: doc(words(5)), status: "published" });
    const draft = await w.owner.t.mutation(api.chapters.create, { bookId: w.bookId, parentChapterId: two, title: "Taslak", content: doc(words(99)), status: "draft" });
    return { ...w, one, two, alt, draft };
  }

  test("the main line follows the chosen continuation; other chapters are branches with their author", async () => {
    const s = await story();
    const stats = await s.owner.t.query(api.stats.forBook, { bookId: s.bookId });
    expect(stats?.mainLine.map((c) => [c.title, c.words])).toEqual([
      ["Bir", 10],
      ["İki", 20],
    ]);
    expect(stats?.branches.map((c) => [c.title, c.authorName, c.words])).toEqual([["Başka", "birinci", 5]]);
  });

  test("drafts are left out of everything", async () => {
    const s = await story();
    const stats = await s.owner.t.query(api.stats.forBook, { bookId: s.bookId });
    const titles = [...(stats?.mainLine ?? []), ...(stats?.branches ?? [])].map((c) => c.title);
    expect(titles).not.toContain("Taslak");
    await s.read(s.r2.userId, s.draft);
    expect((await s.owner.t.query(api.stats.forBook, { bookId: s.bookId }))?.reads).toBe(0);
  });

  test("a promoted continuation changes the main line", async () => {
    const s = await story();
    await s.raw.run(async (ctx) => {
      await ctx.db.patch(s.two, { isCanonical: false });
      await ctx.db.patch(s.alt, { isCanonical: true });
    });
    const stats = await s.owner.t.query(api.stats.forBook, { bookId: s.bookId });
    expect(stats?.mainLine.map((c) => c.title)).toEqual(["Bir", "Başka"]);
    expect(stats?.branches.map((c) => c.title)).toEqual(["İki"]);
  });

  test("readers are distinct people per chapter; reads count each chapter opened; writers' own visits don't count", async () => {
    const s = await story();
    await s.read(s.r1.userId, s.one, 10);
    await s.read(s.r1.userId, s.two, 20);
    await s.read(s.r2.userId, s.one, 30);
    await s.read(s.owner.userId, s.one, 40);
    await s.read(s.coauthor.userId, s.one, 50);
    // The branch author reading their own branch isn't a reader of it either.
    await s.read(s.r1.userId, s.alt, 60);
    await s.read(s.r2.userId, s.alt, 70);

    const stats = await s.owner.t.query(api.stats.forBook, { bookId: s.bookId });
    expect(stats?.mainLine.map((c) => [c.title, c.readers])).toEqual([
      ["Bir", 3],
      ["İki", 1],
    ]);
    expect(stats?.branches.map((c) => [c.title, c.readers])).toEqual([["Başka", 1]]);
    // r1, r2 and the co-author (not the owner, who is the writing's own writer).
    expect(stats?.readers).toBe(3);
    expect(stats?.reads).toBe(5);
    expect([...(stats?.readTimes ?? [])].sort((a, b) => a - b)).toEqual([10, 20, 30, 50, 70]);
  });

  test("branches are listed by how many read them", async () => {
    const s = await story();
    const third = await s.coauthor.t.mutation(api.chapters.create, { bookId: s.bookId, parentChapterId: s.one, title: "Üçüncü", content: doc("x"), status: "published" });
    await s.read(s.r2.userId, third);
    await s.read(s.stranger.userId, third);
    await s.read(s.r2.userId, s.alt);
    const stats = await s.owner.t.query(api.stats.forBook, { bookId: s.bookId });
    expect(stats?.branches.map((c) => [c.title, c.readers])).toEqual([
      ["Üçüncü", 2],
      ["Başka", 1],
    ]);
  });

  test("likes add the chapters' and the writing's own; comments count per chapter", async () => {
    const s = await story();
    await s.raw.run(async (ctx) => {
      await ctx.db.patch(s.bookId, { likeCount: 4 });
      await ctx.db.patch(s.one, { likeCount: 3 });
      await ctx.db.patch(s.alt, { likeCount: 2 });
      await ctx.db.patch(s.draft, { likeCount: 50 });
      for (const [target, n] of [[s.one, 2], [s.alt, 1]] as const) {
        for (let i = 0; i < n; i++) {
          await ctx.db.insert("comments", { userId: s.r2.userId, targetType: "chapter", targetId: target, content: "c", createdAt: i });
        }
      }
      // A comment on the whole writing isn't a chapter comment.
      await ctx.db.insert("comments", { userId: s.r2.userId, targetType: "book", targetId: s.bookId, content: "c", createdAt: 0 });
    });
    const stats = await s.owner.t.query(api.stats.forBook, { bookId: s.bookId });
    expect(stats?.likes).toBe(4 + 3 + 2);
    expect(stats?.comments).toBe(3);
    expect(stats?.mainLine[0]).toMatchObject({ likes: 3, comments: 2 });
    expect(stats?.branches[0]).toMatchObject({ likes: 2, comments: 1 });
  });

  test("an older chapter without a stored word count is counted from its text", async () => {
    const s = await story();
    await s.raw.run((ctx) => ctx.db.patch(s.two, { words: undefined }));
    const stats = await s.owner.t.query(api.stats.forBook, { bookId: s.bookId });
    expect(stats?.mainLine[1].words).toBe(20);
  });

  test("another writing's reads never leak in", async () => {
    const s = await story();
    const other = await s.owner.t.mutation(api.books.create, { title: "Güney", visibility: "public" });
    const foreign = await s.owner.t.mutation(api.chapters.create, { bookId: other, title: "Yabancı", content: doc("x"), status: "published" });
    await s.raw.run((ctx) => ctx.db.insert("chapterReads", { userId: s.r2.userId, bookId: other, chapterId: foreign, createdAt: 1 }));
    const stats = await s.owner.t.query(api.stats.forBook, { bookId: s.bookId });
    expect(stats?.reads).toBe(0);
    expect(stats?.mainLine.map((c) => c.title)).not.toContain("Yabancı");
  });
});
