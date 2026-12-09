/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

const doc = (text: string) =>
  JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

// The 30-day trash timer overflows Node's timer range; keep the clock frozen.
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function world(visibility: "public" | "private" = "public") {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const guest = await signInAsNewUser(t, authApi);
  const beta = await signInAsNewUser(t, authApi);
  const stranger = await signInAsNewUser(t, authApi);
  const bookId = await owner.t.mutation(api.books.create, { title: "Kuzey", visibility, kind: "story" });
  await t.run(async (ctx) => {
    await ctx.db.insert("bookMembers", { bookId, userId: guest.userId, addedAt: Date.now() });
    await ctx.db.insert("betaReaders", { bookId, userId: beta.userId, addedAt: Date.now() } as never);
  });
  const make = (who: { t: typeof owner.t }, title: string, text: string, status: "draft" | "published", parentChapterId?: Id<"chapters">) =>
    who.t.mutation(api.chapters.create, { bookId, parentChapterId, title, content: doc(text), status });
  const row = (id: Id<"chapters">) => t.run((ctx) => ctx.db.get(id));
  const book = () => t.run((ctx) => ctx.db.get(bookId));
  return { t, authApi, owner, guest, beta, stranger, bookId, make, row, book };
}

describe("creating", () => {
  test("the first child is canonical, later siblings are not, and each gets the next order", async () => {
    const w = await world();
    const root = await w.make(w.owner, "Kök", "kök", "published");
    const a = await w.make(w.owner, "A", "a", "published", root);
    const b = await w.make(w.stranger, "B", "b", "published", root);
    const c = await w.make(w.stranger, "C", "c", "published", root);
    const rows = await Promise.all([a, b, c].map(w.row));
    expect(rows.map((r) => r?.isCanonical)).toEqual([true, false, false]);
    expect(rows.map((r) => r?.order)).toEqual([0, 1, 2]);
    expect((await w.row(root))?.isCanonical).toBe(true);
  });

  test("the book keeps its first root even if a second root is written later", async () => {
    const w = await world();
    const first = await w.make(w.owner, "Bir", "bir", "published");
    const second = await w.make(w.owner, "İki", "iki", "published");
    expect((await w.book())?.rootChapterId).toBe(first);
    expect((await w.row(second))?.isCanonical).toBe(false);
  });

  test("only the owner and co-authors write roots; branches in a story are open to everyone signed in", async () => {
    const w = await world();
    await expect(w.make(w.stranger, "Kök", "kök", "published")).rejects.toThrow();
    await expect(w.make(w.beta, "Kök", "kök", "published")).rejects.toThrow();
    await expect(w.t.mutation(api.chapters.create, { bookId: w.bookId, title: "x", content: doc("x"), status: "draft" })).rejects.toThrow();
    await expect(w.make(w.guest, "Kök", "kök", "published")).resolves.toBeTruthy();
  });

  test("the owner's words and chapters count on the desk; a stranger's branch does not", async () => {
    const w = await world();
    const root = await w.make(w.owner, "Kök", "bir iki üç", "published");
    await w.make(w.stranger, "Dal", "dört beş", "published", root);
    await w.make(w.owner, "Devam", "altı yedi", "published", root);
    const book = await w.book();
    expect(book?.wordCount).toBe(5);
    expect(book?.chapterCount).toBe(2);
    expect(book?.lastEditedChapterId).toBeDefined();
  });

  test("a chapter in a private writing cannot be branched by a stranger even if the parent id is known", async () => {
    const w = await world("private");
    const root = await w.make(w.owner, "Kök", "kök", "published");
    await expect(w.make(w.stranger, "Dal", "dal", "published", root)).rejects.toThrow();
    await expect(w.make(w.beta, "Dal", "dal", "published", root)).rejects.toThrow();
  });
});

describe("updating", () => {
  test("only the chapter's own author may edit; the owner cannot rewrite a stranger's branch, a co-author cannot rewrite the owner's", async () => {
    const w = await world();
    const root = await w.make(w.owner, "Kök", "kök", "published");
    const branch = await w.make(w.stranger, "Dal", "dal", "published", root);
    await expect(w.owner.t.mutation(api.chapters.update, { chapterId: branch, title: "Ele" })).rejects.toThrow();
    await expect(w.guest.t.mutation(api.chapters.update, { chapterId: root, title: "Ele" })).rejects.toThrow();
    await expect(w.t.mutation(api.chapters.update, { chapterId: root, title: "Ele" })).rejects.toThrow();
    expect((await w.row(root))?.title).toBe("Kök");
    expect((await w.row(branch))?.title).toBe("Dal");
  });

  test("words and desk numbers follow the text; unchanged text does not bump updatedAt, a new title does", async () => {
    const w = await world();
    const root = await w.make(w.owner, "Kök", "bir iki", "published");
    expect((await w.book())?.wordCount).toBe(2);
    const created = (await w.row(root))!.updatedAt!;

    vi.setSystemTime(Date.now() + 60_000);
    await w.owner.t.mutation(api.chapters.update, { chapterId: root, content: doc("bir iki") });
    expect((await w.row(root))?.updatedAt).toBe(created);

    await w.owner.t.mutation(api.chapters.update, { chapterId: root, content: doc("bir iki üç dört beş") });
    expect((await w.row(root))?.words).toBe(5);
    expect((await w.book())?.wordCount).toBe(5);
    const afterText = (await w.row(root))!.updatedAt!;
    expect(afterText).toBeGreaterThan(created);

    vi.setSystemTime(Date.now() + 60_000);
    await w.owner.t.mutation(api.chapters.update, { chapterId: root, title: "Yeni ad" });
    expect((await w.row(root))?.updatedAt).toBeGreaterThan(afterText);
    expect((await w.row(root))?.words).toBe(5);

    await w.owner.t.mutation(api.chapters.update, { chapterId: root, content: doc("tek") });
    expect((await w.book())?.wordCount).toBe(1);
  });

  test("a published chapter can be taken back to draft, vanishing for readers but not for its author", async () => {
    const w = await world();
    const root = await w.make(w.owner, "Kök", "kök", "published");
    expect(await w.stranger.t.query(api.chapters.get, { chapterId: root })).not.toBeNull();
    await w.owner.t.mutation(api.chapters.update, { chapterId: root, status: "draft" });
    expect(await w.stranger.t.query(api.chapters.get, { chapterId: root })).toBeNull();
    expect(await w.guest.t.query(api.chapters.get, { chapterId: root })).toBeNull();
    expect(await w.owner.t.query(api.chapters.get, { chapterId: root })).not.toBeNull();
  });

  test("a draft going out rings followers once; saving a live chapter, or taking it down and out again, rings nobody", async () => {
    const w = await world();
    await w.stranger.t.mutation(api.follows.toggle, { userId: w.owner.userId });
    const root = await w.make(w.owner, "Kök", "kök", "draft");
    const rings = async () => {
      await w.t.finishAllScheduledFunctions(vi.runAllTimers);
      return (await w.t.run((ctx) => ctx.db.query("notifications").collect())).filter((n) => n.userId === w.stranger.userId).length;
    };
    expect(await rings()).toBe(0);
    await w.owner.t.mutation(api.chapters.update, { chapterId: root, status: "published" });
    expect(await rings()).toBe(1);
    await w.owner.t.mutation(api.chapters.update, { chapterId: root, content: doc("başka") });
    expect(await rings()).toBe(1);
    await w.owner.t.mutation(api.chapters.update, { chapterId: root, status: "draft" });
    await w.owner.t.mutation(api.chapters.publishDraft, { chapterId: root, openBook: false });
    expect(await rings()).toBe(1);
  });

  test("an edit keeps a snapshot of the old text in the history", async () => {
    const w = await world();
    const root = await w.make(w.owner, "Kök", "ilk sürüm", "published");
    await w.owner.t.mutation(api.chapters.update, { chapterId: root, content: doc("ikinci sürüm") });
    const versions = await w.t.run((ctx) => ctx.db.query("chapterVersions").collect());
    expect(versions.some((v) => v.content.includes("ilk sürüm"))).toBe(true);
  });
});

describe("reading the tree", () => {
  test("drafts show to their author alone in children, tree and get; a stranger sees only published", async () => {
    const w = await world();
    const root = await w.make(w.owner, "Kök", "kök", "published");
    const draft = await w.make(w.owner, "Taslak", "taslak", "draft", root);
    const live = await w.make(w.owner, "Yayın", "yayın", "published", root);
    const ids = (rows: { _id: Id<"chapters"> }[]) => rows.map((r) => r._id);

    expect(ids(await w.owner.t.query(api.chapters.listChildren, { bookId: w.bookId, parentChapterId: root }))).toEqual([draft, live]);
    expect(ids(await w.stranger.t.query(api.chapters.listChildren, { bookId: w.bookId, parentChapterId: root }))).toEqual([live]);
    expect(ids(await w.t.query(api.chapters.listChildren, { bookId: w.bookId, parentChapterId: root }))).toEqual([live]);
    expect(ids(await w.guest.t.query(api.chapters.getTree, { bookId: w.bookId })).sort()).toEqual([root, live].sort());
    expect(ids(await w.owner.t.query(api.chapters.getTree, { bookId: w.bookId })).sort()).toEqual([root, draft, live].sort());
  });

  test("a private writing's tree is empty for strangers and visitors, whole for writers and beta readers", async () => {
    const w = await world("private");
    const root = await w.make(w.owner, "Kök", "kök", "published");
    for (const who of [w.owner, w.guest, w.beta]) {
      expect((await who.t.query(api.chapters.getTree, { bookId: w.bookId })).map((c) => c._id)).toEqual([root]);
      expect(await who.t.query(api.chapters.get, { chapterId: root })).not.toBeNull();
    }
    for (const who of [w.stranger, { t: w.t }]) {
      expect(await who.t.query(api.chapters.getTree, { bookId: w.bookId })).toEqual([]);
      expect(await who.t.query(api.chapters.listChildren, { bookId: w.bookId })).toEqual([]);
      expect(await who.t.query(api.chapters.get, { chapterId: root })).toBeNull();
    }
  });

  test("a trashed writing's tree is gone for everyone but the owner", async () => {
    const w = await world();
    const root = await w.make(w.owner, "Kök", "kök", "published");
    await w.owner.t.mutation(api.books.remove, { bookId: w.bookId });
    expect(await w.guest.t.query(api.chapters.getTree, { bookId: w.bookId })).toEqual([]);
    expect(await w.stranger.t.query(api.chapters.getTree, { bookId: w.bookId })).toEqual([]);
    expect((await w.owner.t.query(api.chapters.getTree, { bookId: w.bookId })).map((c) => c._id)).toEqual([root]);
  });

  test("a branch author keeps reading their own text after the writing turns private", async () => {
    const w = await world();
    const root = await w.make(w.owner, "Kök", "kök", "published");
    const branch = await w.make(w.stranger, "Dal", "dal", "published", root);
    await w.owner.t.mutation(api.books.update, { bookId: w.bookId, visibility: "private" });
    expect(await w.stranger.t.query(api.chapters.get, { chapterId: branch })).not.toBeNull();
    expect(await w.stranger.t.query(api.chapters.get, { chapterId: root })).toBeNull();
  });

  test("summaries carry words computed even for old rows that have none stored", async () => {
    const w = await world();
    const root = await w.make(w.owner, "Kök", "bir iki üç", "published");
    await w.t.run((ctx) => ctx.db.patch(root, { words: undefined }));
    const [summary] = await w.owner.t.query(api.chapters.listMine, {});
    expect(summary.words).toBe(3);
  });
});
