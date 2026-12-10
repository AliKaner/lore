/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import type { PaginationResult } from "convex/server";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

const doc = (text: string) =>
  JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

// Everything a search engine may be told about is read without signing in, as
// a crawler does (`t` below has no identity).
async function site() {
  const { t, authApi } = setupTest(modules);
  const writer = await signInAsNewUser(t, authApi);
  const reader = await signInAsNewUser(t, authApi);

  async function book(title: string, extra: { visibility?: "public" | "private"; adult?: boolean; smut?: boolean } = {}) {
    return await writer.t.mutation(api.books.create, { title, visibility: extra.visibility ?? "public", adult: extra.adult, smut: extra.smut });
  }
  async function chapter(bookId: Id<"books">, title: string, status: "published" | "draft" = "published", text = `${title} metni.`) {
    return await writer.t.mutation(api.chapters.create, { bookId, title, content: doc(text), status });
  }
  return { t, writer, reader, book, chapter };
}

// Every row of a paginated query, following the cursor like the sitemap does.
async function walk<T>(read: (cursor: string | null) => Promise<PaginationResult<T>>) {
  const rows: T[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < 50; i++) {
    const result: PaginationResult<T> = await read(cursor);
    rows.push(...result.page);
    if (result.isDone) break;
    cursor = result.continueCursor;
  }
  return rows;
}

describe("sitemap: writings", () => {
  test("lists only open, living, not-+18 writings, to anyone", async () => {
    const { t, writer, book } = await site();
    const open = await book("Açık");
    await book("Gizli", { visibility: "private" });
    await book("Yetişkin", { adult: true });
    await book("Müstehcen", { smut: true });
    const trashed = await book("Çöpte");
    await writer.t.mutation(api.books.remove, { bookId: trashed });
    const found = await walk((cursor) => t.query(api.seo.sitemapBooks, { paginationOpts: { numItems: 50, cursor } }));
    expect(found.map((b) => b.id)).toEqual([open]);
    expect(found[0].ownerId).toBe(writer.userId);
  });

  test("a writing whose writer deleted their account is not listed", async () => {
    const { t, writer, book } = await site();
    await book("Yetim");
    await t.run((ctx) => ctx.db.patch(writer.userId, { deletedAt: Date.now() }));
    expect(await walk((cursor) => t.query(api.seo.sitemapBooks, { paginationOpts: { numItems: 50, cursor } }))).toEqual([]);
  });

  test("the date is the last edit, else the day it was made", async () => {
    const { t, book, chapter } = await site();
    const untouched = await book("Boş");
    const edited = await book("Yazılmış");
    await chapter(edited, "Bir");
    const stored = await t.run(async (ctx) => ({ a: await ctx.db.get(untouched), b: await ctx.db.get(edited) }));
    const found = await walk((cursor) => t.query(api.seo.sitemapBooks, { paginationOpts: { numItems: 50, cursor } }));
    expect(found.find((b) => b.id === untouched)?.updatedAt).toBe(stored.a?.lastEditedAt ?? stored.a?.createdAt);
    expect(found.find((b) => b.id === edited)?.updatedAt).toBe(stored.b?.lastEditedAt ?? stored.b?.createdAt);
  });

  test("pages are small and the cursor reaches every writing once", async () => {
    const { t, writer } = await site();
    const made = await t.run(async (ctx) => {
      const ids: Id<"books">[] = [];
      for (let i = 0; i < 7; i++) {
        ids.push(await ctx.db.insert("books", { title: `Kitap ${i}`, ownerId: writer.userId, visibility: "public", likeCount: 0, shareCount: 0, createdAt: i }));
      }
      return ids;
    });
    const first = await t.query(api.seo.sitemapBooks, { paginationOpts: { numItems: 3, cursor: null } });
    expect(first.page).toHaveLength(3);
    expect(first.isDone).toBe(false);
    const all = await walk((cursor) => t.query(api.seo.sitemapBooks, { paginationOpts: { numItems: 3, cursor } }));
    expect(all.map((b) => b.id).sort()).toEqual([...made].sort());
  });

  test("a page never holds more than 100, however many are asked for", async () => {
    const { t, writer } = await site();
    await t.run(async (ctx) => {
      for (let i = 0; i < 105; i++) {
        await ctx.db.insert("books", { title: `T${i}`, ownerId: writer.userId, visibility: "public", likeCount: 0, shareCount: 0, createdAt: i });
      }
    });
    const page = await t.query(api.seo.sitemapBooks, { paginationOpts: { numItems: 10_000, cursor: null } });
    expect(page.page).toHaveLength(100);
    expect(page.isDone).toBe(false);
  });
});

describe("sitemap: chapters", () => {
  test("only published chapters of an open writing, with their dates", async () => {
    const { t, book, chapter } = await site();
    const b = await book("Açık");
    const one = await chapter(b, "Bir");
    const two = await chapter(b, "İki");
    await chapter(b, "Taslak", "draft");
    const found = await walk((cursor) => t.query(api.seo.sitemapChapters, { bookId: b, paginationOpts: { numItems: 50, cursor } }));
    expect(found.map((c) => c.id).sort()).toEqual([one, two].sort());
    const stored = await t.run((ctx) => ctx.db.get(one));
    expect(found.find((c) => c.id === one)?.updatedAt).toBe(stored?.updatedAt ?? stored?.createdAt);
  });

  test("a branch the owner hid is not listed", async () => {
    const { t, book, chapter } = await site();
    const b = await book("Açık");
    const shown = await chapter(b, "Görünen");
    const hidden = await chapter(b, "Gizlenen");
    await t.run((ctx) => ctx.db.patch(hidden, { hiddenByOwner: true }));
    const found = await walk((cursor) => t.query(api.seo.sitemapChapters, { bookId: b, paginationOpts: { numItems: 50, cursor } }));
    expect(found.map((c) => c.id)).toEqual([shown]);
  });

  test("a private, trashed or +18 writing has no chapters to list", async () => {
    const { t, writer, book, chapter } = await site();
    const privateBook = await book("Gizli", { visibility: "private" });
    const adultBook = await book("Yetişkin", { adult: true });
    const smutBook = await book("Müstehcen", { smut: true });
    const trashedBook = await book("Çöpte");
    await chapter(privateBook, "A");
    await chapter(adultBook, "B");
    await chapter(smutBook, "C");
    await chapter(trashedBook, "D");
    await writer.t.mutation(api.books.remove, { bookId: trashedBook });
    for (const bookId of [privateBook, adultBook, smutBook, trashedBook]) {
      const result = await t.query(api.seo.sitemapChapters, { bookId, paginationOpts: { numItems: 50, cursor: null } });
      expect(result).toMatchObject({ page: [], isDone: true });
    }
  });

  test("chapters page through a cursor", async () => {
    const { t, book, chapter } = await site();
    const b = await book("Uzun");
    const made: Id<"chapters">[] = [];
    for (let i = 0; i < 5; i++) made.push(await chapter(b, `Bölüm ${i}`));
    const first = await t.query(api.seo.sitemapChapters, { bookId: b, paginationOpts: { numItems: 2, cursor: null } });
    expect(first.page).toHaveLength(2);
    expect(first.isDone).toBe(false);
    const all = await walk((cursor) => t.query(api.seo.sitemapChapters, { bookId: b, paginationOpts: { numItems: 2, cursor } }));
    expect(all.map((c) => c.id).sort()).toEqual([...made].sort());
  });
});

describe("sitemap: reading lists", () => {
  test("open lists with at least one writing a search engine may list; nothing else", async () => {
    const { t, writer, book } = await site();
    const open = await book("Açık");
    const privateBook = await book("Gizli", { visibility: "private" });
    const adultBook = await book("Yetişkin", { adult: true });
    const make = async (title: string, visibility: "public" | "private", books: Id<"books">[]) => {
      const listId = await writer.t.mutation(api.readingLists.create, { title, visibility });
      for (const bookId of books) await writer.t.mutation(api.readingLists.addBook, { listId, bookId });
      return listId;
    };
    const listed = await make("Liste", "public", [open, adultBook]);
    await make("Gizli liste", "private", [open]);
    await make("Boş liste", "public", []);
    await make("Yalnız gizli ve +18", "public", [privateBook, adultBook]);
    const found = await walk((cursor) => t.query(api.seo.sitemapLists, { paginationOpts: { numItems: 50, cursor } }));
    expect(found.map((l) => l.id)).toEqual([listed]);
  });

  test("a list whose owner deleted their account is not listed", async () => {
    const { t, writer, book } = await site();
    const open = await book("Açık");
    const listId = await writer.t.mutation(api.readingLists.create, { title: "Liste", visibility: "public" });
    await writer.t.mutation(api.readingLists.addBook, { listId, bookId: open });
    await t.run((ctx) => ctx.db.patch(writer.userId, { deletedAt: Date.now() }));
    expect(await walk((cursor) => t.query(api.seo.sitemapLists, { paginationOpts: { numItems: 50, cursor } }))).toEqual([]);
  });
});

describe("the public quote page", () => {
  const SENTENCE = "Rüzgâr alsın sözlerimi, götürsün ileri.";

  async function shared() {
    const s = await site();
    const bookId = await s.book("Rüzgârın Ezgisi");
    const chapterId = await s.chapter(bookId, "Yola çıkarken", "published", `Bir bavul, bir şarkı. ${SENTENCE} Ben kalırsam dönmem.`);
    const quoteId = await s.reader.t.mutation(api.quotes.share, { chapterId, quote: SENTENCE });
    return { ...s, bookId, chapterId, quoteId };
  }

  test("a shared passage of an open writing shows its words and where they come from, to anyone", async () => {
    const { t, quoteId, bookId, chapterId, writer } = await shared();
    const found = await t.query(api.seo.publicQuote, { quoteId });
    expect(found).toMatchObject({
      quote: SENTENCE,
      bookId,
      bookTitle: "Rüzgârın Ezgisi",
      bookKind: "book",
      chapterId,
      chapterTitle: "Yola çıkarken",
      ownerId: writer.userId,
      language: null,
    });
  });

  test("it never says who shared it", async () => {
    const { t, quoteId, reader } = await shared();
    const found = await t.query(api.seo.publicQuote, { quoteId });
    expect(JSON.stringify(found)).not.toContain(reader.userId);
  });

  test("a saved quote nobody shared is not public", async () => {
    const { t, reader, chapterId } = await shared();
    const quoteId = await reader.t.mutation(api.quotes.add, { chapterId, quote: "Bir bavul", before: "" });
    expect(await t.query(api.seo.publicQuote, { quoteId })).toBeNull();
  });

  test("a malformed or unknown id is just not found", async () => {
    const { t, quoteId } = await shared();
    expect(await t.query(api.seo.publicQuote, { quoteId: "bu-bir-id-degil" })).toBeNull();
    expect(await t.query(api.seo.publicQuote, { quoteId: "" })).toBeNull();
    await t.run((ctx) => ctx.db.delete(quoteId as Id<"quotes">));
    expect(await t.query(api.seo.publicQuote, { quoteId })).toBeNull();
  });

  test("it stops being found when the writing goes private, is trashed or turns +18", async () => {
    const { t, writer, quoteId, bookId } = await shared();
    expect(await t.query(api.seo.publicQuote, { quoteId })).not.toBeNull();

    await t.run((ctx) => ctx.db.patch(bookId, { visibility: "private" }));
    expect(await t.query(api.seo.publicQuote, { quoteId })).toBeNull();
    await t.run((ctx) => ctx.db.patch(bookId, { visibility: "public" }));
    expect(await t.query(api.seo.publicQuote, { quoteId })).not.toBeNull();

    await t.run((ctx) => ctx.db.patch(bookId, { adult: true }));
    expect(await t.query(api.seo.publicQuote, { quoteId })).toBeNull();
    await t.run((ctx) => ctx.db.patch(bookId, { adult: undefined, smut: true }));
    expect(await t.query(api.seo.publicQuote, { quoteId })).toBeNull();
    await t.run((ctx) => ctx.db.patch(bookId, { smut: undefined }));
    expect(await t.query(api.seo.publicQuote, { quoteId })).not.toBeNull();

    await writer.t.mutation(api.books.remove, { bookId });
    expect(await t.query(api.seo.publicQuote, { quoteId })).toBeNull();
  });

  test("it stops being found when the chapter goes back to a draft or the writer deletes their account", async () => {
    const { t, writer, quoteId, chapterId } = await shared();
    await t.run((ctx) => ctx.db.patch(chapterId, { status: "draft" }));
    expect(await t.query(api.seo.publicQuote, { quoteId })).toBeNull();
    await t.run((ctx) => ctx.db.patch(chapterId, { status: "published" }));
    expect(await t.query(api.seo.publicQuote, { quoteId })).not.toBeNull();
    await t.run((ctx) => ctx.db.patch(writer.userId, { deletedAt: Date.now() }));
    expect(await t.query(api.seo.publicQuote, { quoteId })).toBeNull();
  });

  test("the reader deleting the quote takes the page down", async () => {
    const { t, reader, quoteId } = await shared();
    await reader.t.mutation(api.quotes.remove, { quoteId: quoteId as Id<"quotes"> });
    expect(await t.query(api.seo.publicQuote, { quoteId })).toBeNull();
  });

  test("a classic's quote names the classic's writer", async () => {
    const { t, writer, reader, book, chapter } = await site();
    const bookId = await book("Suç ve Ceza");
    await t.run((ctx) =>
      ctx.db.patch(bookId, { classic: { author: "Dostoyevski", source: "Gutenberg", sourceUrl: "https://example.com", license: "Public domain" } }),
    );
    const chapterId = await chapter(bookId, "I", "published", "Karanlık bir akşam.");
    const quoteId = await reader.t.mutation(api.quotes.share, { chapterId, quote: "Karanlık bir akşam." });
    expect(await t.query(api.seo.publicQuote, { quoteId })).toMatchObject({ classicAuthor: "Dostoyevski", ownerId: writer.userId });
  });
});

describe("sharing a quote", () => {
  async function chapterWorld(extra: { visibility?: "public" | "private"; adult?: boolean } = {}) {
    const s = await site();
    const bookId = await s.book("Kitap", extra);
    const chapterId = await s.chapter(bookId, "Bölüm", "published", "İlk cümle.\n\nİkinci   cümle burada.");
    return { ...s, bookId, chapterId };
  }

  test("a signed-out visitor cannot make a quote public", async () => {
    const { t, chapterId } = await chapterWorld();
    await expect(t.mutation(api.quotes.share, { chapterId, quote: "İlk cümle." })).rejects.toThrow();
  });

  test("a passage from the chapter becomes a quote saved for its reader, shared now", async () => {
    const { t, reader, chapterId } = await chapterWorld();
    const before = Date.now();
    const id = await reader.t.mutation(api.quotes.share, { chapterId, quote: "İlk cümle." });
    const row = await t.run((ctx) => ctx.db.get(id));
    expect(row).toMatchObject({ userId: reader.userId, chapterId, quote: "İlk cümle.", before: "" });
    expect(row?.sharedAt).toBeGreaterThanOrEqual(before);
    expect((await reader.t.query(api.quotes.mine, {})).map((q) => q.quote)).toEqual(["İlk cümle."]);
  });

  test("whitespace is collapsed, so a passage across paragraphs and double spaces is found", async () => {
    const { t, reader, chapterId } = await chapterWorld();
    const id = await reader.t.mutation(api.quotes.share, { chapterId, quote: "  İlk cümle.\n\nİkinci   cümle  " });
    expect((await t.run((ctx) => ctx.db.get(id)))?.quote).toBe("İlk cümle. İkinci cümle");
  });

  test("words that are not in the chapter cannot be made public under its name", async () => {
    const { t, reader, chapterId } = await chapterWorld();
    await expect(reader.t.mutation(api.quotes.share, { chapterId, quote: "Bu cümle hiç yazılmadı." })).rejects.toThrow("Bu alıntı bölümde bulunamadı.");
    await expect(reader.t.mutation(api.quotes.share, { chapterId, quote: "   " })).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("quotes").collect())).toEqual([]);
  });

  test("sharing the same passage again reuses the quote; an underlined one is shared in place", async () => {
    const { t, reader, chapterId } = await chapterWorld();
    const saved = await reader.t.mutation(api.quotes.add, { chapterId, quote: "İlk cümle.", before: "", color: "rose" });
    const shared = await reader.t.mutation(api.quotes.share, { chapterId, quote: "İlk cümle." });
    expect(shared).toBe(saved);
    const row = await t.run((ctx) => ctx.db.get(saved));
    expect(row?.color).toBe("rose");
    expect(row?.sharedAt).toBeDefined();
    const again = await reader.t.mutation(api.quotes.share, { chapterId, quote: "İlk cümle." });
    expect(again).toBe(saved);
    expect((await t.run((ctx) => ctx.db.get(saved)))?.sharedAt).toBe(row?.sharedAt);
    expect(await t.run((ctx) => ctx.db.query("quotes").collect())).toHaveLength(1);
  });

  test("a quote saved by someone else is not shared by another reader's click", async () => {
    const { t, reader, writer, chapterId } = await chapterWorld();
    const theirs = await reader.t.mutation(api.quotes.add, { chapterId, quote: "İlk cümle.", before: "" });
    const mine = await writer.t.mutation(api.quotes.share, { chapterId, quote: "İlk cümle." });
    expect(mine).not.toBe(theirs);
    expect((await t.run((ctx) => ctx.db.get(theirs)))?.sharedAt).toBeUndefined();
  });

  test("only what anyone may read can be shared: private, +18, trashed, draft", async () => {
    const privateWorld = await chapterWorld({ visibility: "private" });
    // The owner can read it, but a private writing's words are not for a public page.
    await expect(privateWorld.writer.t.mutation(api.quotes.share, { chapterId: privateWorld.chapterId, quote: "İlk cümle." })).rejects.toThrow("Bu yazıdan alıntı paylaşılamaz.");
    // A stranger cannot even read it.
    await expect(privateWorld.reader.t.mutation(api.quotes.share, { chapterId: privateWorld.chapterId, quote: "İlk cümle." })).rejects.toThrow("Bölüm bulunamadı.");

    const adultWorld = await chapterWorld({ adult: true });
    await expect(adultWorld.reader.t.mutation(api.quotes.share, { chapterId: adultWorld.chapterId, quote: "İlk cümle." })).rejects.toThrow("Bu yazıdan alıntı paylaşılamaz.");

    const trashedWorld = await chapterWorld();
    await trashedWorld.writer.t.mutation(api.books.remove, { bookId: trashedWorld.bookId });
    await expect(trashedWorld.reader.t.mutation(api.quotes.share, { chapterId: trashedWorld.chapterId, quote: "İlk cümle." })).rejects.toThrow();

    const draftWorld = await chapterWorld();
    const draft = await draftWorld.chapter(draftWorld.bookId, "Taslak", "draft", "Gizli taslak.");
    await expect(draftWorld.writer.t.mutation(api.quotes.share, { chapterId: draft, quote: "Gizli taslak." })).rejects.toThrow("Bölüm bulunamadı.");

    for (const world of [privateWorld, adultWorld, trashedWorld, draftWorld]) {
      expect((await world.t.run((ctx) => ctx.db.query("quotes").collect())).filter((q) => q.sharedAt !== undefined)).toEqual([]);
    }
  });
});
