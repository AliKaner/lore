/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api, components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

const doc = (text: string) => JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const noted = JSON.stringify({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "açık metin", marks: [{ type: "authorNote", attrs: { note: "gizli-not" } }] }] }],
});

async function world() {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const coauthor = await signInAsNewUser(t, authApi);
  const beta = await signInAsNewUser(t, authApi);
  const stranger = await signInAsNewUser(t, authApi);
  await t.run((ctx) => ctx.runMutation(components.authUsername.public.setUsername, { userId: owner.userId, username: "yazar" }));
  const bookId = await t.run((ctx) =>
    ctx.db.insert("books", { title: "Kuzey", ownerId: owner.userId, visibility: "private", likeCount: 0, shareCount: 0, createdAt: 1 }),
  );
  await t.run(async (ctx) => {
    await ctx.db.insert("bookMembers", { bookId, userId: coauthor.userId, addedAt: 1 });
    await ctx.db.insert("betaReaders", { bookId, userId: beta.userId, addedAt: 1 });
  });

  type Spec = {
    title: string;
    by?: Id<"users">;
    parent?: Id<"chapters">;
    order?: number;
    canonical?: boolean;
    status?: "draft" | "published";
    content?: string;
  };
  const add = (spec: Spec) =>
    t.run((ctx) =>
      ctx.db.insert("chapters", {
        bookId,
        parentChapterId: spec.parent,
        authorId: spec.by ?? owner.userId,
        title: spec.title,
        content: spec.content ?? doc(spec.title),
        order: spec.order ?? 0,
        isCanonical: spec.canonical ?? true,
        status: spec.status ?? "published",
        updatedAt: 1,
        likeCount: 0,
        shareCount: 0,
        createdAt: 1,
      }),
    );
  return { t, authApi, owner, coauthor, beta, stranger, bookId, add };
}

describe("who may export", () => {
  test("only the owner gets the book; co-author, beta reader, stranger and visitor get nothing", async () => {
    const w = await world();
    await w.add({ title: "Bir" });
    const mine = await w.owner.t.query(api.exports.bookForExport, { bookId: w.bookId });
    expect(mine?.chapters.map((c) => c.title)).toEqual(["Bir"]);
    for (const viewer of [w.coauthor.t, w.beta.t, w.stranger.t, w.t]) {
      expect(await viewer.query(api.exports.bookForExport, { bookId: w.bookId })).toBeNull();
    }
  });

  test("a public book is no more exportable by others than a private one", async () => {
    const w = await world();
    await w.add({ title: "Bir" });
    await w.t.run((ctx) => ctx.db.patch(w.bookId, { visibility: "public" }));
    expect(await w.stranger.t.query(api.exports.bookForExport, { bookId: w.bookId })).toBeNull();
    expect(await w.t.query(api.exports.bookForExport, { bookId: w.bookId })).toBeNull();
    expect(await w.coauthor.t.query(api.exports.bookForExport, { bookId: w.bookId })).toBeNull();
  });

  test("a book that is gone gives nothing, not an error", async () => {
    const w = await world();
    await w.t.run((ctx) => ctx.db.delete(w.bookId));
    expect(await w.owner.t.query(api.exports.bookForExport, { bookId: w.bookId })).toBeNull();
  });

  test("a book in the trash can still be taken out by its owner, for backup", async () => {
    const w = await world();
    await w.add({ title: "Bir" });
    await w.t.run((ctx) => ctx.db.patch(w.bookId, { trashedAt: 5, trashedVisibility: "private" }));
    expect((await w.owner.t.query(api.exports.bookForExport, { bookId: w.bookId }))?.chapters).toHaveLength(1);
    expect(await w.coauthor.t.query(api.exports.bookForExport, { bookId: w.bookId })).toBeNull();
  });
});

describe("what is in the export", () => {
  test("the owner's drafts and everyone's published chapters; others' drafts stay out", async () => {
    const w = await world();
    const root = await w.add({ title: "Kök" });
    await w.add({ title: "Benim taslağım", parent: root, status: "draft" });
    await w.add({ title: "Ortak yazılan", parent: root, by: w.coauthor.userId, canonical: false, order: 1 });
    await w.add({ title: "Ortak taslak", parent: root, by: w.coauthor.userId, canonical: false, order: 2, status: "draft" });
    await w.add({ title: "Yabancı taslak", parent: root, by: w.stranger.userId, canonical: false, order: 3, status: "draft" });
    const out = await w.owner.t.query(api.exports.bookForExport, { bookId: w.bookId });
    const byTitle = new Map(out!.chapters.map((c) => [c.title, c]));
    expect([...byTitle.keys()].sort()).toEqual(["Benim taslağım", "Kök", "Ortak yazılan"].sort());
    expect(byTitle.get("Benim taslağım")).toMatchObject({ status: "draft", byOwner: true });
    expect(byTitle.get("Ortak yazılan")).toMatchObject({ status: "published", byOwner: false });
    expect(JSON.stringify(out)).not.toContain("Ortak taslak");
  });

  test("others' private margin notes are removed; the owner's own stay", async () => {
    const w = await world();
    const root = await w.add({ title: "Kök", content: noted });
    await w.add({ title: "Dal", parent: root, by: w.coauthor.userId, canonical: false, order: 1, content: noted });
    const out = await w.owner.t.query(api.exports.bookForExport, { bookId: w.bookId });
    const mine = out!.chapters.find((c) => c.byOwner)!;
    const theirs = out!.chapters.find((c) => !c.byOwner)!;
    expect(mine.content).toContain("gizli-not");
    expect(theirs.content).toContain("açık metin");
    expect(theirs.content).not.toContain("gizli-not");
    expect(theirs.content).not.toContain("authorNote");
    // The stored text is untouched by exporting.
    const stored = await w.t.run((ctx) => ctx.db.query("chapters").collect());
    expect(stored.filter((c) => c.content.includes("gizli-not"))).toHaveLength(2);
  });

  test("reading order is depth first, the main line first at every fork, and a branch's whole subtree is off the main line", async () => {
    const w = await world();
    const root = await w.add({ title: "Kök" });
    // Added in an order unlike the reading order, and with orders that would sort them otherwise.
    const sideLow = await w.add({ title: "Yan düşük sıra", parent: root, by: w.coauthor.userId, canonical: false, order: 0 });
    await w.add({ title: "Yan altı", parent: sideLow, canonical: true });
    const main = await w.add({ title: "Ana", parent: root, order: 5 });
    await w.add({ title: "Ana ikinci", parent: main, order: 1 });
    await w.add({ title: "Ana birinci", parent: main, order: 0 });
    await w.add({ title: "Yan ikinci", parent: root, by: w.coauthor.userId, canonical: false, order: 1 });

    const out = await w.owner.t.query(api.exports.bookForExport, { bookId: w.bookId });
    expect(out!.chapters.map((c) => [c.title, c.depth, c.onMainLine])).toEqual([
      ["Kök", 0, true],
      ["Ana", 1, true],
      ["Ana birinci", 2, true],
      ["Ana ikinci", 2, true],
      ["Yan düşük sıra", 1, false],
      ["Yan altı", 2, false],
      ["Yan ikinci", 1, false],
    ]);
  });

  test("a book with no chapters exports an empty list", async () => {
    const w = await world();
    const out = await w.owner.t.query(api.exports.bookForExport, { bookId: w.bookId });
    expect(out?.chapters).toEqual([]);
  });

  test("only the chapters of this book are exported", async () => {
    const w = await world();
    await w.add({ title: "Bu kitabın" });
    const other = await w.t.run((ctx) =>
      ctx.db.insert("books", { title: "Öteki", ownerId: w.owner.userId, visibility: "private", likeCount: 0, shareCount: 0, createdAt: 1 }),
    );
    await w.t.run((ctx) =>
      ctx.db.insert("chapters", {
        bookId: other, authorId: w.owner.userId, title: "Ötekinin", content: doc("x"), order: 0, isCanonical: true,
        status: "published", updatedAt: 1, likeCount: 0, shareCount: 0, createdAt: 1,
      }),
    );
    expect((await w.owner.t.query(api.exports.bookForExport, { bookId: w.bookId }))?.chapters.map((c) => c.title)).toEqual(["Bu kitabın"]);
  });

  test("exactly the most a single export carries still goes through", async () => {
    const w = await world();
    const root = await w.add({ title: "Kök" });
    await w.t.run(async (ctx) => {
      for (let i = 1; i < 1000; i++) {
        await ctx.db.insert("chapters", {
          bookId: w.bookId, parentChapterId: root, authorId: w.owner.userId, title: `Ç${i}`, content: doc("x"), order: i,
          isCanonical: i === 1, status: "published", updatedAt: 1, likeCount: 0, shareCount: 0, createdAt: 1,
        });
      }
    });
    const out = await w.owner.t.query(api.exports.bookForExport, { bookId: w.bookId });
    expect(out?.chapters).toHaveLength(1000);
    expect(out?.chapters[0].title).toBe("Kök");
    expect(out?.chapters[1].title).toBe("Ç1");
    expect(out?.chapters.slice(2).every((c) => !c.onMainLine)).toBe(true);
  });
});

describe("the book's own details", () => {
  test("title, kind, language, visibility, author's username and cover link", async () => {
    const w = await world();
    const cover = await w.t.run((ctx) => ctx.storage.store(new Blob(["x"], { type: "image/png" })));
    await w.t.run((ctx) => ctx.db.patch(w.bookId, { description: "Anlatı", kind: "story", language: "en", coverStorageId: cover }));
    const out = await w.owner.t.query(api.exports.bookForExport, { bookId: w.bookId });
    expect(out?.book).toMatchObject({
      _id: w.bookId,
      title: "Kuzey",
      description: "Anlatı",
      kind: "story",
      language: "en",
      visibility: "private",
      author: "yazar",
      createdAt: 1,
    });
    expect(out?.book.coverUrl).toMatch(/^https?:\/\//u);
  });

  test("an older writing without kind or language, an author without a username, and no cover", async () => {
    const w = await world();
    const bare = await w.t.run((ctx) =>
      ctx.db.insert("books", { title: "Eski", ownerId: w.coauthor.userId, visibility: "public", likeCount: 0, shareCount: 0, createdAt: 2 }),
    );
    const out = await w.coauthor.t.query(api.exports.bookForExport, { bookId: bare });
    expect(out?.book).toMatchObject({ kind: "book", language: null, author: null, coverUrl: null });
  });

  test("the export carries nothing beyond what a backup needs (no owner id, counters or tokens)", async () => {
    const w = await world();
    await w.t.run((ctx) => ctx.db.patch(w.bookId, { betaToken: "secret-token" }));
    const out = await w.owner.t.query(api.exports.bookForExport, { bookId: w.bookId });
    expect(JSON.stringify(out)).not.toContain("secret-token");
    expect(out?.book).not.toHaveProperty("ownerId");
    expect(out?.book).not.toHaveProperty("betaToken");
  });
});

describe("the list for the backup", () => {
  test("a visitor gets an empty finished page", async () => {
    const w = await world();
    expect(await w.t.query(api.exports.myBooksPage, { paginationOpts: { numItems: 10, cursor: null } })).toEqual({ page: [], isDone: true, continueCursor: "" });
  });

  test("a writer sees only their own books, newest first, as id and title; the trash is left out", async () => {
    const w = await world();
    await w.t.run(async (ctx) => {
      const base = { ownerId: w.owner.userId, visibility: "private" as const, likeCount: 0, shareCount: 0, createdAt: 1 };
      await ctx.db.insert("books", { ...base, title: "İkinci" });
      await ctx.db.insert("books", { ...base, title: "Çöpte", trashedAt: 3, trashedVisibility: "private" });
      await ctx.db.insert("books", { ...base, title: "Üçüncü" });
      await ctx.db.insert("books", { ...base, ownerId: w.stranger.userId, title: "Başkasının" });
    });
    const page = await w.owner.t.query(api.exports.myBooksPage, { paginationOpts: { numItems: 50, cursor: null } });
    expect(page.page.map((b) => b.title)).toEqual(["Üçüncü", "İkinci", "Kuzey"]);
    expect(page.isDone).toBe(true);
    for (const row of page.page) expect(Object.keys(row).sort()).toEqual(["_id", "title"]);
    // A co-author does not get the owner's books listed.
    const theirs = await w.coauthor.t.query(api.exports.myBooksPage, { paginationOpts: { numItems: 50, cursor: null } });
    expect(theirs.page).toEqual([]);
  });

  test("paging visits every book once, even when pages hold trashed ones", async () => {
    const w = await world();
    await w.t.run(async (ctx) => {
      for (let i = 0; i < 12; i++) {
        await ctx.db.insert("books", {
          ownerId: w.stranger.userId, visibility: "private", likeCount: 0, shareCount: 0, createdAt: 1, title: `K${i}`,
          ...(i % 3 === 0 ? { trashedAt: 2, trashedVisibility: "private" as const } : {}),
        });
      }
    });
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let round = 0; round < 10; round++) {
      const page: { page: { title: string }[]; isDone: boolean; continueCursor: string } = await w.stranger.t.query(api.exports.myBooksPage, {
        paginationOpts: { numItems: 4, cursor },
      });
      seen.push(...page.page.map((b) => b.title));
      if (page.isDone) break;
      cursor = page.continueCursor;
    }
    expect(seen.sort()).toEqual(Array.from({ length: 12 }, (_, i) => `K${i}`).filter((_, i) => i % 3 !== 0).sort());
  });
});
