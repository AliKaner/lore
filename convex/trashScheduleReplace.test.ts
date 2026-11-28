/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

const doc = (...paragraphs: string[]) =>
  JSON.stringify({
    type: "doc",
    content: paragraphs.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
  });

describe("trash", () => {
  test("a deleted writing is hidden from readers and co-writers, restored as it was, and gone for good when asked", async () => {
    const { t, authApi } = setupTest(modules);
    const owner = await signInAsNewUser(t, authApi);
    const reader = await signInAsNewUser(t, authApi);
    const bookId = await owner.t.mutation(api.books.create, { title: "Kuzey", visibility: "public" });
    const chapterId = await owner.t.mutation(api.chapters.create, { bookId, title: "Bir", content: doc("Sis"), status: "published" });

    await owner.t.mutation(api.books.remove, { bookId });
    expect(await reader.t.query(api.books.get, { bookId })).toBeNull();
    expect(await reader.t.query(api.chapters.get, { chapterId })).toBeNull();
    expect((await owner.t.query(api.books.myDesk, {})).map((b) => b._id)).toEqual([]);
    expect((await owner.t.query(api.books.trashed, {})).map((b) => b.title)).toEqual(["Kuzey"]);
    // The owner still opens it, to restore it.
    expect((await owner.t.query(api.books.get, { bookId }))?.trashedAt).toBeTypeOf("number");
    await expect(owner.t.mutation(api.books.update, { bookId, visibility: "public" })).rejects.toThrow();

    await owner.t.mutation(api.books.restore, { bookId });
    expect((await reader.t.query(api.books.get, { bookId }))?.visibility).toBe("public");

    await expect(owner.t.mutation(api.books.deleteForever, { bookId })).rejects.toThrow("Önce yazıyı çöp kutusuna taşı.");
    await owner.t.mutation(api.books.remove, { bookId });
    await owner.t.mutation(api.books.deleteForever, { bookId });
    await t.finishAllScheduledFunctions(() => {});
    expect(await t.run((ctx) => ctx.db.get(bookId))).toBeNull();
    expect(await t.run((ctx) => ctx.db.get(chapterId))).toBeNull();
  });
});

describe("scheduled publishing", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  test("a draft goes out at its time, and opens a private writing when asked", async () => {
    const { t, authApi } = setupTest(modules);
    const owner = await signInAsNewUser(t, authApi);
    const bookId = await owner.t.mutation(api.books.create, { title: "Gizli", visibility: "private" });
    const chapterId = await owner.t.mutation(api.chapters.create, { bookId, title: "Bir", content: doc("Sis"), status: "draft" });

    const at = Date.now() + 60 * 60_000;
    await expect(owner.t.mutation(api.chapters.schedulePublish, { chapterId, at: Date.now(), openBook: false })).rejects.toThrow();
    await owner.t.mutation(api.chapters.schedulePublish, { chapterId, at, openBook: true });
    expect((await owner.t.query(api.chapters.myDrafts, {}))[0].publishAt).toBe(at);

    vi.advanceTimersByTime(60 * 60_000 + 1000);
    await t.finishInProgressScheduledFunctions();
    const state = await t.run(async (ctx) => ({ chapter: await ctx.db.get(chapterId), book: await ctx.db.get(bookId) }));
    expect(state.chapter?.status).toBe("published");
    expect(state.chapter?.publishAt).toBeUndefined();
    expect(state.book?.visibility).toBe("public");
  });

  test("a cancelled schedule does nothing", async () => {
    const { t, authApi } = setupTest(modules);
    const owner = await signInAsNewUser(t, authApi);
    const bookId = await owner.t.mutation(api.books.create, { title: "Açık", visibility: "public" });
    const chapterId = await owner.t.mutation(api.chapters.create, { bookId, title: "Bir", content: doc("Sis"), status: "draft" });
    await owner.t.mutation(api.chapters.schedulePublish, { chapterId, at: Date.now() + 120_000, openBook: false });
    await owner.t.mutation(api.chapters.cancelSchedule, { chapterId });
    vi.advanceTimersByTime(200_000);
    await t.finishInProgressScheduledFunctions();
    expect((await t.run((ctx) => ctx.db.get(chapterId)))?.status).toBe("draft");
  });
});

describe("find and replace", () => {
  test("whole words in the writer's own chapters change; others' stay; the old text is kept", async () => {
    const { t, authApi } = setupTest(modules);
    const owner = await signInAsNewUser(t, authApi);
    const bookId = await owner.t.mutation(api.books.create, { title: "Kuzey", visibility: "public", kind: "story" });
    const one = await owner.t.mutation(api.chapters.create, {
      bookId,
      title: "Bir",
      content: doc("Selin kapıyı açtı.", "Selinay değil, selin."),
      status: "published",
    });
    const guest = await signInAsNewUser(t, authApi);
    await guest.t.mutation(api.chapters.create, { bookId, parentChapterId: one, title: "Dal", content: doc("Selin uyudu."), status: "published" });

    const preview = await owner.t.query(api.replace.preview, { bookId, find: "selin", matchCase: false, wholeWord: true });
    expect(preview?.total).toBe(2);
    expect(preview?.othersCount).toBe(1);

    const result = await owner.t.mutation(api.replace.apply, { bookId, find: "selin", replace: "Selen", matchCase: false, wholeWord: true });
    expect(result).toEqual({ changedChapters: 1, replacements: 2, more: false });
    const after = await t.run(async (ctx) => ({
      chapter: await ctx.db.get(one),
      versions: await ctx.db.query("chapterVersions").collect(),
    }));
    expect(after.chapter?.content).toContain("Selen kapıyı açtı.");
    expect(after.chapter?.content).toContain("Selinay değil, Selen.");
    expect(after.versions.some((v) => v.content.includes("Selin kapıyı"))).toBe(true);
    // The guest's branch is untouched, and a stranger can't run it.
    expect(JSON.stringify(await t.run((ctx) => ctx.db.query("chapters").collect()))).toContain("Selin uyudu.");
    const stranger = await signInAsNewUser(t, authApi);
    await expect(stranger.t.mutation(api.replace.apply, { bookId, find: "a", replace: "b", matchCase: false, wholeWord: false })).rejects.toThrow();
  });
});
