/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

// Fake timers keep books.remove's far-off purge timer from firing mid-test.
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-26T09:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

async function world() {
  const { t: raw, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(raw, authApi);
  const coauthor = await signInAsNewUser(raw, authApi);
  const beta = await signInAsNewUser(raw, authApi);
  const reader = await signInAsNewUser(raw, authApi);
  const stranger = await signInAsNewUser(raw, authApi);
  const bookId = await owner.t.mutation(api.books.create, { title: "Kitap", visibility: "public" });
  const one = await owner.t.mutation(api.chapters.create, { bookId, title: "Bir", content: "{}", status: "published" });
  const two = await owner.t.mutation(api.chapters.create, { bookId, parentChapterId: one, title: "İki", content: "{}", status: "published" });
  const draft = await owner.t.mutation(api.chapters.create, { bookId, parentChapterId: two, title: "Taslak", content: "{}", status: "draft" });
  await raw.run(async (ctx) => {
    await ctx.db.insert("bookMembers", { bookId, userId: coauthor.userId, addedAt: 0 });
    await ctx.db.insert("betaReaders", { bookId, userId: beta.userId, addedAt: 0 });
  });
  const reads = () => raw.run((ctx) => ctx.db.query("chapterReads").collect());
  return { raw, authApi, owner, coauthor, beta, reader, stranger, bookId, one, two, draft, reads };
}

describe("reading.readInBook", () => {
  test("lists exactly the viewer's own reads of that writing, each chapter once", async () => {
    const w = await world();
    await w.reader.t.mutation(api.reading.markChapterRead, { chapterId: w.one });
    await w.reader.t.mutation(api.reading.markChapterRead, { chapterId: w.two });
    await w.reader.t.mutation(api.reading.markChapterRead, { chapterId: w.two });
    const got = await w.reader.t.query(api.reading.readInBook, { bookId: w.bookId });
    expect(got.map((r) => r.chapterId).sort()).toEqual([w.one, w.two].sort());
    expect(got.every((r) => typeof r.at === "number")).toBe(true);
  });

  test("one reader's progress is invisible to everyone else", async () => {
    const w = await world();
    await w.reader.t.mutation(api.reading.markChapterRead, { chapterId: w.one });
    await w.stranger.t.mutation(api.reading.markChapterRead, { chapterId: w.two });
    expect((await w.stranger.t.query(api.reading.readInBook, { bookId: w.bookId })).map((r) => r.chapterId)).toEqual([w.two]);
    expect(await w.owner.t.query(api.reading.readInBook, { bookId: w.bookId })).toEqual([]);
    expect(await w.coauthor.t.query(api.reading.readInBook, { bookId: w.bookId })).toEqual([]);
  });

  test("is scoped to the writing asked about", async () => {
    const w = await world();
    const other = await w.owner.t.mutation(api.books.create, { title: "Başka", visibility: "public" });
    const foreign = await w.owner.t.mutation(api.chapters.create, { bookId: other, title: "Y", content: "{}", status: "published" });
    await w.reader.t.mutation(api.reading.markChapterRead, { chapterId: w.one });
    await w.reader.t.mutation(api.reading.markChapterRead, { chapterId: foreign });
    expect((await w.reader.t.query(api.reading.readInBook, { bookId: w.bookId })).map((r) => r.chapterId)).toEqual([w.one]);
    expect((await w.reader.t.query(api.reading.readInBook, { bookId: other })).map((r) => r.chapterId)).toEqual([foreign]);
  });

  test("signed-out gets an empty list; so does a reader who has read nothing", async () => {
    const w = await world();
    await w.reader.t.mutation(api.reading.markChapterRead, { chapterId: w.one });
    expect(await w.raw.query(api.reading.readInBook, { bookId: w.bookId })).toEqual([]);
    expect(await w.stranger.t.query(api.reading.readInBook, { bookId: w.bookId })).toEqual([]);
  });

  test("a deleted writing's id yields an empty list for anyone", async () => {
    const w = await world();
    await w.raw.run(async (ctx) => {
      for (const row of await ctx.db.query("chapterReads").collect()) await ctx.db.delete(row._id);
      await ctx.db.delete(w.bookId);
    });
    expect(await w.reader.t.query(api.reading.readInBook, { bookId: w.bookId })).toEqual([]);
  });
});

describe("reading.markChapterRead access", () => {
  test("who may mark what: the public, a co-author, a beta reader on a private writing, and never a draft of someone else", async () => {
    const w = await world();
    await w.reader.t.mutation(api.reading.markChapterRead, { chapterId: w.one });
    await w.owner.t.mutation(api.books.update, { bookId: w.bookId, visibility: "private" });

    // Private now: the earlier reader and strangers are out, insiders in.
    await expect(w.stranger.t.mutation(api.reading.markChapterRead, { chapterId: w.one })).rejects.toThrow();
    await expect(w.reader.t.mutation(api.reading.markChapterRead, { chapterId: w.two })).rejects.toThrow();
    await w.coauthor.t.mutation(api.reading.markChapterRead, { chapterId: w.two });
    await w.beta.t.mutation(api.reading.markChapterRead, { chapterId: w.two });
    // A draft is for its author only.
    for (const who of [w.coauthor, w.beta, w.stranger, w.reader]) {
      await expect(who.t.mutation(api.reading.markChapterRead, { chapterId: w.draft })).rejects.toThrow();
    }
    const byUser = (await w.reads()).map((r) => r.userId).sort();
    expect(byUser).toEqual([w.reader.userId, w.coauthor.userId, w.beta.userId].sort());
  });

  test("a trashed writing can't be read into, and signed-out callers are refused", async () => {
    const w = await world();
    await w.owner.t.mutation(api.books.remove, { bookId: w.bookId });
    await expect(w.reader.t.mutation(api.reading.markChapterRead, { chapterId: w.one })).rejects.toThrow();
    await expect(w.raw.mutation(api.reading.markChapterRead, { chapterId: w.one })).rejects.toThrow();
    expect(await w.reads()).toEqual([]);
  });

  test("a deleted chapter can't be marked", async () => {
    const w = await world();
    await w.owner.t.mutation(api.chapters.remove, { chapterId: w.draft });
    await w.owner.t.mutation(api.chapters.remove, { chapterId: w.two });
    await expect(w.reader.t.mutation(api.reading.markChapterRead, { chapterId: w.two })).rejects.toThrow();
    expect(await w.reads()).toEqual([]);
  });

  test("the read keeps the writing and chapter it belongs to, and the time", async () => {
    const w = await world();
    await w.reader.t.mutation(api.reading.markChapterRead, { chapterId: w.two });
    const [row] = await w.reads();
    expect(row).toMatchObject({ userId: w.reader.userId, bookId: w.bookId, chapterId: w.two });
    expect(row.createdAt).toBeGreaterThanOrEqual(new Date("2026-11-26T09:00:00Z").getTime());
  });
});

describe("reading.myLibrary", () => {
  test("lists only my own reads, newest-read writing first, with counts", async () => {
    const w = await world();
    const second = await w.owner.t.mutation(api.books.create, { title: "İkinci", visibility: "public" });
    const secondOne = await w.owner.t.mutation(api.chapters.create, { bookId: second, title: "S", content: "{}", status: "published" });
    await w.reader.t.mutation(api.reading.markChapterRead, { chapterId: w.one });
    await w.reader.t.mutation(api.reading.markChapterRead, { chapterId: w.two });
    vi.setSystemTime(Date.now() + 60_000);
    await w.reader.t.mutation(api.reading.markChapterRead, { chapterId: secondOne });
    await w.stranger.t.mutation(api.reading.markChapterRead, { chapterId: w.one });

    const library = await w.reader.t.query(api.reading.myLibrary, {});
    expect(library.map((e) => [e.book._id, e.chaptersRead])).toEqual([
      [second, 1],
      [w.bookId, 2],
    ]);
    expect(library[0].lastReadAt).toBeGreaterThan(library[1].lastReadAt);
    expect(await w.owner.t.query(api.reading.myLibrary, {})).toEqual([]);
  });

  test("a writing that went private or to the trash disappears from the library; the owner's secret token never leaks", async () => {
    const w = await world();
    await w.reader.t.mutation(api.reading.markChapterRead, { chapterId: w.one });
    const open = await w.reader.t.query(api.reading.myLibrary, {});
    expect(open).toHaveLength(1);
    expect(open[0].book).not.toHaveProperty("betaToken");

    await w.owner.t.mutation(api.books.update, { bookId: w.bookId, visibility: "private" });
    expect(await w.reader.t.query(api.reading.myLibrary, {})).toEqual([]);
    // The reader's own record of having read it is theirs to keep.
    expect(await w.reader.t.query(api.reading.readInBook, { bookId: w.bookId })).toHaveLength(1);

    await w.owner.t.mutation(api.books.update, { bookId: w.bookId, visibility: "public" });
    expect(await w.reader.t.query(api.reading.myLibrary, {})).toHaveLength(1);
    await w.owner.t.mutation(api.books.remove, { bookId: w.bookId });
    expect(await w.reader.t.query(api.reading.myLibrary, {})).toEqual([]);
  });

  test("an insider keeps a private writing in their library, and signed-out is refused", async () => {
    const w = await world();
    await w.owner.t.mutation(api.books.update, { bookId: w.bookId, visibility: "private" });
    await w.beta.t.mutation(api.reading.markChapterRead, { chapterId: w.one });
    expect((await w.beta.t.query(api.reading.myLibrary, {})).map((e) => e.book._id)).toEqual([w.bookId]);
    await expect(w.raw.query(api.reading.myLibrary, {})).rejects.toThrow();
  });
});
