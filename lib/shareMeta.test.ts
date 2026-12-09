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
