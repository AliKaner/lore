// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";

type Row = Record<string, unknown>;
type QueryArgs = { bookId?: string; chapterId?: string; userId?: string };

const fetchQuery = vi.fn<(ref: unknown, args: QueryArgs) => Promise<unknown>>();
vi.mock("convex/nextjs", () => ({ fetchQuery: (ref: unknown, args: QueryArgs) => fetchQuery(ref, args) }));

import { bookForShare, chapterForShare } from "./shareMeta";

const book = (extra: Row = {}): Row => ({
  _id: "b1",
  ownerId: "u1",
  title: "Gizli Başlık",
  description: "Açık bir tanım",
  kind: "book",
  visibility: "public",
  ...extra,
});
const chapter = (extra: Row = {}): Row => ({
  _id: "c1",
  bookId: "b1",
  title: "Açık Bölüm Adı",
  status: "published",
  content: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Çıplak sahne metni" }] }] }),
  ...extra,
});

// Answers each Convex query the way the backend would.
function backend(books: Record<string, Row>, chapters: Record<string, Row>) {
  fetchQuery.mockImplementation(async (_ref: unknown, args: QueryArgs) => {
    if (args.bookId) return books[args.bookId] ?? null;
    if (args.chapterId) return chapters[args.chapterId] ?? null;
    if (args.userId) return { username: "yazar" };
    throw new Error("unexpected query");
  });
}

beforeEach(() => {
  fetchQuery.mockReset();
});

describe("link previews", () => {
  test("an open writing shows its title, kind and author", async () => {
    backend({ b1: book() }, {});
    const share = await bookForShare("b1");
    expect(share).toMatchObject({ title: "Gizli Başlık", description: "Açık bir tanım", author: "yazar", adult: false });
  });

  test("a +18 or smut writing gets a generic card with no title, description or author", async () => {
    for (const flag of [{ adult: true }, { smut: true }]) {
      backend({ b1: book(flag) }, {});
      const share = await bookForShare("b1");
      expect(share?.adult).toBe(true);
      expect(JSON.stringify(share)).not.toContain("Gizli Başlık");
      expect(JSON.stringify(share)).not.toContain("Açık bir tanım");
      expect(share?.author).toBeNull();
      // The author is not even looked up.
      expect(fetchQuery.mock.calls.some(([, args]) => args.userId !== undefined)).toBe(false);
    }
  });

  test("a chapter of a +18 writing shows no chapter title or text", async () => {
    backend({ b1: book({ adult: true }) }, { c1: chapter() });
    const share = await chapterForShare("c1");
    expect(share?.book.adult).toBe(true);
    expect(share?.excerpt).toBe("");
    expect(JSON.stringify(share)).not.toContain("Açık Bölüm Adı");
    expect(JSON.stringify(share)).not.toContain("Çıplak");
  });

  test("a chapter is judged by its own book, whatever book id the link carries", async () => {
    backend({ b1: book({ adult: true }), b2: book({ title: "Masum" }) }, { c1: chapter() });
    const share = await chapterForShare("c1");
    // The layout compares this with the id in the URL and shows no preview on a mismatch.
    expect(share?.bookId).toBe("b1");
    expect(share?.book.adult).toBe(true);
  });

  test("an open chapter keeps its title and first lines", async () => {
    backend({ b1: book() }, { c1: chapter() });
    const share = await chapterForShare("c1");
    expect(share).toMatchObject({ title: "Açık Bölüm Adı", excerpt: "Çıplak sahne metni" });
  });

  test("a private writing or an unpublished chapter has no preview", async () => {
    backend({ b1: book({ visibility: "private" }) }, { c1: chapter() });
    expect(await bookForShare("b1")).toBeNull();
    expect(await chapterForShare("c1")).toBeNull();
    backend({ b1: book() }, { c1: chapter({ status: "draft" }) });
    expect(await chapterForShare("c1")).toBeNull();
  });

  test("an HTML chapter made of '<' characters is read in linear time", async () => {
    backend({ b1: book() }, { c1: chapter({ content: "<".repeat(2_000_000) }) });
    const started = performance.now();
    await chapterForShare("c1");
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe("link previews: chapter excerpt", () => {
  const docOf = (...blocks: unknown[]) => JSON.stringify({ type: "doc", content: blocks });
  const para = (...runs: string[]) => ({ type: "paragraph", content: runs.map((text) => ({ type: "text", text })) });
  const excerptOf = async (content: string) => {
    backend({ b1: book() }, { c1: chapter({ content }) });
    return (await chapterForShare("c1"))?.excerpt;
  };

  test("paragraphs are separated by a space and whitespace is collapsed", async () => {
    expect(await excerptOf(docOf(para("Birinci   satır\n"), para("ikinci")))).toBe("Birinci satır ikinci");
  });

  test("formatted runs inside one paragraph do not split a word", async () => {
    expect(await excerptOf(docOf(para("mer", "haba", " dünya")))).toBe("merhaba dünya");
  });

  test("text that is long is cut to 180 characters ending in an ellipsis, never more", async () => {
    const long = await excerptOf(docOf(para("a".repeat(500))));
    expect(long).toBe(`${"a".repeat(179)}…`);
    expect(await excerptOf(docOf(para("a".repeat(180))))).toBe("a".repeat(180));
    expect((await excerptOf(docOf(para("a".repeat(181)))))?.length).toBe(180);
  });

  test("the cut never leaves half an emoji, and does not end in a space before the ellipsis", async () => {
    for (const lead of ["a".repeat(178), "a".repeat(177)]) {
      const cut = (await excerptOf(docOf(para(`${lead}😀😀😀`))))!;
      expect(cut.endsWith("…")).toBe(true);
      expect(cut.isWellFormed()).toBe(true);
    }
    const spaced = (await excerptOf(docOf(para(`${"a".repeat(178)} bbbbbbbb`))))!;
    expect(spaced).toBe(`${"a".repeat(178)}…`);
  });

  test("old HTML content loses its tags; unclosed or odd markup is harmless", async () => {
    expect(await excerptOf("<p>Merhaba <b>dünya</b></p><p>iki</p>")).toBe("Merhaba dünya iki");
    expect(await excerptOf("<p>açık etiket")).toBe("açık etiket");
  });

  test("plain text that is also valid JSON is kept as text", async () => {
    expect(await excerptOf("1984")).toBe("1984");
    expect(await excerptOf("null")).toBe("null");
  });

  test("an empty chapter gives an empty excerpt", async () => {
    expect(await excerptOf("")).toBe("");
    expect(await excerptOf(docOf())).toBe("");
  });

  test("Turkish text is passed through unchanged", async () => {
    expect(await excerptOf(docOf(para("İğdır'da şöyle çığlık ışığı")))).toBe("İğdır'da şöyle çığlık ışığı");
  });
});

describe("link previews: failures and kinds", () => {
  test("a book that does not exist, or a failing backend, has no preview", async () => {
    backend({}, {});
    expect(await bookForShare("nope")).toBeNull();
    expect(await chapterForShare("nope")).toBeNull();
    fetchQuery.mockRejectedValue(new Error("down"));
    expect(await bookForShare("b1")).toBeNull();
    expect(await chapterForShare("c1")).toBeNull();
  });

  test("a writing whose author cannot be looked up still gets a card, without the author", async () => {
    fetchQuery.mockImplementation(async (_ref, args) => {
      if (args.userId) throw new Error("gone");
      return book();
    });
    expect(await bookForShare("b1")).toMatchObject({ title: "Gizli Başlık", author: null, adult: false });
  });

  test("a missing description is null, and a missing kind is a book", async () => {
    backend({ b1: book({ description: undefined, kind: undefined }) }, {});
    const share = await bookForShare("b1");
    expect(share?.description).toBeNull();
    const asBook = share?.kind;
    backend({ b1: book({ kind: "book" }) }, {});
    expect((await bookForShare("b1"))?.kind).toBe(asBook);
  });

  test("adult is decided by 'adult' or 'smut' being exactly true; a false flag stays open", async () => {
    backend({ b1: book({ adult: false, smut: false }) }, {});
    expect((await bookForShare("b1"))?.adult).toBe(false);
    backend({ b1: book({ adult: false, smut: true }) }, {});
    expect((await bookForShare("b1"))?.adult).toBe(true);
  });

  test("a chapter of a private writing has no preview even when the chapter is published", async () => {
    backend({ b1: book({ visibility: "unlisted" }) }, { c1: chapter() });
    expect(await chapterForShare("c1")).toBeNull();
  });
});
