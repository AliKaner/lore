/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";
import { MAX_VERSIONS, SNAPSHOT_GAP_MS, snapshotBeforeChange, wordsIn } from "./versions";

const modules = import.meta.glob("./**/*.ts");

const doc = (...paragraphs: string[]) =>
  JSON.stringify({
    type: "doc",
    content: paragraphs.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
  });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-25T10:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

async function setup() {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const ada = await signInAsNewUser(t, authApi);
  const stranger = await signInAsNewUser(t, authApi);
  const bookId = await owner.t.mutation(api.books.create, { title: "Roman", visibility: "private" });
  await t.run((ctx) => ctx.db.insert("bookMembers", { bookId, userId: ada.userId, addedAt: 1 }));
  const chapter = (authorId: Id<"users">, content = doc("ilk hali"), title = "Bir") =>
    t.run((ctx) =>
      ctx.db.insert("chapters", {
        bookId, authorId, title, content, order: 0, isCanonical: true, status: "published",
        likeCount: 0, shareCount: 0, createdAt: 1,
      }),
    );
  const versionsOf = (chapterId: Id<"chapters">) =>
    t.run((ctx) =>
      ctx.db.query("chapterVersions").withIndex("by_chapter_and_time", (q) => q.eq("chapterId", chapterId)).collect(),
    );
  // Calls snapshotBeforeChange the way a mutation would, against the stored chapter.
  const snapshot = (chapterId: Id<"chapters">, next: Parameters<typeof snapshotBeforeChange>[2], force = false) =>
    t.run(async (ctx) => {
      const current = (await ctx.db.get(chapterId)) as Doc<"chapters">;
      await snapshotBeforeChange(ctx, current, next, force);
    });
  return { t, owner, ada, stranger, bookId, chapter, versionsOf, snapshot };
}

describe("wordsIn", () => {
  test.each([
    ["an empty document", "{}", 0],
    ["an empty doc node", JSON.stringify({ type: "doc", content: [] }), 0],
    ["a single paragraph", doc("bir iki üç"), 3],
    ["words separated by runs of whitespace", doc("  bir   iki \n üç  "), 3],
    ["two paragraphs without a space between them", doc("bir", "iki"), 2],
    ["whitespace only", doc("   "), 0],
    ["text nodes of one word", JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "ke" }, { type: "text", text: "lime" }] }] }), 1],
    ["a heading and a nested list item", JSON.stringify({ type: "doc", content: [
      { type: "heading", content: [{ type: "text", text: "Başlık" }] },
      { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "bir iki" }] }] }] },
    ] }), 3],
    ["legacy HTML, tags stripped", "<p>bir <b>iki</b></p><p>üç</p>", 3],
    ["plain text", "bir iki üç dört", 4],
    ["an empty string", "", 0],
  ])("counts %s", (_name, content, expected) => {
    expect(wordsIn(content)).toBe(expected);
  });
});

describe("snapshotBeforeChange", () => {
  test("nothing is saved when the title and text stay as they are", async () => {
    const w = await setup();
    const id = await w.chapter(w.owner.userId);
    await w.snapshot(id, {});
    await w.snapshot(id, { content: doc("ilk hali"), title: "Bir" }, true);
    await w.snapshot(id, { status: "published" });
    await w.snapshot(id, { status: "draft" }, true);
    expect(await w.versionsOf(id)).toEqual([]);
  });

  test("a changed text or a changed title saves the state before, with its own words and author", async () => {
    const w = await setup();
    const id = await w.chapter(w.ada.userId, doc("bir iki üç"), "Ada'nın");
    const started = Date.now();
    await w.snapshot(id, { content: doc("başka") });
    let [version] = await w.versionsOf(id);
    expect(version).toMatchObject({
      chapterId: id, authorId: w.ada.userId, title: "Ada'nın", content: doc("bir iki üç"), words: 3, reason: "edit",
    });
    expect(version.createdAt).toBeGreaterThanOrEqual(started);
    vi.setSystemTime(Date.now() + SNAPSHOT_GAP_MS + 1000);
    await w.snapshot(id, { title: "Yeni başlık" });
    expect(await w.versionsOf(id)).toHaveLength(2);
    version = (await w.versionsOf(id))[1];
    expect(version.reason).toBe("edit");
  });

  test("edits just inside the gap are not saved; just past it they are", async () => {
    const w = await setup();
    const id = await w.chapter(w.owner.userId);
    await w.snapshot(id, { content: doc("a") });
    vi.setSystemTime(Date.now() + SNAPSHOT_GAP_MS - 5000);
    await w.snapshot(id, { content: doc("b") });
    expect(await w.versionsOf(id)).toHaveLength(1);
    vi.setSystemTime(Date.now() + 10_000);
    await w.snapshot(id, { content: doc("c") });
    expect(await w.versionsOf(id)).toHaveLength(2);
  });

  test("publishing and forcing both ignore the gap; publishing is labelled", async () => {
    const w = await setup();
    const id = await w.chapter(w.owner.userId);
    await w.snapshot(id, { content: doc("a") });
    await w.snapshot(id, { content: doc("b"), status: "published" });
    await w.snapshot(id, { content: doc("c") }, true);
    const reasons = (await w.versionsOf(id)).map((v) => v.reason);
    expect(reasons).toEqual(["edit", "publish", "edit"]);
  });

  test("the gap is per chapter", async () => {
    const w = await setup();
    const a = await w.chapter(w.owner.userId);
    const b = await w.chapter(w.owner.userId);
    await w.snapshot(a, { content: doc("x") });
    await w.snapshot(b, { content: doc("x") });
    expect(await w.versionsOf(a)).toHaveLength(1);
    expect(await w.versionsOf(b)).toHaveLength(1);
  });

  test("only the newest MAX_VERSIONS stay, the oldest go, other chapters are left alone", async () => {
    const w = await setup();
    const id = await w.chapter(w.owner.userId, doc("hal 0"));
    const other = await w.chapter(w.owner.userId, doc("öteki"));
    await w.snapshot(other, { content: doc("öteki 2") });
    await w.t.run(async (ctx) => {
      for (let i = 0; i < MAX_VERSIONS + 7; i++) {
        vi.setSystemTime(Date.now() + 1000);
        const current = (await ctx.db.get(id)) as Doc<"chapters">;
        const next = doc(`hal ${i + 1}`);
        await snapshotBeforeChange(ctx, current, { content: next }, true);
        await ctx.db.patch(id, { content: next });
      }
    });
    const versions = await w.versionsOf(id);
    expect(versions).toHaveLength(MAX_VERSIONS);
    // Versions hold hal 0..56; the newest 50 are hal 7..56.
    expect(versions[0].content).toBe(doc("hal 7"));
    expect(versions[versions.length - 1].content).toBe(doc(`hal ${MAX_VERSIONS + 6}`));
    expect(await w.versionsOf(other)).toHaveLength(1);
  });
});

describe("versions.list and versions.get", () => {
  test("list is newest first and leaves the text out", async () => {
    const w = await setup();
    const id = await w.chapter(w.owner.userId, doc("bir"), "Başlık");
    for (const text of ["iki", "üç", "dört"]) {
      await w.owner.t.mutation(api.chapters.update, { chapterId: id, content: doc(text), status: "published" });
      vi.setSystemTime(Date.now() + 1000);
    }
    const list = await w.owner.t.query(api.versions.list, { chapterId: id });
    expect(list).toHaveLength(3);
    expect(list.map((v) => v.createdAt)).toEqual([...list.map((v) => v.createdAt)].sort((p, q) => q - p));
    expect(Object.keys(list[0]).sort()).toEqual(["_id", "createdAt", "reason", "title", "words"]);
    const texts = await Promise.all(list.map(async (v) => (await w.owner.t.query(api.versions.get, { versionId: v._id }))?.content));
    expect(texts).toEqual([doc("üç"), doc("iki"), doc("bir")]);
  });

  test("list is capped at MAX_VERSIONS even if more rows exist", async () => {
    const w = await setup();
    const id = await w.chapter(w.owner.userId);
    await w.t.run(async (ctx) => {
      for (let i = 0; i < MAX_VERSIONS + 10; i++) {
        await ctx.db.insert("chapterVersions", {
          chapterId: id, authorId: w.owner.userId, title: "T", content: "{}", words: 0, reason: "edit", createdAt: i,
        });
      }
    });
    const list = await w.owner.t.query(api.versions.list, { chapterId: id });
    expect(list).toHaveLength(MAX_VERSIONS);
    expect(list[0].createdAt).toBe(MAX_VERSIONS + 9);
  });

  test("only the chapter's author sees its history: not the book's owner, nor strangers, nor signed-out callers", async () => {
    const w = await setup();
    const hers = await w.chapter(w.ada.userId, doc("adanın"));
    await w.ada.t.mutation(api.chapters.update, { chapterId: hers, content: doc("yeni") });
    const [version] = await w.versionsOf(hers);
    expect(await w.ada.t.query(api.versions.list, { chapterId: hers })).toHaveLength(1);
    expect((await w.ada.t.query(api.versions.get, { versionId: version._id }))?.content).toBe(doc("adanın"));
    for (const who of [w.owner, w.stranger, { t: w.t }]) {
      expect(await who.t.query(api.versions.list, { chapterId: hers })).toEqual([]);
      expect(await who.t.query(api.versions.get, { versionId: version._id })).toBeNull();
    }
  });

  test("a missing chapter or version gives nothing", async () => {
    const w = await setup();
    const id = await w.chapter(w.owner.userId);
    await w.owner.t.mutation(api.chapters.update, { chapterId: id, content: doc("yeni") });
    const [version] = await w.versionsOf(id);
    await w.t.run(async (ctx) => {
      await ctx.db.delete(version._id);
      await ctx.db.delete(id);
    });
    expect(await w.owner.t.query(api.versions.list, { chapterId: id })).toEqual([]);
    expect(await w.owner.t.query(api.versions.get, { versionId: version._id })).toBeNull();
  });
});

describe("history through chapters.update", () => {
  test("autosaves inside the gap make one version; after the gap, another", async () => {
    const w = await setup();
    const id = await w.chapter(w.owner.userId, doc("ilk"));
    await w.owner.t.mutation(api.chapters.update, { chapterId: id, content: doc("a") });
    await w.owner.t.mutation(api.chapters.update, { chapterId: id, content: doc("b") });
    expect(await w.versionsOf(id)).toHaveLength(1);
    vi.setSystemTime(Date.now() + SNAPSHOT_GAP_MS + 1000);
    await w.owner.t.mutation(api.chapters.update, { chapterId: id, content: doc("c") });
    const versions = await w.versionsOf(id);
    expect(versions.map((v) => v.content)).toEqual([doc("ilk"), doc("b")]);
  });

  test("a status-only change leaves no version; the same text saved again leaves none either", async () => {
    const w = await setup();
    const id = await w.chapter(w.owner.userId, doc("ilk"));
    await w.owner.t.mutation(api.chapters.update, { chapterId: id, status: "draft" });
    await w.owner.t.mutation(api.chapters.update, { chapterId: id, content: doc("ilk") });
    expect(await w.versionsOf(id)).toEqual([]);
  });

  test("a co-author cannot edit the owner's chapter, so no history appears", async () => {
    const w = await setup();
    const id = await w.chapter(w.owner.userId);
    await expect(w.ada.t.mutation(api.chapters.update, { chapterId: id, content: doc("x") })).rejects.toThrow();
    expect(await w.versionsOf(id)).toEqual([]);
  });
});
