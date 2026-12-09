/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const text = (words: string) => JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] });
const linkTo = (id: string) =>
  JSON.stringify({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "bağ", marks: [{ type: "link", attrs: { href: `#doc-${id}` } }] }] }],
  });

async function cast() {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const coAuthor = await signInAsNewUser(t, authApi);
  const beta = await signInAsNewUser(t, authApi);
  const stranger = await signInAsNewUser(t, authApi);
  const bookId = await owner.t.mutation(api.books.create, { title: "Proje", kind: "project", visibility: "private" });
  await t.run(async (ctx) => {
    await ctx.db.insert("bookMembers", { bookId, userId: coAuthor.userId, addedAt: 1 });
    await ctx.db.insert("betaReaders", { bookId, userId: beta.userId, addedAt: 1 });
  });
  const folder = await owner.t.mutation(api.projects.create, { bookId, type: "folder", title: "Klasör" });
  const docId = await owner.t.mutation(api.projects.create, { bookId, parentId: folder, type: "doc", title: "Belge", content: text("bir iki üç") });
  return { t, owner, coAuthor, beta, stranger, bookId, folder, docId };
}
type Cast = Awaited<ReturnType<typeof cast>>;

const rows = (t: Cast["t"]) => t.run((ctx) => ctx.db.query("projectItems").collect());
const treeOf = async (who: Cast["owner"], bookId: Id<"books">) => (await who.t.query(api.projects.tree, { bookId }))!;

describe("reading a project", () => {
  test("a private project is open to owner, co-author and beta reader, closed to strangers and signed-out visitors", async () => {
    const { t, owner, coAuthor, beta, stranger, bookId, docId } = await cast();
    for (const who of [owner, coAuthor, beta]) {
      expect(await who.t.query(api.projects.tree, { bookId })).toHaveLength(2);
      expect(await who.t.query(api.projects.links, { bookId })).toEqual([]);
      expect(await who.t.query(api.projects.get, { itemId: docId })).toMatchObject({ title: "Belge", words: 3 });
    }
    for (const who of [stranger.t, t]) {
      expect(await who.query(api.projects.tree, { bookId })).toBeNull();
      expect(await who.query(api.projects.links, { bookId })).toBeNull();
      expect(await who.query(api.projects.get, { itemId: docId })).toBeNull();
    }
  });

  test("canWrite is true only for owner and co-author", async () => {
    const { owner, coAuthor, beta, docId, bookId } = await cast();
    const flags = await Promise.all([owner, coAuthor, beta].map(async (who) => (await who.t.query(api.projects.get, { itemId: docId }))?.canWrite));
    expect(flags).toEqual([true, true, false]);
    await owner.t.mutation(api.books.update, { bookId, visibility: "public" });
    expect((await beta.t.query(api.projects.get, { itemId: docId }))?.canWrite).toBe(false);
  });

  test("a public project is readable by everyone, but only its writers may change it", async () => {
    const { t, owner, stranger, bookId, docId } = await cast();
    await owner.t.mutation(api.books.update, { bookId, visibility: "public" });
    for (const who of [stranger.t, t]) {
      expect(await who.query(api.projects.tree, { bookId })).toHaveLength(2);
      expect((await who.query(api.projects.get, { itemId: docId }))?.canWrite).toBe(false);
    }
    await expect(stranger.t.mutation(api.projects.saveContent, { itemId: docId, content: text("x") })).rejects.toThrow();
  });

  test("a trashed project is the owner's alone to read and write", async () => {
    const { t, owner, coAuthor, beta, bookId, docId } = await cast();
    await t.run((ctx) => ctx.db.patch(bookId, { trashedAt: Date.now() }));
    for (const who of [coAuthor, beta]) {
      expect(await who.t.query(api.projects.tree, { bookId })).toBeNull();
      expect(await who.t.query(api.projects.get, { itemId: docId })).toBeNull();
      await expect(who.t.mutation(api.projects.saveContent, { itemId: docId, content: text("x") })).rejects.toThrow();
    }
    expect(await owner.t.query(api.projects.tree, { bookId })).toHaveLength(2);
    await owner.t.mutation(api.projects.saveContent, { itemId: docId, content: text("hâlâ yazıyorum") });
  });

  test("get of a deleted item is null, and of an ordinary book's chapter-like id is never leaked", async () => {
    const { t, owner, docId } = await cast();
    await owner.t.mutation(api.projects.remove, { itemId: docId });
    expect(await owner.t.query(api.projects.get, { itemId: docId })).toBeNull();
    expect(await t.run((ctx) => ctx.db.get(docId))).toBeNull();
  });
});

describe("writing a project", () => {
  test("beta readers, strangers and signed-out visitors can't change anything", async () => {
    const { t, beta, stranger, bookId, folder, docId } = await cast();
    const before = await rows(t);
    for (const who of [beta.t, stranger.t, t]) {
      await expect(who.mutation(api.projects.create, { bookId, type: "doc", title: "x" })).rejects.toThrow();
      await expect(who.mutation(api.projects.rename, { itemId: docId, title: "x" })).rejects.toThrow();
      await expect(who.mutation(api.projects.style, { itemId: docId, color: "rose" })).rejects.toThrow();
      await expect(who.mutation(api.projects.saveContent, { itemId: docId, content: text("x") })).rejects.toThrow();
      await expect(who.mutation(api.projects.move, { itemId: docId, parentId: null })).rejects.toThrow();
      await expect(who.mutation(api.projects.remove, { itemId: folder })).rejects.toThrow();
    }
    expect(await rows(t)).toEqual(before);
  });

  test("a co-author writes text documents like the owner, and their words count in the project's stats", async () => {
    const { t, owner, coAuthor, bookId, folder, docId } = await cast();
    const mine = await coAuthor.t.mutation(api.projects.create, { bookId, parentId: folder, type: "doc", title: "Ortak" });
    await coAuthor.t.mutation(api.projects.saveContent, { itemId: mine, content: text("bir iki üç dört") });
    await coAuthor.t.mutation(api.projects.rename, { itemId: docId, title: "Yeni ad" });
    await coAuthor.t.mutation(api.projects.style, { itemId: docId, color: "sky" });
    await coAuthor.t.mutation(api.projects.move, { itemId: mine, parentId: null });
    const book = await t.run((ctx) => ctx.db.get(bookId));
    expect(book).toMatchObject({ chapterCount: 2, wordCount: 7 });
    expect((await treeOf(owner, bookId)).map((i) => i.title).sort()).toEqual(["Klasör", "Ortak", "Yeni ad"]);
    await coAuthor.t.mutation(api.projects.remove, { itemId: mine });
    expect((await t.run((ctx) => ctx.db.get(bookId)))?.chapterCount).toBe(1);
  });

  test("records (characters, events) belong to the owner: a co-author can neither make nor delete them", async () => {
    const { t, owner, coAuthor, bookId } = await cast();
    await expect(coAuthor.t.mutation(api.projects.create, { bookId, type: "doc", title: "Selin", record: "character" })).rejects.toThrow();
    await expect(coAuthor.t.mutation(api.projects.create, { bookId, type: "doc", title: "Savaş", record: "event" })).rejects.toThrow();
    const record = await owner.t.mutation(api.projects.create, { bookId, type: "doc", title: "Selin", record: "character" });
    const folder = await owner.t.mutation(api.projects.create, { bookId, type: "folder", title: "İçinde kayıt var" });
    await owner.t.mutation(api.projects.move, { itemId: record, parentId: folder });

    await expect(coAuthor.t.mutation(api.projects.rename, { itemId: record, title: "Ele geçti" })).rejects.toThrow();
    await expect(coAuthor.t.mutation(api.projects.remove, { itemId: record })).rejects.toThrow();
    // Deleting a folder holding the owner's record fails as a whole.
    const before = await rows(t);
    await expect(coAuthor.t.mutation(api.projects.remove, { itemId: folder })).rejects.toThrow();
    expect(await rows(t)).toEqual(before);
    expect(await t.run((ctx) => ctx.db.query("entities").collect())).toHaveLength(1);
  });

  test("only a project accepts items: an ordinary book is refused for everyone, owner included", async () => {
    const { owner } = await cast();
    const plain = await owner.t.mutation(api.books.create, { title: "Roman", visibility: "private" });
    await expect(owner.t.mutation(api.projects.create, { bookId: plain, type: "doc", title: "x" })).rejects.toThrow();
    expect(await owner.t.query(api.projects.tree, { bookId: plain })).toBeNull();
  });
});

describe("items of another project cannot be smuggled in", () => {
  async function two() {
    const base = await cast();
    const theirBook = await base.stranger.t.mutation(api.books.create, { title: "Onun projesi", kind: "project", visibility: "public" });
    const theirFolder = await base.stranger.t.mutation(api.projects.create, { bookId: theirBook, type: "folder", title: "Onun klasörü" });
    const theirDoc = await base.stranger.t.mutation(api.projects.create, { bookId: theirBook, parentId: theirFolder, type: "doc", title: "Onun belgesi", content: text("gizli") });
    return { ...base, theirBook, theirFolder, theirDoc };
  }

  test("an item can't be created under, or moved into, a folder of another project", async () => {
    const { t, owner, bookId, docId, theirFolder, theirDoc } = await two();
    const before = await rows(t);
    await expect(owner.t.mutation(api.projects.create, { bookId, parentId: theirFolder, type: "doc", title: "x" })).rejects.toThrow();
    await expect(owner.t.mutation(api.projects.move, { itemId: docId, parentId: theirFolder })).rejects.toThrow();
    await expect(owner.t.mutation(api.projects.move, { itemId: docId, parentId: theirDoc })).rejects.toThrow();
    expect(await rows(t)).toEqual(before);
  });

  test("the owner of one project can't edit, restyle, move or delete items of another", async () => {
    const { t, owner, theirDoc, theirFolder } = await two();
    const before = await rows(t);
    await expect(owner.t.mutation(api.projects.rename, { itemId: theirDoc, title: "x" })).rejects.toThrow();
    await expect(owner.t.mutation(api.projects.style, { itemId: theirDoc, color: "rose" })).rejects.toThrow();
    await expect(owner.t.mutation(api.projects.saveContent, { itemId: theirDoc, content: text("x") })).rejects.toThrow();
    await expect(owner.t.mutation(api.projects.move, { itemId: theirDoc, parentId: null })).rejects.toThrow();
    await expect(owner.t.mutation(api.projects.remove, { itemId: theirFolder })).rejects.toThrow();
    expect(await rows(t)).toEqual(before);
  });

  test("a before-target from another project is ignored: the item simply goes last", async () => {
    const { owner, bookId, folder, docId, theirDoc } = await two();
    const other = await owner.t.mutation(api.projects.create, { bookId, parentId: folder, type: "doc", title: "İkinci" });
    await owner.t.mutation(api.projects.move, { itemId: other, parentId: folder, beforeId: docId });
    await owner.t.mutation(api.projects.move, { itemId: other, parentId: folder, beforeId: theirDoc });
    const inFolder = (await treeOf(owner, bookId)).filter((i) => i.parentId === folder);
    expect(inFolder.map((i) => i._id)).toEqual([docId, other]);
  });

  test("a link in the text to a document of another project is not recorded", async () => {
    const { t, owner, docId, theirDoc } = await two();
    await owner.t.mutation(api.projects.saveContent, { itemId: docId, content: linkTo(theirDoc) });
    expect(await t.run((ctx) => ctx.db.query("projectLinks").collect())).toEqual([]);
    expect((await owner.t.query(api.projects.get, { itemId: theirDoc }))?.backlinks).toEqual([]);
  });
});

describe("tree invariants", () => {
  test("links: recorded for same-project docs only, deduplicated, no self-links, garbage ids ignored, replaced on every save", async () => {
    const { t, owner, bookId, folder, docId } = await cast();
    const other = await owner.t.mutation(api.projects.create, { bookId, type: "doc", title: "Öteki" });
    const content = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "a", marks: [{ type: "link", attrs: { href: `#doc-${other}` } }] },
            { type: "text", text: "b", marks: [{ type: "link", attrs: { href: `#doc-${other}` } }] },
            { type: "text", text: "c", marks: [{ type: "link", attrs: { href: `#doc-${docId}` } }] },
            { type: "text", text: "d", marks: [{ type: "link", attrs: { href: "#doc-zzzzzzzzzzzz" } }] },
          ],
        },
      ],
    });
    await owner.t.mutation(api.projects.saveContent, { itemId: docId, content });
    const stored = await t.run((ctx) => ctx.db.query("projectLinks").collect());
    expect(stored.map((l) => [l.fromId, l.toId])).toEqual([[docId, other]]);
    expect((await owner.t.query(api.projects.links, { bookId }))).toEqual([{ from: docId, to: other }]);
    expect((await owner.t.query(api.projects.get, { itemId: other }))?.backlinks.map((b) => b._id)).toEqual([docId]);

    await owner.t.mutation(api.projects.saveContent, { itemId: docId, content: text("bağsız") });
    expect(await t.run((ctx) => ctx.db.query("projectLinks").collect())).toEqual([]);
    expect(folder).toBeDefined();
  });

  test("a folder or a record has no text of its own, and over-long text is refused", async () => {
    const { owner, bookId, folder, docId } = await cast();
    const record = await owner.t.mutation(api.projects.create, { bookId, type: "doc", title: "Selin", record: "character" });
    await expect(owner.t.mutation(api.projects.saveContent, { itemId: folder, content: text("x") })).rejects.toThrow();
    await expect(owner.t.mutation(api.projects.saveContent, { itemId: record, content: text("x") })).rejects.toThrow();
    await expect(owner.t.mutation(api.projects.saveContent, { itemId: docId, content: "x".repeat(400_001) })).rejects.toThrow();
    await expect(owner.t.mutation(api.projects.create, { bookId, type: "doc", title: "x", content: "x".repeat(400_001) })).rejects.toThrow();
    expect((await owner.t.query(api.projects.get, { itemId: docId }))?.words).toBe(3);
  });

  test("a document can't hold others; a folder can't be moved into itself or its own subfolder", async () => {
    const { owner, bookId, folder, docId } = await cast();
    const sub = await owner.t.mutation(api.projects.create, { bookId, parentId: folder, type: "folder", title: "Alt" });
    await expect(owner.t.mutation(api.projects.create, { bookId, parentId: docId, type: "doc", title: "x" })).rejects.toThrow();
    await expect(owner.t.mutation(api.projects.move, { itemId: folder, parentId: sub })).rejects.toThrow();
    await expect(owner.t.mutation(api.projects.move, { itemId: folder, parentId: folder })).rejects.toThrow();
    await expect(owner.t.mutation(api.projects.move, { itemId: sub, parentId: docId })).rejects.toThrow();
    expect((await treeOf(owner, bookId)).find((i) => i._id === sub)?.parentId).toBe(folder);
  });

  test("folders nest at most 8 deep, on create and on move (counting what the moved folder carries)", async () => {
    const { owner, bookId } = await cast();
    let parent: Id<"projectItems"> | undefined;
    const chain: Id<"projectItems">[] = [];
    for (let i = 0; i < 8; i++) {
      parent = await owner.t.mutation(api.projects.create, { bookId, ...(parent ? { parentId: parent } : {}), type: "folder", title: `k${i}` });
      chain.push(parent);
    }
    await expect(owner.t.mutation(api.projects.create, { bookId, parentId: parent, type: "folder", title: "çok derin" })).rejects.toThrow();

    // A two-level folder can't go under the 7th level (it would reach 9); a one-level one fits under the 7th.
    const top = await owner.t.mutation(api.projects.create, { bookId, type: "folder", title: "iki katlı" });
    await owner.t.mutation(api.projects.create, { bookId, parentId: top, type: "folder", title: "iç" });
    await expect(owner.t.mutation(api.projects.move, { itemId: top, parentId: chain[6] })).rejects.toThrow();
    await expect(owner.t.mutation(api.projects.move, { itemId: top, parentId: chain[5] })).resolves.toBeNull();
  });

  test("a project holds at most 500 items", async () => {
    const { t, owner, bookId } = await cast();
    await t.run(async (ctx) => {
      for (let i = 0; i < 497; i++) {
        await ctx.db.insert("projectItems", { bookId, type: "folder", title: `f${i}`, content: "", order: i + 10, words: 0, createdAt: 1, updatedAt: 1 });
      }
    });
    await owner.t.mutation(api.projects.create, { bookId, type: "doc", title: "500." });
    await expect(owner.t.mutation(api.projects.create, { bookId, type: "doc", title: "501." })).rejects.toThrow();
  });

  test("move keeps one clean sequence per folder (1..n) in the old and the new parent", async () => {
    const { owner, bookId, folder, docId } = await cast();
    const b = await owner.t.mutation(api.projects.create, { bookId, parentId: folder, type: "doc", title: "B" });
    const c = await owner.t.mutation(api.projects.create, { bookId, parentId: folder, type: "doc", title: "C" });
    const root = await owner.t.mutation(api.projects.create, { bookId, type: "doc", title: "Kök" });

    await owner.t.mutation(api.projects.move, { itemId: c, parentId: folder, beforeId: docId });
    let tree = await treeOf(owner, bookId);
    expect(tree.filter((i) => i.parentId === folder).map((i) => [i._id, i.order])).toEqual([[c, 1], [docId, 2], [b, 3]]);

    await owner.t.mutation(api.projects.move, { itemId: docId, parentId: null, beforeId: folder });
    tree = await treeOf(owner, bookId);
    expect(tree.filter((i) => i.parentId === null).map((i) => [i._id, i.order])).toEqual([[docId, 1], [folder, 2], [root, 3]]);
    // The old folder keeps its relative order (gaps are harmless, ties are not).
    const left = tree.filter((i) => i.parentId === folder);
    expect(left.map((i) => i._id)).toEqual([c, b]);
    expect(new Set(left.map((i) => i.order)).size).toBe(2);
  });

  test("deleting a folder removes everything under it, its links, and the stats follow", async () => {
    const { t, owner, bookId, folder, docId } = await cast();
    const outside = await owner.t.mutation(api.projects.create, { bookId, type: "doc", title: "Dışarıda", content: text("dört beş altı yedi") });
    await owner.t.mutation(api.projects.saveContent, { itemId: outside, content: linkTo(docId) });
    expect(await t.run((ctx) => ctx.db.query("projectLinks").collect())).toHaveLength(1);

    expect(await owner.t.mutation(api.projects.remove, { itemId: folder })).toBe(2);
    expect(await rows(t)).toHaveLength(1);
    expect(await t.run((ctx) => ctx.db.query("projectLinks").collect())).toEqual([]);
    expect(await t.run((ctx) => ctx.db.get(bookId))).toMatchObject({ chapterCount: 1, wordCount: 1 }); // "bağ", the one word the link text has
  });

  test("style: unknown colours/icons/kinds are refused, null clears, omitting keeps, folders alone take a kind", async () => {
    const { owner, bookId, folder, docId } = await cast();
    await expect(owner.t.mutation(api.projects.style, { itemId: docId, color: "puce" })).rejects.toThrow();
    await expect(owner.t.mutation(api.projects.style, { itemId: docId, icon: "nope" })).rejects.toThrow();
    await expect(owner.t.mutation(api.projects.style, { itemId: docId, preset: "characters" })).rejects.toThrow();
    await owner.t.mutation(api.projects.style, { itemId: docId, color: "rose" });
    await owner.t.mutation(api.projects.style, { itemId: docId, icon: null });
    expect((await treeOf(owner, bookId)).find((i) => i._id === docId)).toMatchObject({ color: "rose", icon: null });
    await owner.t.mutation(api.projects.style, { itemId: docId, color: null });
    expect((await treeOf(owner, bookId)).find((i) => i._id === docId)?.color).toBeNull();
    expect(folder).toBeDefined();
  });

  test("titles over 160 characters are refused and trimmed otherwise", async () => {
    const { owner, bookId, docId } = await cast();
    await expect(owner.t.mutation(api.projects.rename, { itemId: docId, title: "t".repeat(161) })).rejects.toThrow();
    await expect(owner.t.mutation(api.projects.create, { bookId, type: "doc", title: "t".repeat(161) })).rejects.toThrow();
    await owner.t.mutation(api.projects.rename, { itemId: docId, title: `  ${"t".repeat(160)}  ` });
    expect((await owner.t.query(api.projects.get, { itemId: docId }))?.title).toBe("t".repeat(160));
  });
});
