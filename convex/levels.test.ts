/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";
import { levelForXp } from "./users";

const modules = import.meta.glob("./**/*.ts");

const doc = (text: string) =>
  JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

describe("levelForXp", () => {
  test.each([
    [0, 1],
    [1, 1],
    [99, 1],
    [100, 2],
    [199, 2],
    [200, 3],
    [999, 10],
    [1_000, 11],
  ])("%d xp is level %d", (xp, level) => {
    expect(levelForXp(xp)).toBe(level);
  });

  test("never drops as xp grows, rises by at most one per point, and is always a whole number ≥ 1", () => {
    let previous = levelForXp(0);
    for (let xp = 0; xp <= 5_000; xp++) {
      const level = levelForXp(xp);
      expect(Number.isInteger(level)).toBe(true);
      expect(level).toBeGreaterThanOrEqual(1);
      expect(level - previous).toBeGreaterThanOrEqual(0);
      expect(level - previous).toBeLessThanOrEqual(1);
      previous = level;
    }
  });
});

async function world() {
  const { t: raw, authApi } = setupTest(modules);
  const author = await signInAsNewUser(raw, authApi);
  const bookId = await author.t.mutation(api.books.create, { title: "Kitap", visibility: "public" });
  const chapterId = await author.t.mutation(api.chapters.create, { bookId, title: "Bir", content: doc("a b"), status: "published" });
  const reader = await signInAsNewUser(raw, authApi);
  const user = (id: Id<"users">) => raw.run((ctx) => ctx.db.get(id));
  return { raw, authApi, author, reader, bookId, chapterId, user };
}

describe("xp from reading", () => {
  test("a reader gains xp for a chapter someone else wrote, once", async () => {
    const w = await world();
    await w.reader.t.mutation(api.reading.markChapterRead, { chapterId: w.chapterId });
    expect(await w.user(w.reader.userId)).toMatchObject({ xp: 10, level: 1 });
  });

  test("the level turns over exactly when xp reaches the next hundred", async () => {
    const w = await world();
    await w.raw.run((ctx) => ctx.db.patch(w.reader.userId, { xp: 90, level: 1 }));
    await w.reader.t.mutation(api.reading.markChapterRead, { chapterId: w.chapterId });
    expect(await w.user(w.reader.userId)).toMatchObject({ xp: 100, level: 2 });

    await w.raw.run((ctx) => ctx.db.patch(w.reader.userId, { xp: 80, level: 1 }));
    const second = await w.author.t.mutation(api.chapters.create, { bookId: w.bookId, parentChapterId: w.chapterId, title: "İki", content: doc("x"), status: "published" });
    await w.reader.t.mutation(api.reading.markChapterRead, { chapterId: second });
    expect(await w.user(w.reader.userId)).toMatchObject({ xp: 90, level: 1 });
  });

  test("xp and level stay consistent after many reads", async () => {
    const w = await world();
    for (let i = 0; i < 12; i++) {
      const chapterId = await w.raw.run((ctx) =>
        ctx.db.insert("chapters", { bookId: w.bookId, authorId: w.author.userId, title: `B${i}`, content: "{}", order: i, isCanonical: false, status: "published", likeCount: 0, shareCount: 0, createdAt: 0 }),
      );
      await w.reader.t.mutation(api.reading.markChapterRead, { chapterId });
    }
    const user = await w.user(w.reader.userId);
    expect(user?.xp).toBe(120);
    expect(user?.level).toBe(levelForXp(120));
    expect(user?.level).toBe(2);
  });

  test("reading your own chapter earns nothing (but is recorded as read)", async () => {
    const w = await world();
    await w.author.t.mutation(api.reading.markChapterRead, { chapterId: w.chapterId });
    expect(await w.user(w.author.userId)).toMatchObject({ xp: 0, level: 1 });
    expect(await w.raw.run((ctx) => ctx.db.query("chapterReads").collect())).toHaveLength(1);
  });

  test("a chapter that can't be read earns nothing and records nothing", async () => {
    const w = await world();
    const hidden = await w.author.t.mutation(api.books.create, { title: "Gizli", visibility: "private" });
    const secret = await w.author.t.mutation(api.chapters.create, { bookId: hidden, title: "S", content: doc("x"), status: "published" });
    const draft = await w.author.t.mutation(api.chapters.create, { bookId: w.bookId, parentChapterId: w.chapterId, title: "T", content: doc("x"), status: "draft" });
    for (const chapterId of [secret, draft]) {
      await expect(w.reader.t.mutation(api.reading.markChapterRead, { chapterId })).rejects.toThrow();
    }
    expect(await w.user(w.reader.userId)).toMatchObject({ xp: 0, level: 1 });
    expect(await w.raw.run((ctx) => ctx.db.query("chapterReads").collect())).toEqual([]);
  });

  test("editing, unpublishing and republishing a chapter doesn't let the same reader earn it again", async () => {
    const w = await world();
    await w.reader.t.mutation(api.reading.markChapterRead, { chapterId: w.chapterId });
    await w.author.t.mutation(api.chapters.update, { chapterId: w.chapterId, content: doc("tamamen yeni metin") });
    await w.author.t.mutation(api.chapters.update, { chapterId: w.chapterId, status: "draft" });
    await w.author.t.mutation(api.chapters.update, { chapterId: w.chapterId, status: "published" });
    await w.reader.t.mutation(api.reading.markChapterRead, { chapterId: w.chapterId });
    expect((await w.user(w.reader.userId))?.xp).toBe(10);
  });

  test("two readers each earn their own xp; neither affects the other or the author", async () => {
    const w = await world();
    const other = await signInAsNewUser(w.raw, w.authApi);
    await w.reader.t.mutation(api.reading.markChapterRead, { chapterId: w.chapterId });
    await other.t.mutation(api.reading.markChapterRead, { chapterId: w.chapterId });
    expect((await w.user(w.reader.userId))?.xp).toBe(10);
    expect((await w.user(other.userId))?.xp).toBe(10);
    expect((await w.user(w.author.userId))?.xp).toBe(0);
  });
});

describe("xp is not earned by writing", () => {
  test("creating, editing, publishing and deleting chapters leaves xp and level alone", async () => {
    const w = await world();
    const c = await w.author.t.mutation(api.chapters.create, { bookId: w.bookId, parentChapterId: w.chapterId, title: "İki", content: doc("x ".repeat(500)), status: "draft" });
    await w.author.t.mutation(api.chapters.update, { chapterId: c, status: "published" });
    await w.author.t.mutation(api.chapters.update, { chapterId: c, content: doc("y ".repeat(900)) });
    await w.author.t.mutation(api.chapters.remove, { chapterId: c });
    expect(await w.user(w.author.userId)).toMatchObject({ xp: 0, level: 1 });
  });

  test("reading the same chapter repeatedly stays one read row and one payout", async () => {
    const w = await world();
    await w.reader.t.mutation(api.reading.markChapterRead, { chapterId: w.chapterId });
    await w.reader.t.mutation(api.reading.markChapterRead, { chapterId: w.chapterId });
    expect(await w.raw.run((ctx) => ctx.db.query("chapterReads").collect())).toHaveLength(1);
    expect((await w.user(w.reader.userId))?.xp).toBe(10);
  });
});

describe("xp and level in public", () => {
  test("a profile shows xp and level but none of the private settings", async () => {
    const w = await world();
    await w.reader.t.mutation(api.reading.markChapterRead, { chapterId: w.chapterId });
    await w.reader.t.mutation(api.goals.setGoals, { writingGoal: 300 });
    await w.reader.t.mutation(api.goals.setTimezone, { offset: 60 });
    const profile = await w.author.t.query(api.users.publicProfile, { userId: w.reader.userId });
    expect(profile).toMatchObject({ xp: 10, level: 1 });
    expect(profile).not.toHaveProperty("writingGoal");
    expect(profile).not.toHaveProperty("tzOffset");
    expect(profile).not.toHaveProperty("readingGoal");
  });

  test("a new account starts at zero xp, level one", async () => {
    const w = await world();
    expect(await w.reader.t.query(api.users.me)).toMatchObject({ xp: 0, level: 1 });
  });
});
