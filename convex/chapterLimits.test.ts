/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

const doc = (text: string) =>
  JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

const withNote = JSON.stringify({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [{ type: "text", text: "limana", marks: [{ type: "authorNote", attrs: { note: "sır-not" } }] }],
    },
  ],
});

async function openBook() {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const bookId = await owner.t.mutation(api.books.create, { title: "Kuzey", visibility: "public", kind: "story" });
  const rootId = await owner.t.mutation(api.chapters.create, { bookId, title: "Kök", content: doc("kök"), status: "published" });
  return { t, authApi, owner, bookId, rootId };
}

type World = Awaited<ReturnType<typeof openBook>>;

// Chapters written straight into the table, to reach the caps without
// spending the write limiter.
async function seed(w: World, bookId: Id<"books">, parent: Id<"chapters">, authorId: Id<"users">, count: number, content = "{}") {
  await w.t.run(async (ctx) => {
    for (let i = 0; i < count; i++) {
      await ctx.db.insert("chapters", {
        bookId,
        parentChapterId: parent,
        authorId,
        title: `Dal ${i}`,
        content,
        order: i + 1,
        isCanonical: false,
        status: "published",
        words: 1,
        likeCount: 0,
        shareCount: 0,
        createdAt: Date.now(),
      });
    }
  });
}

describe("branch parents", () => {
  test("a parent from another book is refused for everyone, and nobody is notified", async () => {
    const w = await openBook();
    const other = await signInAsNewUser(w.t, w.authApi);
    const otherBook = await other.t.mutation(api.books.create, { title: "Başka", visibility: "public", kind: "story" });
    const otherRoot = await other.t.mutation(api.chapters.create, { bookId: otherBook, title: "Kök", content: "{}", status: "published" });
    const fan = await signInAsNewUser(w.t, w.authApi);

    // The attacker names their victim's chapter as the parent in someone else's book.
    await expect(
      fan.t.mutation(api.chapters.create, { bookId: w.bookId, parentChapterId: otherRoot, title: "Spam", content: "{}", status: "published" }),
    ).rejects.toThrow("Bölüm bulunamadı.");
    // The owner of the book can't mix books either.
    await expect(
      w.owner.t.mutation(api.chapters.create, { bookId: w.bookId, parentChapterId: otherRoot, title: "Karışık", content: "{}", status: "draft" }),
    ).rejects.toThrow("Bölüm bulunamadı.");
    await w.t.finishAllScheduledFunctions(() => {});
    expect(await other.t.query(api.notifications.unreadCount, {})).toBe(0);

    // The honest branch still works, and tells the chapter's author once.
    await fan.t.mutation(api.chapters.create, { bookId: w.bookId, parentChapterId: w.rootId, title: "Dal", content: "{}", status: "published" });
    expect(await w.owner.t.query(api.notifications.unreadCount, {})).toBe(1);
  });
});

describe("branch caps", () => {
  test("a stranger can open only so many branches in one book", async () => {
    const w = await openBook();
    const fan = await signInAsNewUser(w.t, w.authApi);
    await seed(w, w.bookId, w.rootId, fan.userId, 30);
    await expect(
      fan.t.mutation(api.chapters.create, { bookId: w.bookId, parentChapterId: w.rootId, title: "31.", content: "{}", status: "published" }),
    ).rejects.toThrow("Bu kitapta en fazla 30 dal açabilirsin.");
    // Someone else still can.
    const another = await signInAsNewUser(w.t, w.authApi);
    await another.t.mutation(api.chapters.create, { bookId: w.bookId, parentChapterId: w.rootId, title: "Dal", content: "{}", status: "published" });
  });

  test("a chapter has at most 50 branches under it", async () => {
    const w = await openBook();
    const others = await signInAsNewUser(w.t, w.authApi);
    await seed(w, w.bookId, w.rootId, others.userId, 49);
    // 49 are there: the 50th goes in, the next does not.
    const fan = await signInAsNewUser(w.t, w.authApi);
    await fan.t.mutation(api.chapters.create, { bookId: w.bookId, parentChapterId: w.rootId, title: "50.", content: "{}", status: "published" });
    const late = await signInAsNewUser(w.t, w.authApi);
    await expect(
      late.t.mutation(api.chapters.create, { bookId: w.bookId, parentChapterId: w.rootId, title: "51.", content: "{}", status: "published" }),
    ).rejects.toThrow("Bu bölümün altında en fazla 50 dal olabilir.");
    await expect(
      w.owner.t.mutation(api.chapters.create, { bookId: w.bookId, parentChapterId: w.rootId, title: "Sahip", content: "{}", status: "published" }),
    ).rejects.toThrow("Bu bölümün altında en fazla 50 dal olabilir.");
  });

  test("titles and texts have a size, on create and on update", async () => {
    const w = await openBook();
    const long = "x".repeat(201);
    await expect(
      w.owner.t.mutation(api.chapters.create, { bookId: w.bookId, parentChapterId: w.rootId, title: long, content: "{}", status: "draft" }),
    ).rejects.toThrow("en fazla 200 karakter");
    await expect(w.owner.t.mutation(api.chapters.update, { chapterId: w.rootId, title: long })).rejects.toThrow("en fazla 200 karakter");
    await expect(
      w.owner.t.mutation(api.chapters.update, { chapterId: w.rootId, content: "x".repeat(900_001) }),
    ).rejects.toThrow("çok uzun");
    await w.owner.t.mutation(api.chapters.update, { chapterId: w.rootId, title: "x".repeat(200), content: doc("tamam") });
  });
});

describe("hidden branches", () => {
  async function hiddenBranch() {
    const w = await openBook();
    const fan = await signInAsNewUser(w.t, w.authApi);
    const branchId = await fan.t.mutation(api.chapters.create, {
      bookId: w.bookId,
      parentChapterId: w.rootId,
      title: "Dal",
      content: doc("dal"),
      status: "published",
    });
    await w.owner.t.mutation(api.chapters.hideBranch, { chapterId: branchId });
    return { ...w, fan, branchId };
  }

  test("the author can't publish it again by any road, until the owner reopens it", async () => {
    const w = await hiddenBranch();
    const hidden = await w.fan.t.query(api.chapters.get, { chapterId: w.branchId });
    expect(hidden).toMatchObject({ status: "draft", hiddenByOwner: true });

    await expect(w.fan.t.mutation(api.chapters.update, { chapterId: w.branchId, status: "published" })).rejects.toThrow("gizledi");
    await expect(w.fan.t.mutation(api.chapters.publishDraft, { chapterId: w.branchId, openBook: false })).rejects.toThrow("gizledi");
    await expect(
      w.fan.t.mutation(api.chapters.schedulePublish, { chapterId: w.branchId, at: Date.now() + 3_600_000, openBook: false }),
    ).rejects.toThrow("gizledi");
    // Cutting it in two doesn't launder it either.
    await w.fan.t.mutation(api.chapters.update, { chapterId: w.branchId, content: doc("bir iki üç dört") });
    const tail = await w.fan.t.mutation(api.chapters.splitAt, {
      chapterId: w.branchId,
      head: doc("bir iki"),
      tail: doc("üç dört"),
      tailTitle: "Kuyruk",
    });
    await expect(w.fan.t.mutation(api.chapters.publishDraft, { chapterId: tail, openBook: false })).rejects.toThrow("gizledi");
    // A time that was already set does nothing either.
    await w.t.run((ctx) => ctx.db.patch(w.branchId, { publishAt: 5 }));
    await w.t.mutation(internal.chapters.publishOnTime, { chapterId: w.branchId, at: 5 });
    expect((await w.fan.t.query(api.chapters.get, { chapterId: w.branchId }))?.status).toBe("draft");
    // Readers see nothing of it.
    expect(await w.t.query(api.chapters.get, { chapterId: w.branchId })).toBeNull();

    // Still editable by its author, and visible to the owner on the moderation page.
    const listed = await w.owner.t.query(api.chapters.hiddenBranches, {});
    expect(listed.map((c) => [c._id, c.bookTitle])).toContainEqual([w.branchId, "Kuzey"]);
    expect(listed[0]).not.toHaveProperty("content");

    // Only the owner reopens it, and then the author may publish again.
    await expect(w.fan.t.mutation(api.chapters.unhideBranch, { chapterId: w.branchId })).rejects.toThrow();
    await w.owner.t.mutation(api.chapters.unhideBranch, { chapterId: w.branchId });
    // The tail cut from it was hidden too, and waits for its own reopening.
    expect((await w.owner.t.query(api.chapters.hiddenBranches, {})).map((c) => c._id)).toEqual([tail]);
    await w.owner.t.mutation(api.chapters.unhideBranch, { chapterId: tail });
    expect(await w.owner.t.query(api.chapters.hiddenBranches, {})).toEqual([]);
    await w.fan.t.mutation(api.chapters.publishDraft, { chapterId: w.branchId, openBook: false });
    expect((await w.t.query(api.chapters.get, { chapterId: w.branchId }))?.status).toBe("published");
  });

  test("the author is told, and only the owner can hide", async () => {
    const w = await hiddenBranch();
    const told = await w.fan.t.query(api.notifications.list, {});
    expect(told.map((n) => [n.kind, n.chapterId])).toEqual([["branchHidden", w.branchId]]);
    const other = await signInAsNewUser(w.t, w.authApi);
    await expect(other.t.mutation(api.chapters.hideBranch, { chapterId: w.rootId })).rejects.toThrow();
  });
});

describe("export", () => {
  test("the owner's export carries other people's text without their private notes", async () => {
    const w = await openBook();
    await w.owner.t.mutation(api.chapters.update, { chapterId: w.rootId, content: withNote });
    const fan = await signInAsNewUser(w.t, w.authApi);
    await fan.t.mutation(api.chapters.create, { bookId: w.bookId, parentChapterId: w.rootId, title: "Dal", content: withNote, status: "published" });

    const data = await w.owner.t.query(api.exports.bookForExport, { bookId: w.bookId });
    const mine = data?.chapters.find((c) => c.byOwner);
    const theirs = data?.chapters.find((c) => !c.byOwner);
    expect(mine?.content).toContain("sır-not");
    expect(theirs?.content).toContain("limana");
    expect(theirs?.content).not.toContain("sır-not");
    expect(theirs?.content).not.toContain("authorNote");
    expect(await fan.t.query(api.exports.bookForExport, { bookId: w.bookId })).toBeNull();
  });

  test("a book too big to export in one go says so instead of losing its end", async () => {
    const w = await openBook();
    await seed(w, w.bookId, w.rootId, w.owner.userId, 1001);
    await expect(w.owner.t.query(api.exports.bookForExport, { bookId: w.bookId })).rejects.toThrow("dışa aktarılamayacak kadar büyük");
  });

  test("the backup lists every book of the writer, page by page", async () => {
    const { t, authApi } = setupTest(modules);
    const owner = await signInAsNewUser(t, authApi);
    await t.run(async (ctx) => {
      for (let i = 0; i < 230; i++) {
        await ctx.db.insert("books", { title: `Kitap ${i}`, ownerId: owner.userId, visibility: "private", likeCount: 0, shareCount: 0, createdAt: Date.now() });
      }
    });
    const seen = new Set<string>();
    let cursor: string | null = null;
    for (let rounds = 0; rounds < 10; rounds++) {
      const page: { page: { _id: string }[]; isDone: boolean; continueCursor: string } = await owner.t.query(api.exports.myBooksPage, {
        paginationOpts: { numItems: 100, cursor },
      });
      page.page.forEach((b) => seen.add(b._id));
      if (page.isDone) break;
      cursor = page.continueCursor;
    }
    expect(seen.size).toBe(230);
  });
});

describe("summaries", () => {
  test("lists, trees and drafts carry no text; get does", async () => {
    const w = await openBook();
    const secret = "benzersiz-metin-işareti";
    const draft = await w.owner.t.mutation(api.chapters.create, {
      bookId: w.bookId,
      parentChapterId: w.rootId,
      title: "Taslak",
      content: doc(secret),
      status: "draft",
    });
    const calls = [
      await w.owner.t.query(api.chapters.getTree, { bookId: w.bookId }),
      await w.owner.t.query(api.chapters.listChildren, { bookId: w.bookId, parentChapterId: w.rootId }),
      await w.owner.t.query(api.chapters.listMine, {}),
      await w.owner.t.query(api.chapters.myDrafts, {}),
    ];
    for (const rows of calls) {
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) expect(row).not.toHaveProperty("content");
    }
    // The tree keeps the words, for chapters saved before they were counted.
    expect((await w.owner.t.query(api.chapters.getTree, { bookId: w.bookId })).every((c) => typeof c.words === "number")).toBe(true);
    expect((await w.owner.t.query(api.chapters.get, { chapterId: draft }))?.content).toContain(secret);
  });

  test("a book of enormous chapters is still read, as far as the budget goes", async () => {
    const w = await openBook();
    const fat = "x".repeat(900_000);
    for (let round = 0; round < 5; round++) await seed(w, w.bookId, w.rootId, w.owner.userId, 4, fat);
    const tree = await w.t.query(api.chapters.getTree, { bookId: w.bookId });
    expect(tree.length).toBeGreaterThan(0);
    expect(tree.length).toBeLessThan(21);
  });
});

describe("bulk import", () => {
  const chapters = (n: number) => Array.from({ length: n }, (_, i) => ({ title: `Bölüm ${i + 1}`, content: doc(`bir iki üç ${i}`) }));

  test("a long manuscript comes in at once, as one private book with its chain of chapters", async () => {
    const { t, authApi } = setupTest(modules);
    const owner = await signInAsNewUser(t, authApi);
    const bookId = await owner.t.mutation(api.importBook.create, { title: "Roman", kind: "book", language: "tr", chapters: chapters(60) });

    const book = await owner.t.query(api.books.get, { bookId });
    expect(book).toMatchObject({ visibility: "private", chapterCount: 60, wordCount: 60 * 3 + 60 });
    expect(book?.rootChapterId).toBeDefined();
    const tree = await owner.t.query(api.chapters.getTree, { bookId });
    expect(tree).toHaveLength(60);
    // One chain: every chapter continues the one before.
    const parents = new Set(tree.map((c) => c.parentChapterId));
    expect(parents.size).toBe(60);
    expect(tree.filter((c) => c.parentChapterId === undefined)).toHaveLength(1);
    // Brought in, not written today.
    const goals = await owner.t.query(api.goals.summary, { today: "2026-12-09" });
    expect(goals?.today.words ?? 0).toBe(0);
  });

  test("a bad chapter leaves nothing behind, and imports count as one new book each", async () => {
    const { t, authApi } = setupTest(modules);
    const owner = await signInAsNewUser(t, authApi);
    const bad = [...chapters(5), { title: "x".repeat(201), content: doc("uzun başlık") }];
    await expect(owner.t.mutation(api.importBook.create, { title: "Yarım", chapters: bad })).rejects.toThrow("en fazla 200 karakter");
    await expect(owner.t.mutation(api.importBook.create, { title: "Çok", chapters: chapters(201) })).rejects.toThrow("en fazla 200 bölüm");
    await expect(owner.t.mutation(api.importBook.create, { title: "Boş", chapters: [] })).rejects.toThrow("İçe aktarılacak bölüm yok.");
    expect(await owner.t.query(api.books.listMine, {})).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("chapters").collect())).toEqual([]);

    // The book limiter, not the chapter one, stands guard.
    for (let i = 0; i < 5; i++) await owner.t.mutation(api.importBook.create, { title: `Roman ${i}`, chapters: chapters(40) });
    await expect(owner.t.mutation(api.importBook.create, { title: "Fazla", chapters: chapters(2) })).rejects.toThrow("Çok fazla yeni kitap");
    expect(await owner.t.query(api.books.listMine, {})).toHaveLength(5);
  });
});

describe("notification flooding", () => {
  test("branches by one writer in one book ring once while unread, pointing at the latest", async () => {
    const w = await openBook();
    const fan = await signInAsNewUser(w.t, w.authApi);
    await fan.t.mutation(api.chapters.create, { bookId: w.bookId, parentChapterId: w.rootId, title: "Bir", content: "{}", status: "published" });
    const second = await fan.t.mutation(api.chapters.create, { bookId: w.bookId, parentChapterId: w.rootId, title: "İki", content: "{}", status: "published" });
    const list = await w.owner.t.query(api.notifications.list, {});
    expect(list.map((n) => [n.kind, n.chapterId])).toEqual([["branch", second]]);
  });

  test("a writer's unread notifications stop at 200", async () => {
    const w = await openBook();
    await w.t.run(async (ctx) => {
      const actor = await ctx.db.insert("users", { xp: 0, level: 1 });
      for (let i = 0; i < 200; i++) {
        await ctx.db.insert("notifications", { userId: w.owner.userId, kind: "support", actorId: actor, read: false, createdAt: i });
      }
    });
    const fan = await signInAsNewUser(w.t, w.authApi);
    await fan.t.mutation(api.follows.toggle, { userId: w.owner.userId });
    const rows = await w.t.run((ctx) => ctx.db.query("notifications").withIndex("by_user", (q) => q.eq("userId", w.owner.userId)).collect());
    expect(rows).toHaveLength(200);
  });
});

describe("reading points", () => {
  test("only what someone else wrote earns points", async () => {
    const w = await openBook();
    const reader = await signInAsNewUser(w.t, w.authApi);
    await w.owner.t.mutation(api.reading.markChapterRead, { chapterId: w.rootId });
    await reader.t.mutation(api.reading.markChapterRead, { chapterId: w.rootId });
    const xp = async (userId: Id<"users">) => (await w.t.run((ctx) => ctx.db.get(userId)))?.xp;
    expect(await xp(w.owner.userId)).toBe(0);
    expect(await xp(reader.userId)).toBe(10);
  });
});
