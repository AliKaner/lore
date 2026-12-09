/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

const doc = (...paras: string[]) =>
  JSON.stringify({ type: "doc", content: paras.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })) });

const chapters = (n: number) => Array.from({ length: n }, (_, i) => ({ title: `Bölüm ${i + 1}`, content: doc(`bir iki ${i}`) }));

async function setup() {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  return { t, authApi, owner };
}

const nothingExists = async (t: Awaited<ReturnType<typeof setup>>["t"]) => {
  expect(await t.run((ctx) => ctx.db.query("books").collect())).toEqual([]);
  expect(await t.run((ctx) => ctx.db.query("chapters").collect())).toEqual([]);
  expect(await t.run((ctx) => ctx.db.query("worlds").collect())).toEqual([]);
};

describe("who may import", () => {
  test("a signed-out visitor cannot, and nothing is written", async () => {
    const { t } = await setup();
    await expect(t.mutation(api.importBook.create, { title: "Roman", chapters: chapters(2) })).rejects.toThrow();
    await nothingExists(t);
  });

  test("the book is the importer's own, private, and nobody else can read it", async () => {
    const { t, authApi, owner } = await setup();
    const stranger = await signInAsNewUser(t, authApi);
    const bookId = await owner.t.mutation(api.importBook.create, { title: "Roman", chapters: chapters(3) });
    const row = await t.run((ctx) => ctx.db.get(bookId));
    expect(row).toMatchObject({ ownerId: owner.userId, visibility: "private" });
    expect(await owner.t.query(api.books.get, { bookId })).not.toBeNull();
    expect(await stranger.t.query(api.books.get, { bookId })).toBeNull();
    expect(await t.query(api.books.get, { bookId })).toBeNull();
    const rows = await t.run((ctx) => ctx.db.query("chapters").collect());
    for (const c of rows) {
      expect(await stranger.t.query(api.chapters.get, { chapterId: c._id })).toBeNull();
    }
  });
});

describe("what gets written", () => {
  test("chapters follow one another in the order given, all published and the importer's own", async () => {
    const { t, owner } = await setup();
    const input = chapters(6);
    const bookId = await owner.t.mutation(api.importBook.create, { title: "Roman", chapters: input });
    const rows = await t.run((ctx) => ctx.db.query("chapters").withIndex("by_book", (q) => q.eq("bookId", bookId)).collect());
    expect(rows).toHaveLength(6);
    const root = rows.filter((c) => c.parentChapterId === undefined);
    expect(root).toHaveLength(1);
    // Walk the chain from the root.
    const walked = [root[0]];
    for (;;) {
      const next = rows.filter((c) => c.parentChapterId === walked[walked.length - 1]._id);
      expect(next.length).toBeLessThanOrEqual(1);
      if (next.length === 0) break;
      walked.push(next[0]);
    }
    expect(walked.map((c) => c.title)).toEqual(input.map((c) => c.title));
    expect(walked.map((c) => c.content)).toEqual(input.map((c) => c.content));
    expect((await t.run((ctx) => ctx.db.get(bookId)))?.rootChapterId).toBe(root[0]._id);
    for (const c of rows) {
      expect(c).toMatchObject({ authorId: owner.userId, status: "published", isCanonical: true, order: 0, likeCount: 0, shareCount: 0 });
      expect(c.searchText).toContain("bir iki");
    }
    // The reader's walk down the line agrees.
    let parent = root[0]._id;
    const titles = [root[0].title];
    for (let i = 1; i < 6; i++) {
      const [child] = await owner.t.query(api.chapters.listChildren, { bookId, parentChapterId: parent });
      titles.push(child.title);
      parent = child._id;
    }
    expect(titles).toEqual(input.map((c) => c.title));
  });

  test("a book with one chapter has that chapter as its root", async () => {
    const { t, owner } = await setup();
    const bookId = await owner.t.mutation(api.importBook.create, { title: "Tek", chapters: chapters(1) });
    const rows = await t.run((ctx) => ctx.db.query("chapters").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0].parentChapterId).toBeUndefined();
    expect((await t.run((ctx) => ctx.db.get(bookId)))?.rootChapterId).toBe(rows[0]._id);
  });

  test("kind defaults to a book; kind, language and description are kept when given", async () => {
    const { t, owner } = await setup();
    const plain = await owner.t.mutation(api.importBook.create, { title: "A", chapters: chapters(1) });
    const given = await owner.t.mutation(api.importBook.create, { title: "B", description: "açıklama", kind: "poetry", language: "en", chapters: chapters(1) });
    expect(await t.run((ctx) => ctx.db.get(plain))).toMatchObject({ kind: "book" });
    expect(await t.run((ctx) => ctx.db.get(plain))).not.toHaveProperty("language");
    expect(await t.run((ctx) => ctx.db.get(given))).toMatchObject({ kind: "poetry", language: "en", description: "açıklama" });
  });

  test("the book gets the world named like it, once, and it is the importer's", async () => {
    const { t, owner } = await setup();
    const bookId = await owner.t.mutation(api.importBook.create, { title: "Roman", chapters: chapters(4) });
    const worlds = await t.run((ctx) => ctx.db.query("worlds").collect());
    expect(worlds).toHaveLength(1);
    expect(worlds[0]).toMatchObject({ title: "Roman", ownerId: owner.userId, autoForBookId: bookId });
    const links = await t.run((ctx) => ctx.db.query("bookWorlds").collect());
    expect(links.map((l) => [l.bookId, l.worldId])).toEqual([[bookId, worlds[0]._id]]);
  });

  test("the desk's numbers cover the whole import, and the last chapter counts as the last touched", async () => {
    const { t, owner } = await setup();
    const bookId = await owner.t.mutation(api.importBook.create, { title: "Roman", chapters: chapters(8) });
    const book = await t.run((ctx) => ctx.db.get(bookId));
    const rows = await t.run((ctx) => ctx.db.query("chapters").collect());
    expect(book?.chapterCount).toBe(8);
    expect(book?.wordCount).toBe(rows.reduce((sum, c) => sum + (c.words ?? 0), 0));
    expect(book?.wordCount).toBe(8 * 3);
    const last = rows.find((c) => !rows.some((o) => o.parentChapterId === c._id));
    expect(book?.lastEditedChapterId).toBe(last?._id);
    expect(book?.lastEditedAt).toBeTypeOf("number");
    for (const c of rows) expect(c.words).toBe(wordsOf(c.content));
  });

  test("text that is not editor JSON is kept as it came and its words are still counted", async () => {
    const { t, owner } = await setup();
    await owner.t.mutation(api.importBook.create, { title: "Düz", chapters: [{ title: "x", content: "<p>bir <b>iki</b> üç</p>" }] });
    const [row] = await t.run((ctx) => ctx.db.query("chapters").collect());
    expect(row.content).toBe("<p>bir <b>iki</b> üç</p>");
    expect(row.words).toBe(3);
    expect(row.searchText).toBe("bir iki üç");
  });

  test("brought in is not written today: no words for the goals, nothing announced to followers", async () => {
    const { t, authApi, owner } = await setup();
    const fan = await signInAsNewUser(t, authApi);
    await t.run((ctx) => ctx.db.insert("follows", { followerId: fan.userId, followeeId: owner.userId, createdAt: 0 }));
    await owner.t.mutation(api.importBook.create, { title: "Roman", chapters: chapters(5) });
    await t.finishAllScheduledFunctions(() => {});
    expect(await t.run((ctx) => ctx.db.query("dailyActivity").collect())).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("notifications").collect())).toEqual([]);
    const rows = await t.run((ctx) => ctx.db.query("chapters").collect());
    expect(rows.every((c) => c.announcedAt !== undefined)).toBe(true);
  });
});

const wordsOf = (content: string) => {
  const text: string[] = [];
  const walk = (n: { type?: string; text?: string; content?: unknown[] }) => {
    if (n.type === "text") text.push(n.text ?? "");
    (n.content as (typeof n)[] | undefined)?.forEach(walk);
    if (n.type === "paragraph") text.push(" ");
  };
  walk(JSON.parse(content));
  return text.join("").trim().split(/\s+/u).filter(Boolean).length;
};

describe("limits", () => {
  const ok = async (title: string, chs: { title: string; content: string }[], extra: { description?: string } = {}) => {
    const { t, owner } = await setup();
    return { t, owner, run: () => owner.t.mutation(api.importBook.create, { title, chapters: chs, ...extra }) };
  };

  test.each([
    ["title of 160 characters", "x".repeat(160), undefined, true],
    ["title of 161 characters", "x".repeat(161), undefined, false],
    ["description of 4000 characters", "T", "d".repeat(4000), true],
    ["description of 4001 characters", "T", "d".repeat(4001), false],
  ])("%s", async (_name, title, description, accepted) => {
    const { t, run } = await ok(title, chapters(1), { description });
    if (accepted) {
      await expect(run()).resolves.toBeTruthy();
    } else {
      await expect(run()).rejects.toThrow();
      await nothingExists(t);
    }
  });

  test("a chapter title of 200 characters is fine, 201 is not", async () => {
    const good = await ok("T", [{ title: "x".repeat(200), content: doc("a") }]);
    await expect(good.run()).resolves.toBeTruthy();
    const bad = await ok("T", [{ title: "x".repeat(201), content: doc("a") }]);
    await expect(bad.run()).rejects.toThrow();
    await nothingExists(bad.t);
  });

  test("a chapter of 900,000 characters is fine, one more is not, and a bad last chapter leaves nothing", async () => {
    const good = await ok("T", [{ title: "a", content: "x".repeat(900_000) }]);
    await expect(good.run()).resolves.toBeTruthy();
    const bad = await ok("T", [...chapters(3), { title: "b", content: "x".repeat(900_001) }]);
    await expect(bad.run()).rejects.toThrow();
    await nothingExists(bad.t);
  });

  test("200 chapters are the most; 201 is refused whole", async () => {
    const good = await ok("T", chapters(200));
    const id = await good.run();
    expect((await good.t.run((ctx) => ctx.db.get(id)))?.chapterCount).toBe(200);
    const bad = await ok("T", chapters(201));
    await expect(bad.run()).rejects.toThrow();
    await nothingExists(bad.t);
  });

  test("a manuscript of no chapters is refused", async () => {
    const bad = await ok("T", []);
    await expect(bad.run()).rejects.toThrow();
    await nothingExists(bad.t);
  });

  test("five million characters in all are fine, one more is refused and nothing is left behind", async () => {
    const body = (n: number) => ({ title: "c", content: "x".repeat(n) });
    const exact = [body(900_000), body(900_000), body(900_000), body(900_000), body(900_000), body(500_000)];
    const good = await ok("T", exact);
    await expect(good.run()).resolves.toBeTruthy();
    const over = await ok("T", [...exact.slice(0, 5), body(500_001)]);
    await expect(over.run()).rejects.toThrow();
    await nothingExists(over.t);
  });
});

describe("rate limit", () => {
  test("five new books are allowed in a row, the sixth is refused with nothing written", async () => {
    const { t, owner } = await setup();
    for (let i = 0; i < 5; i++) await owner.t.mutation(api.importBook.create, { title: `K${i}`, chapters: chapters(1) });
    await expect(owner.t.mutation(api.importBook.create, { title: "Fazla", chapters: chapters(1) })).rejects.toThrow();
    const books = await t.run((ctx) => ctx.db.query("books").collect());
    expect(books).toHaveLength(5);
    expect(books.some((b) => b.title === "Fazla")).toBe(false);
  });

  test("it is the same allowance as creating a book by hand", async () => {
    const { owner } = await setup();
    for (let i = 0; i < 3; i++) await owner.t.mutation(api.books.create, { title: `El ${i}`, visibility: "private" });
    for (let i = 0; i < 2; i++) await owner.t.mutation(api.importBook.create, { title: `İçe ${i}`, chapters: chapters(1) });
    await expect(owner.t.mutation(api.importBook.create, { title: "x", chapters: chapters(1) })).rejects.toThrow();
    await expect(owner.t.mutation(api.books.create, { title: "y", visibility: "private" })).rejects.toThrow();
  });

  test("one writer running out does not stop another", async () => {
    const { t, authApi, owner } = await setup();
    const other = await signInAsNewUser(t, authApi);
    for (let i = 0; i < 5; i++) await owner.t.mutation(api.importBook.create, { title: `K${i}`, chapters: chapters(1) });
    await expect(owner.t.mutation(api.importBook.create, { title: "x", chapters: chapters(1) })).rejects.toThrow();
    await expect(other.t.mutation(api.importBook.create, { title: "Benim", chapters: chapters(1) })).resolves.toBeTruthy();
  });
});
