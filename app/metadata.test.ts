import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Metadata } from "next";
import { translate } from "@/lib/translate";
import type { BookShare } from "@/lib/shareMeta";

const data = vi.hoisted(() => ({
  book: null as unknown,
  chapter: null as unknown,
  profile: null as unknown,
  list: null as unknown,
  entity: null as unknown,
  quote: null as unknown,
  locale: "en" as "en" | "tr",
}));

vi.mock("@/lib/shareMeta", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/shareMeta")>()),
  bookForShare: async () => data.book,
  chapterForShare: async () => data.chapter,
  profileForShare: async () => data.profile,
  listForShare: async () => data.list,
  entityForShare: async () => data.entity,
  quoteForShare: async () => data.quote,
}));
vi.mock("@/lib/serverI18n", () => ({
  getT: async () => ({ t: (text: string, vars?: Record<string, string | number>) => translate(data.locale, text, vars), locale: data.locale }),
}));
// The layouts are server components; only their metadata is under test.
vi.mock("@/components/BookAdultGate", () => ({ default: () => null }));

import { generateMetadata as bookMeta } from "@/app/book/[bookId]/layout";
import { generateMetadata as chapterMeta } from "@/app/book/[bookId]/chapter/[chapterId]/layout";
import { generateMetadata as entityMeta } from "@/app/book/[bookId]/world/[entityId]/layout";
import { generateMetadata as profileMeta } from "@/app/profile/[userId]/layout";
import { generateMetadata as listMeta } from "@/app/lists/[listId]/layout";
import { generateMetadata as quoteMeta } from "@/app/quote/[quoteId]/page";
import { generateMetadata as discoverMeta } from "@/app/discover/layout";
import { generateMetadata as booksMeta } from "@/app/books/layout";
import { generateMetadata as termsMeta } from "@/app/terms/layout";
import { generateMetadata as privacyMeta } from "@/app/privacy/layout";
import { generateMetadata as searchMeta } from "@/app/search/layout";
import { generateMetadata as signInMeta } from "@/app/sign-in/layout";
import { generateMetadata as landingMeta } from "@/app/page";

const SITE = "https://booktions.com";
const noindex = { index: false, follow: false };

const book = (extra: Partial<BookShare> = {}): BookShare => ({
  id: "b1",
  title: "Rüzgârın Ezgisi",
  description: "İki şarkı sözü: biri yola, biri geride bırakılanlara.",
  kind: "Kitap",
  kindKey: "book",
  author: "can_sair",
  authorId: "u1",
  language: "tr",
  createdAt: 1,
  updatedAt: 2,
  classic: false,
  adult: false,
  ...extra,
});
// What the catalog gives for a +18 writing (see bookForShare).
const adultBook = (): BookShare => ({
  ...book(),
  title: "Yetişkinlere göre bir yazı",
  description: "Bu yazı +18 içerik barındırabilir. Okumak için Booktions'ta yaşını onayla.",
  kind: "+18",
  kindKey: null,
  author: null,
  authorId: null,
  language: null,
  adult: true,
});

// The page's title: always an absolute one ("… | Booktions"), see pageMetadata.
function title(meta: Metadata) {
  const found = meta.title;
  if (found && typeof found === "object" && "absolute" in found) return found.absolute;
  throw new Error("the page has no absolute title");
}

beforeEach(() => {
  Object.assign(data, { book: null, chapter: null, profile: null, list: null, entity: null, quote: null, locale: "en" });
});

describe("a writing", () => {
  const params = { params: Promise.resolve({ bookId: "b1" }) };

  test("an open writing has its own title, description, canonical address, type and may be indexed", async () => {
    data.book = book();
    const meta = await bookMeta(params);
    expect(title(meta)).toBe("Rüzgârın Ezgisi | Booktions");
    expect(meta.description).toBe("İki şarkı sözü: biri yola, biri geride bırakılanlara.");
    expect(meta.alternates?.canonical).toBe(`${SITE}/book/b1`);
    expect(meta.robots).toEqual({ index: true, follow: true });
    expect(meta.openGraph).toMatchObject({ type: "book", url: `${SITE}/book/b1` });
    expect(meta.twitter).toMatchObject({ card: "summary_large_image" });
    expect(meta.other).toBeUndefined();
  });

  test("without a description it says what it is: kind and writer", async () => {
    data.book = book({ description: null });
    expect((await bookMeta(params)).description).toBe("Book · @can_sair — read it on Booktions.");
  });

  test("a long description is cut to 155 characters", async () => {
    data.book = book({ description: "kelime ".repeat(60) });
    const meta = await bookMeta(params);
    expect(meta.description!.length).toBeLessThanOrEqual(155);
    expect(meta.openGraph?.description).toBe(meta.description);
  });

  test("a classic is by its original writer, without an @", async () => {
    data.book = book({ description: null, author: "Dostoyevski", classic: true });
    expect((await bookMeta(params)).description).toBe("Book · Dostoyevski — read it on Booktions.");
  });

  test("a private, trashed or missing writing says nothing of itself and is not indexed", async () => {
    data.book = null;
    expect(await bookMeta(params)).toEqual({ robots: noindex });
  });

  test("a +18 writing keeps the generic card, says it is for adults, and is kept out of search", async () => {
    data.book = adultBook();
    const meta = await bookMeta(params);
    expect(title(meta)).toBe("A writing for adults | Booktions");
    expect(meta.description).toContain("+18");
    expect(meta.robots).toEqual(noindex);
    expect(meta.other).toEqual({ rating: "adult" });
    expect(JSON.stringify(meta)).not.toContain("Rüzgâr");
    expect(JSON.stringify(meta)).not.toContain("can_sair");
  });

  test("the language of the page follows the reader's choice", async () => {
    data.book = book();
    data.locale = "tr";
    expect((await bookMeta(params)).openGraph).toMatchObject({ locale: "tr_TR" });
  });
});

describe("a chapter", () => {
  const chapter = (extra: Record<string, unknown> = {}) => ({
    id: "c1",
    bookId: "b1",
    book: book(),
    title: "Yola çıkarken",
    excerpt: "Bir bavul, bir şarkı.",
    author: "can_sair",
    words: 26,
    createdAt: 1,
    updatedAt: 2,
    ...extra,
  });
  const params = (bookId = "b1") => ({ params: Promise.resolve({ bookId, chapterId: "c1" }) });

  test("is named after the chapter and its writing, described by its first lines, and may be indexed", async () => {
    data.chapter = chapter();
    const meta = await chapterMeta(params());
    expect(title(meta)).toBe("Yola çıkarken — Rüzgârın Ezgisi | Booktions");
    expect(meta.description).toBe("Bir bavul, bir şarkı.");
    expect(meta.alternates?.canonical).toBe(`${SITE}/book/b1/chapter/c1`);
    expect(meta.robots).toEqual({ index: true, follow: true });
    expect(meta.openGraph).toMatchObject({ type: "article" });
  });

  test("an empty chapter falls back to the writing's description, then to its kind", async () => {
    data.chapter = chapter({ excerpt: "" });
    expect((await chapterMeta(params())).description).toBe(book().description);
    data.chapter = chapter({ excerpt: "", book: book({ description: null }) });
    expect((await chapterMeta(params())).description).toBe("Book · Booktions");
  });

  test("a link that pairs the chapter with another writing's id, or a missing chapter, is not indexed", async () => {
    data.chapter = chapter();
    expect(await chapterMeta(params("b2"))).toEqual({ robots: noindex });
    data.chapter = null;
    expect(await chapterMeta(params())).toEqual({ robots: noindex });
  });

  test("a chapter of a +18 writing has the generic card and no text", async () => {
    data.chapter = chapter({ book: adultBook(), title: "Yetişkinlere göre bir yazı", excerpt: "" });
    const meta = await chapterMeta(params());
    expect(title(meta)).toBe("A writing for adults | Booktions");
    expect(meta.robots).toEqual(noindex);
    expect(meta.other).toEqual({ rating: "adult" });
    expect(JSON.stringify(meta)).not.toContain("bavul");
  });
});

describe("a writer, a list, a world entry", () => {
  test("a writer with something open is found, under their name and bio", async () => {
    data.profile = { id: "u1", username: "can_sair", name: "@can_sair", bio: "Şiir ve şarkı sözü.", bookCount: 2, indexable: true, createdAt: 1 };
    const meta = await profileMeta({ params: Promise.resolve({ userId: "u1" }) });
    expect(title(meta)).toBe("@can_sair | Booktions");
    expect(meta.description).toBe("Şiir ve şarkı sözü.");
    expect(meta.alternates?.canonical).toBe(`${SITE}/profile/u1`);
    expect(meta.robots).toEqual({ index: true, follow: true });
    expect(meta.openGraph).toMatchObject({ type: "profile" });
  });

  test("a writer without a bio still has a description; without anything open they are not indexed", async () => {
    data.profile = { id: "u1", username: "can_sair", name: "@can_sair", bio: null, bookCount: 0, indexable: false, createdAt: 1 };
    const meta = await profileMeta({ params: Promise.resolve({ userId: "u1" }) });
    expect(meta.description).toBe("@can_sair writes on Booktions.");
    expect(meta.robots).toEqual(noindex);
    data.profile = null;
    expect(await profileMeta({ params: Promise.resolve({ userId: "u1" }) })).toEqual({ robots: noindex });
  });

  test("an open list is named after itself and described by its own words, or by its maker", async () => {
    const list = { id: "l1", title: "Kış okumaları", description: "Sıcak bir çay eşliğinde.", owner: "can_sair", ownerId: "u1", books: [{ id: "b1", title: "Bir" }], updatedAt: 1 };
    data.list = list;
    const params = { params: Promise.resolve({ listId: "l1" }) };
    const meta = await listMeta(params);
    expect(title(meta)).toBe("Kış okumaları | Booktions");
    expect(meta.description).toBe("Sıcak bir çay eşliğinde.");
    expect(meta.alternates?.canonical).toBe(`${SITE}/lists/l1`);
    expect(meta.robots).toEqual({ index: true, follow: true });
    data.list = { ...list, description: null };
    expect((await listMeta(params)).description).toBe("A reading list made by @can_sair.");
    data.list = { ...list, description: null, owner: null };
    expect((await listMeta(params)).description).toBe("A reading list on Booktions.");
  });

  test("a private or missing list, or one with nothing to list, is not indexed", async () => {
    const params = { params: Promise.resolve({ listId: "l1" }) };
    data.list = null;
    expect(await listMeta(params)).toEqual({ robots: noindex });
    data.list = { id: "l1", title: "Boş", description: null, owner: "x", ownerId: "u1", books: [], updatedAt: 1 };
    expect((await listMeta(params)).robots).toEqual(noindex);
  });

  test("a world entry is named after itself and its writing; a +18 writing's is generic and hidden; a private one is nothing", async () => {
    const params = { params: Promise.resolve({ bookId: "b1", entityId: "e1" }) };
    data.entity = { id: "e1", bookId: "b1", book: book(), name: "Aslı", kind: "Karakter", summary: "Genç bir denizci.", updatedAt: 1 };
    const meta = await entityMeta(params);
    expect(title(meta)).toBe("Aslı — Rüzgârın Ezgisi | Booktions");
    expect(meta.description).toBe("Genç bir denizci.");
    expect(meta.alternates?.canonical).toBe(`${SITE}/book/b1/world/e1`);
    expect(meta.robots).toEqual({ index: true, follow: true });

    data.entity = { id: "e1", bookId: "b1", book: adultBook(), name: "Yetişkinlere göre bir yazı", kind: "+18", summary: "", updatedAt: 1 };
    const adult = await entityMeta(params);
    expect(adult.robots).toEqual(noindex);
    expect(adult.other).toEqual({ rating: "adult" });

    data.entity = null;
    expect(await entityMeta(params)).toEqual({ robots: noindex });
  });
});

describe("a shared quote", () => {
  const quote = {
    id: "q1",
    quote: "Rüzgâr alsın sözlerimi, götürsün ileri.",
    bookId: "b1",
    bookTitle: "Rüzgârın Ezgisi",
    chapterId: "c1",
    chapterTitle: "Yola çıkarken",
    kind: "Kitap",
    author: "can_sair",
    authorId: "u1",
    classic: false,
    language: "tr",
    sharedAt: 1,
  };
  const params = { params: Promise.resolve({ quoteId: "q1" }) };

  test("is titled by its words and writing, and describes itself with its source", async () => {
    data.quote = quote;
    const meta = await quoteMeta(params);
    expect(title(meta)).toBe("“Rüzgâr alsın sözlerimi, götürsün ileri.” — Rüzgârın Ezgisi | Booktions");
    expect(meta.description).toBe("“Rüzgâr alsın sözlerimi, götürsün ileri.” — can_sair, Rüzgârın Ezgisi");
    expect(meta.alternates?.canonical).toBe(`${SITE}/quote/q1`);
    expect(meta.robots).toEqual({ index: true, follow: true });
  });

  test("a long quote is cut in the title and in the description", async () => {
    data.quote = { ...quote, quote: "kelime ".repeat(100) };
    const meta = await quoteMeta(params);
    expect(title(meta).length).toBeLessThan(120);
    expect(meta.description!.length).toBeLessThanOrEqual(155);
  });

  test("a quote that is not public says nothing and is not indexed", async () => {
    data.quote = null;
    expect(await quoteMeta(params)).toEqual({ robots: noindex });
  });
});

describe("the fixed pages", () => {
  test.each([
    ["discover", discoverMeta, "/discover", "Discover | Booktions"],
    ["books", booksMeta, "/books", "Books | Booktions"],
    ["terms", termsMeta, "/terms", "Terms of Use | Booktions"],
    ["privacy", privacyMeta, "/privacy", "Privacy Policy | Booktions"],
  ])("%s: a title, a description of at most 155 characters, its canonical address, and the site's card", async (_name, meta, path, expected) => {
    const result = await meta();
    expect(title(result)).toBe(expected);
    expect(result.description!.length).toBeGreaterThan(20);
    expect(result.description!.length).toBeLessThanOrEqual(155);
    expect(result.alternates?.canonical).toBe(`${SITE}${path}`);
    expect(result.robots).toEqual({ index: true, follow: true });
    expect(result.openGraph).toMatchObject({ images: [{ url: "/opengraph-image" }] });
  });

  test("the landing page says what the site is, in the reader's language", async () => {
    const en = await landingMeta();
    expect(title(en)).toBe("Booktions — A desk for every kind of writing");
    expect(en.alternates?.canonical).toBe(`${SITE}/`);
    data.locale = "tr";
    const tr = await landingMeta();
    expect(title(tr)).toBe("Booktions — Her yazıya kendi masası");
    expect(tr.openGraph).toMatchObject({ locale: "tr_TR" });
  });

  test("search and sign-in are not results: not indexed, links followed", async () => {
    for (const meta of [searchMeta, signInMeta]) {
      const result = await meta();
      expect(result.robots).toEqual({ index: false, follow: true });
      expect(result.description).toBeTruthy();
    }
  });
});
