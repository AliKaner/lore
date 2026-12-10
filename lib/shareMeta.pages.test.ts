// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import { getFunctionName } from "convex/server";

type Row = Record<string, unknown> | null;
type Answers = Record<string, (args: Record<string, unknown>) => Row | Row[] | Promise<Row | Row[]>>;

let answers: Answers = {};
const calls: { name: string; args: Record<string, unknown> }[] = [];
vi.mock("convex/nextjs", () => ({
  fetchQuery: async (ref: Parameters<typeof getFunctionName>[0], args: Record<string, unknown>) => {
    const name = getFunctionName(ref);
    calls.push({ name, args });
    const answer = answers[name];
    if (!answer) throw new Error(`unexpected query ${name}`);
    return await answer(args);
  },
}));

import { authorLabel, bookForShare, chapterForShare, entityForShare, listForShare, profileForShare, quoteForShare } from "./shareMeta";

beforeEach(() => {
  answers = {};
  calls.length = 0;
});

const book = (extra: Row = {}) => ({
  _id: "b1",
  ownerId: "u1",
  title: "Rüzgârın Ezgisi",
  description: "İki şarkı sözü.",
  kind: "lyrics",
  language: "tr",
  visibility: "public",
  createdAt: 1000,
  lastEditedAt: 5000,
  ...extra,
});

describe("a writing's data for pages and cards", () => {
  test("carries its language, dates, kind and writer", async () => {
    answers["books:get"] = () => book();
    answers["users:publicProfile"] = () => ({ _id: "u1", username: "can_sair" });
    expect(await bookForShare("b1")).toEqual({
      id: "b1",
      title: "Rüzgârın Ezgisi",
      description: "İki şarkı sözü.",
      kind: expect.any(String),
      kindKey: "lyrics",
      author: "can_sair",
      authorId: "u1",
      language: "tr",
      createdAt: 1000,
      updatedAt: 5000,
      classic: false,
      adult: false,
    });
  });

  test("the date falls back to the day it was made; the language to unknown", async () => {
    answers["books:get"] = () => book({ lastEditedAt: undefined, language: undefined });
    answers["users:publicProfile"] = () => ({ username: "can_sair" });
    expect(await bookForShare("b1")).toMatchObject({ updatedAt: 1000, language: null });
  });

  test("a classic is by its original writer, not by the account that holds it", async () => {
    answers["books:get"] = () => book({ classic: { author: "Dostoyevski", source: "Gutenberg", sourceUrl: "https://x", license: "PD" } });
    answers["users:publicProfile"] = () => ({ username: "klasikler" });
    const share = await bookForShare("b1");
    expect(share).toMatchObject({ author: "Dostoyevski", classic: true });
    expect(authorLabel(share!)).toBe("Dostoyevski");
  });

  test("a writer is named with an @", () => {
    expect(authorLabel({ author: "can_sair", classic: false })).toBe("@can_sair");
    expect(authorLabel({ author: null, classic: false })).toBeUndefined();
  });

  test("the generic +18 card has no language, kind key, writer or classic flag", async () => {
    answers["books:get"] = () => book({ adult: true, classic: { author: "x", source: "s", sourceUrl: "u", license: "l" } });
    const share = await bookForShare("b1");
    expect(share).toMatchObject({ adult: true, kind: "+18", kindKey: null, author: null, authorId: null, language: null, classic: false });
    expect(JSON.stringify(share)).not.toContain("Rüzgârın");
  });
});

describe("a chapter's data", () => {
  const chapter = (extra: Row = {}) => ({
    _id: "c1",
    bookId: "b1",
    authorId: "u1",
    title: "Yola çıkarken",
    status: "published",
    words: 26,
    createdAt: 2000,
    updatedAt: 3000,
    content: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Bir bavul." }] }] }),
    ...extra,
  });

  test("has its dates and length, and the writer is the writing's when they wrote it", async () => {
    answers["chapters:get"] = () => chapter();
    answers["books:get"] = () => book();
    answers["users:publicProfile"] = () => ({ username: "can_sair" });
    const share = await chapterForShare("c1");
    expect(share).toMatchObject({ id: "c1", bookId: "b1", author: "can_sair", words: 26, createdAt: 2000, updatedAt: 3000, excerpt: "Bir bavul." });
    // One lookup of the writer, not two.
    expect(calls.filter((c) => c.name === "users:publicProfile")).toHaveLength(1);
  });

  test("a branch by someone else is credited to them", async () => {
    answers["chapters:get"] = () => chapter({ authorId: "u2" });
    answers["books:get"] = () => book();
    answers["users:publicProfile"] = ({ userId }) => ({ username: userId === "u2" ? "dal_yazari" : "can_sair" });
    expect((await chapterForShare("c1"))?.author).toBe("dal_yazari");
  });

  test("the date falls back to the day it was made", async () => {
    answers["chapters:get"] = () => chapter({ updatedAt: undefined });
    answers["books:get"] = () => book();
    answers["users:publicProfile"] = () => ({ username: "can_sair" });
    expect((await chapterForShare("c1"))?.updatedAt).toBe(2000);
  });

  test("in a +18 writing the writer, length and text are all withheld", async () => {
    answers["chapters:get"] = () => chapter({ authorId: "u2" });
    answers["books:get"] = () => book({ smut: true });
    const share = await chapterForShare("c1");
    expect(share).toMatchObject({ author: null, words: null, excerpt: "" });
    expect(calls.some((c) => c.name === "users:publicProfile")).toBe(false);
  });
});

describe("a writer's page", () => {
  const profile = (extra: Row = {}) => ({ _id: "u1", username: "can_sair", bio: "  Şiir ve şarkı sözü.  ", createdAt: 10, ...extra });
  const shelf = (...books: Row[]) => () => books;

  test("is listed once the writer has an open writing that is not +18", async () => {
    answers["users:publicProfile"] = () => profile();
    answers["books:listPublicByOwner"] = shelf({ adult: false }, { adult: true }, { smut: true });
    expect(await profileForShare("u1")).toEqual({ id: "u1", username: "can_sair", name: "@can_sair", bio: "Şiir ve şarkı sözü.", bookCount: 1, indexable: true, createdAt: 10 });
  });

  test("a writer with nothing open, or only +18 writings, is not for search engines", async () => {
    answers["users:publicProfile"] = () => profile({ bio: undefined });
    answers["books:listPublicByOwner"] = shelf();
    expect(await profileForShare("u1")).toMatchObject({ bookCount: 0, indexable: false, bio: null });
    answers["books:listPublicByOwner"] = shelf({ adult: true }, { smut: true });
    expect(await profileForShare("u1")).toMatchObject({ bookCount: 0, indexable: false });
  });

  test("a classic's writer is listed under their own name", async () => {
    answers["users:publicProfile"] = () => profile({ classicAuthor: "Dostoyevski" });
    answers["books:listPublicByOwner"] = shelf();
    expect(await profileForShare("u1")).toMatchObject({ name: "Dostoyevski", indexable: true });
  });

  test("a missing or nameless account has no page", async () => {
    answers["users:publicProfile"] = () => null;
    expect(await profileForShare("u1")).toBeNull();
    answers["users:publicProfile"] = () => profile({ username: null });
    expect(await profileForShare("u1")).toBeNull();
  });

  test("a failing backend has no page", async () => {
    answers["users:publicProfile"] = () => {
      throw new Error("down");
    };
    expect(await profileForShare("u1")).toBeNull();
  });
});

describe("a reading list", () => {
  const list = (books: Row[], extra: Row = {}) => ({
    _id: "l1",
    title: "Kış okumaları",
    description: "  Sıcak bir çay eşliğinde.  ",
    visibility: "public",
    updatedAt: 99,
    owner: { _id: "u1", username: "can_sair" },
    books,
    ...extra,
  });

  test("names its open writings in order and leaves out +18 ones", async () => {
    answers["readingLists:get"] = () =>
      list([
        { _id: "b1", title: "Bir" },
        { _id: "b2", title: "Yetişkin", adult: true },
        { _id: "b3", title: "Müstehcen", smut: true },
        { _id: "b4", title: "Dört", adult: false },
      ]);
    const share = await listForShare("l1");
    expect(share).toEqual({
      id: "l1",
      title: "Kış okumaları",
      description: "Sıcak bir çay eşliğinde.",
      owner: "can_sair",
      ownerId: "u1",
      books: [
        { id: "b1", title: "Bir" },
        { id: "b4", title: "Dört" },
      ],
      updatedAt: 99,
    });
    expect(JSON.stringify(share)).not.toContain("Yetişkin");
    expect(JSON.stringify(share)).not.toContain("Müstehcen");
  });

  test("names at most 30 writings", async () => {
    answers["readingLists:get"] = () => list(Array.from({ length: 45 }, (_, i) => ({ _id: `b${i}`, title: `K${i}` })));
    expect((await listForShare("l1"))?.books).toHaveLength(30);
  });

  test("a private or missing list has no data, even if the backend were to send it", async () => {
    answers["readingLists:get"] = () => list([], { visibility: "private" });
    expect(await listForShare("l1")).toBeNull();
    answers["readingLists:get"] = () => null;
    expect(await listForShare("l1")).toBeNull();
  });

  test("no description is null", async () => {
    answers["readingLists:get"] = () => list([], { description: undefined });
    expect((await listForShare("l1"))?.description).toBeNull();
  });
});

describe("a world entry", () => {
  const entity = (extra: Row = {}) => ({ _id: "e1", kind: "character", name: "Aslı", summary: "Genç bir denizci.", updatedAt: 7, ...extra });

  test("is named through its open writing", async () => {
    answers["entities:get"] = () => entity();
    answers["books:get"] = () => book();
    answers["users:publicProfile"] = () => ({ username: "can_sair" });
    expect(await entityForShare("b1", "e1")).toMatchObject({ id: "e1", bookId: "b1", name: "Aslı", summary: "Genç bir denizci.", updatedAt: 7, book: { id: "b1" } });
  });

  test("through a +18 writing it shows only the generic card", async () => {
    answers["entities:get"] = () => entity();
    answers["books:get"] = () => book({ adult: true });
    const share = await entityForShare("b1", "e1");
    expect(share).toMatchObject({ kind: "+18", summary: "" });
    expect(JSON.stringify(share)).not.toContain("Aslı");
    expect(JSON.stringify(share)).not.toContain("denizci");
  });

  test("through a private writing, or when the entry is not in it, it has no data", async () => {
    answers["entities:get"] = () => entity();
    answers["books:get"] = () => book({ visibility: "private" });
    expect(await entityForShare("b1", "e1")).toBeNull();
    answers["books:get"] = () => book();
    answers["users:publicProfile"] = () => ({ username: "can_sair" });
    answers["entities:get"] = () => null;
    expect(await entityForShare("b1", "e1")).toBeNull();
  });

  test("its summary is cut to a card-sized excerpt", async () => {
    answers["entities:get"] = () => entity({ summary: "a ".repeat(500) });
    answers["books:get"] = () => book();
    answers["users:publicProfile"] = () => ({ username: "can_sair" });
    expect(((await entityForShare("b1", "e1"))?.summary ?? "").length).toBeLessThanOrEqual(180);
  });
});

describe("a shared quote", () => {
  const found = (extra: Row = {}) => ({
    quote: "Rüzgâr alsın sözlerimi.",
    sharedAt: 55,
    bookId: "b1",
    bookTitle: "Rüzgârın Ezgisi",
    bookKind: "book",
    language: "tr",
    classicAuthor: null,
    ownerId: "u1",
    chapterId: "c1",
    chapterTitle: "Yola çıkarken",
    ...extra,
  });

  test("has its words, source and writer", async () => {
    answers["seo:publicQuote"] = () => found();
    answers["users:publicProfile"] = () => ({ username: "can_sair" });
    expect(await quoteForShare("q1")).toMatchObject({
      id: "q1",
      quote: "Rüzgâr alsın sözlerimi.",
      bookId: "b1",
      bookTitle: "Rüzgârın Ezgisi",
      chapterId: "c1",
      chapterTitle: "Yola çıkarken",
      author: "can_sair",
      authorId: "u1",
      classic: false,
      language: "tr",
      sharedAt: 55,
    });
  });

  test("a classic's quote names the original writer without looking anyone up", async () => {
    answers["seo:publicQuote"] = () => found({ classicAuthor: "Dostoyevski" });
    const share = await quoteForShare("q1");
    expect(share).toMatchObject({ author: "Dostoyevski", classic: true });
    expect(calls.some((c) => c.name === "users:publicProfile")).toBe(false);
  });

  test("a quote the backend does not find, or a failing backend, has no data", async () => {
    answers["seo:publicQuote"] = () => null;
    expect(await quoteForShare("q1")).toBeNull();
    answers["seo:publicQuote"] = () => {
      throw new Error("down");
    };
    expect(await quoteForShare("q1")).toBeNull();
  });

  test("a writer who can't be looked up still leaves the quote", async () => {
    answers["seo:publicQuote"] = () => found();
    answers["users:publicProfile"] = () => {
      throw new Error("gone");
    };
    expect(await quoteForShare("q1")).toMatchObject({ author: null });
  });
});
