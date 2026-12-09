/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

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
  const marks = () => raw.run((ctx) => ctx.db.query("bookmarks").collect());
  return { raw, authApi, owner, coauthor, beta, reader, stranger, bookId, one, two, draft, marks };
}

describe("bookmarks.remove", () => {
  test("removes my bookmark in that chapter and leaves my other chapters' bookmarks alone", async () => {
    const w = await world();
    await w.reader.t.mutation(api.bookmarks.set, { chapterId: w.one, quote: "a", before: "" });
    await w.reader.t.mutation(api.bookmarks.set, { chapterId: w.two, quote: "b", before: "" });
    await w.reader.t.mutation(api.bookmarks.remove, { chapterId: w.one });
    expect(await w.reader.t.query(api.bookmarks.mine, { chapterId: w.one })).toBeNull();
    expect(await w.reader.t.query(api.bookmarks.mine, { chapterId: w.two })).toMatchObject({ quote: "b" });
  });

  test("never touches someone else's bookmark in the same chapter", async () => {
    const w = await world();
    await w.reader.t.mutation(api.bookmarks.set, { chapterId: w.one, quote: "benim", before: "" });
    await w.coauthor.t.mutation(api.bookmarks.set, { chapterId: w.one, quote: "onun", before: "" });
    await w.stranger.t.mutation(api.bookmarks.remove, { chapterId: w.one });
    await w.owner.t.mutation(api.bookmarks.remove, { chapterId: w.one });
    expect(await w.marks()).toHaveLength(2);
    await w.coauthor.t.mutation(api.bookmarks.remove, { chapterId: w.one });
    expect((await w.marks()).map((m) => m.userId)).toEqual([w.reader.userId]);
  });

  test("removing when there is nothing to remove is a no-op; signed-out is refused", async () => {
    const w = await world();
    await w.reader.t.mutation(api.bookmarks.remove, { chapterId: w.one });
    await w.reader.t.mutation(api.bookmarks.set, { chapterId: w.one, quote: "a", before: "" });
    await expect(w.raw.mutation(api.bookmarks.remove, { chapterId: w.one })).rejects.toThrow();
    expect(await w.marks()).toHaveLength(1);
  });

  test("a reader can still clear their bookmark after the writing went private", async () => {
    const w = await world();
    await w.reader.t.mutation(api.bookmarks.set, { chapterId: w.one, quote: "a", before: "" });
    await w.owner.t.mutation(api.books.update, { bookId: w.bookId, visibility: "private" });
    expect(await w.reader.t.query(api.bookmarks.mine, { chapterId: w.one })).toBeNull();
    await w.reader.t.mutation(api.bookmarks.remove, { chapterId: w.one });
    expect(await w.marks()).toEqual([]);
  });

  test("deleting a chapter's purge sweeps every reader's bookmark in it", async () => {
    const w = await world();
    await w.owner.t.mutation(api.chapters.remove, { chapterId: w.draft });
    await w.reader.t.mutation(api.bookmarks.set, { chapterId: w.two, quote: "a", before: "" });
    await w.stranger.t.mutation(api.bookmarks.set, { chapterId: w.two, quote: "b", before: "" });
    await w.reader.t.mutation(api.bookmarks.set, { chapterId: w.one, quote: "c", before: "" });
    await w.owner.t.mutation(api.chapters.remove, { chapterId: w.two });
    await w.raw.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await w.marks()).map((m) => m.chapterId)).toEqual([w.one]);
  });
});

describe("bookmarks.set / mine authorization", () => {
  test("who may bookmark: the public, a co-author, a beta reader on a private writing; not strangers once it is private", async () => {
    const w = await world();
    await w.owner.t.mutation(api.books.update, { bookId: w.bookId, visibility: "private" });
    await expect(w.stranger.t.mutation(api.bookmarks.set, { chapterId: w.one, quote: "a", before: "" })).rejects.toThrow();
    await expect(w.reader.t.mutation(api.bookmarks.set, { chapterId: w.one, quote: "a", before: "" })).rejects.toThrow();
    await expect(w.raw.mutation(api.bookmarks.set, { chapterId: w.one, quote: "a", before: "" })).rejects.toThrow();
    for (const who of [w.owner, w.coauthor, w.beta]) {
      await who.t.mutation(api.bookmarks.set, { chapterId: w.one, quote: "a", before: "" });
      expect(await who.t.query(api.bookmarks.mine, { chapterId: w.one })).toMatchObject({ quote: "a", userId: who.userId });
    }
    expect(await w.marks()).toHaveLength(3);
  });

  test("a draft can be bookmarked by its author only", async () => {
    const w = await world();
    await w.owner.t.mutation(api.bookmarks.set, { chapterId: w.draft, quote: "a", before: "" });
    for (const who of [w.coauthor, w.beta, w.reader, w.stranger]) {
      await expect(who.t.mutation(api.bookmarks.set, { chapterId: w.draft, quote: "a", before: "" })).rejects.toThrow();
      expect(await who.t.query(api.bookmarks.mine, { chapterId: w.draft })).toBeNull();
    }
    expect(await w.marks()).toHaveLength(1);
  });

  test("a bookmark is readable only by the person who made it", async () => {
    const w = await world();
    await w.reader.t.mutation(api.bookmarks.set, { chapterId: w.one, quote: "gizli", before: "" });
    expect(await w.stranger.t.query(api.bookmarks.mine, { chapterId: w.one })).toBeNull();
    expect(await w.owner.t.query(api.bookmarks.mine, { chapterId: w.one })).toBeNull();
    expect(await w.raw.query(api.bookmarks.mine, { chapterId: w.one })).toBeNull();
  });

  test("a trashed writing hides the chapter from everyone but its owner", async () => {
    const w = await world();
    await w.reader.t.mutation(api.bookmarks.set, { chapterId: w.one, quote: "a", before: "" });
    await w.owner.t.mutation(api.books.remove, { bookId: w.bookId });
    expect(await w.reader.t.query(api.bookmarks.mine, { chapterId: w.one })).toBeNull();
    await expect(w.reader.t.mutation(api.bookmarks.set, { chapterId: w.one, quote: "b", before: "" })).rejects.toThrow();
    expect(await w.marks()).toHaveLength(1);
  });
});

describe("bookmarks.set limits and shape", () => {
  test("there is only ever one per reader per chapter; setting again moves it", async () => {
    const w = await world();
    const first = await w.reader.t.mutation(api.bookmarks.set, { chapterId: w.one, quote: "ilk", before: "x", style: "star" });
    vi.setSystemTime(Date.now() + 60_000);
    const second = await w.reader.t.mutation(api.bookmarks.set, { chapterId: w.one, quote: "ikinci", before: "y" });
    expect(second).toBe(first);
    const rows = await w.marks();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ quote: "ikinci", before: "y", style: "star" });
    expect(rows[0].createdAt).toBeGreaterThanOrEqual(new Date("2026-11-26T09:01:00Z").getTime());
  });

  test("one per chapter, but any number of chapters; each remembers its book", async () => {
    const w = await world();
    await w.reader.t.mutation(api.bookmarks.set, { chapterId: w.one, quote: "a", before: "" });
    await w.reader.t.mutation(api.bookmarks.set, { chapterId: w.two, quote: "b", before: "" });
    expect((await w.marks()).map((m) => m.bookId)).toEqual([w.bookId, w.bookId]);
  });

  test("quote and context are trimmed and capped at 400 characters", async () => {
    const w = await world();
    await w.reader.t.mutation(api.bookmarks.set, { chapterId: w.one, quote: `  ${"q".repeat(450)}  `, before: `${"b".repeat(450)}` });
    const [row] = await w.marks();
    expect(row.quote).toBe("q".repeat(400));
    expect(row.before).toBe("b".repeat(400));
    await w.reader.t.mutation(api.bookmarks.set, { chapterId: w.one, quote: "  kısa  ", before: "   " });
    expect(await w.reader.t.query(api.bookmarks.mine, { chapterId: w.one })).toMatchObject({ quote: "kısa", before: "" });
  });

  test.each(["", "   ", "\n\t"])("a blank quote %j sets nothing and keeps the old bookmark", async (quote) => {
    const w = await world();
    await expect(w.reader.t.mutation(api.bookmarks.set, { chapterId: w.one, quote, before: "x" })).rejects.toThrow();
    expect(await w.marks()).toEqual([]);
    await w.reader.t.mutation(api.bookmarks.set, { chapterId: w.one, quote: "iyi", before: "" });
    await expect(w.reader.t.mutation(api.bookmarks.set, { chapterId: w.one, quote, before: "" })).rejects.toThrow();
    expect((await w.marks())[0].quote).toBe("iyi");
  });

  test("an unknown style is refused", async () => {
    const w = await world();
    // @ts-expect-error not a bookmark style
    await expect(w.reader.t.mutation(api.bookmarks.set, { chapterId: w.one, quote: "a", before: "", style: "sparkle" })).rejects.toThrow();
    expect(await w.marks()).toEqual([]);
  });

  test("restyling with no bookmark creates none; signed-out is refused", async () => {
    const w = await world();
    await w.reader.t.mutation(api.bookmarks.restyle, { chapterId: w.one, style: "heart" });
    expect(await w.marks()).toEqual([]);
    await expect(w.raw.mutation(api.bookmarks.restyle, { chapterId: w.one, style: "heart" })).rejects.toThrow();
  });
});
