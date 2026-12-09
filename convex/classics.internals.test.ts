/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { authorHandle } from "./classics";
import * as classicsModule from "./classics";
import * as migrationsModule from "./migrations";
import * as importBookModule from "./importBook";
import * as replaceModule from "./replace";
import * as exportsModule from "./exports";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

type Setup = ReturnType<typeof setupTest>;
type T = Setup["t"];

const classic = (author: string, extra: Partial<{ year: string }> = {}) => ({
  author,
  source: "Test",
  sourceUrl: "https://example.test/x",
  license: "Kamu malı",
  ...extra,
});

const doc = (...paras: string[]) =>
  JSON.stringify({ type: "doc", content: paras.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })) });

const newClassic = (t: T, title: string, author: string, ownerId?: Id<"users">) =>
  t.mutation(internal.classics.createBook, {
    ownerId,
    title,
    kind: "book",
    language: "tr",
    classic: classic(author),
  });

async function usernameOf(t: T, userId: Id<"users">) {
  return await t.run((ctx) => ctx.runQuery(components.authUsername.public.getUsername, { userId }));
}

async function accountOf(t: T, author: string) {
  return await t.run((ctx) => ctx.db.query("users").withIndex("by_classic_author", (q) => q.eq("classicAuthor", author)).collect());
}

const chaptersOf = (t: T, bookId: Id<"books">) =>
  t.run((ctx) => ctx.db.query("chapters").withIndex("by_book", (q) => q.eq("bookId", bookId)).collect());

// Chapters in reading order: each continues the one before.
async function addChain(t: T, bookId: Id<"books">, n: number) {
  const ids: Id<"chapters">[] = [];
  for (let i = 0; i < n; i++) {
    ids.push(
      await t.mutation(internal.classics.addChapter, {
        bookId,
        parentChapterId: ids[i - 1],
        title: `Bölüm ${i + 1}`,
        content: doc(`söz ${i} bir iki`),
      }),
    );
  }
  return ids;
}

describe("authorHandle", () => {
  test.each([
    ["Sabahattin Ali", "sabahattinali"],
    ["Ömer Seyfettin", "omerseyfettin"],
    ["İlhan Berk", "ilhanberk"],
    ["Işık Çağlar", "isikcaglar"],
    ["Émile Zola", "emilezola"],
    ["Jane Austen", "janeausten"],
    ["Mark-Twain 2", "marktwain2"],
    ["", "yazar"],
    ["  ---  ", "yazar"],
    ["日本語", "yazar"],
  ])("%s -> %s", (name, handle) => {
    expect(authorHandle(name)).toBe(handle);
  });

  test("never longer than thirty characters and always plain letters and digits", () => {
    const handle = authorHandle("Çok Uzun Bir Yazar Adı ".repeat(10));
    expect(handle.length).toBe(30);
    expect(handle).toMatch(/^[a-z0-9]+$/u);
  });
});

describe("the public surface", () => {
  test("only the shelf is public; every importer and maintenance function is internal", () => {
    type Fn = { isPublic?: boolean; isInternal?: boolean };
    const kind = (mod: Record<string, unknown>, name: string) => {
      const fn = mod[name] as Fn;
      return fn.isPublic ? "public" : fn.isInternal ? "internal" : "other";
    };
    const classicsModule_ = classicsModule as unknown as Record<string, unknown>;
    expect(kind(classicsModule_, "list")).toBe("public");
    for (const name of [
      "createBook", "addChapter", "importWikisource", "importStandardEbooks", "setCover",
      "attachCover", "moveToAuthor", "moveAllToAuthors", "allClassicIds", "removeBook",
    ]) {
      expect([name, kind(classicsModule_, name)]).toEqual([name, "internal"]);
    }
    const migrations = migrationsModule as unknown as Record<string, unknown>;
    for (const name of ["backfillDeskStats", "backfillBookWorlds", "backfillUsernames", "backfillBookKinds", "backfillSearchText", "backfillUploads"]) {
      expect([name, kind(migrations, name)]).toEqual([name, "internal"]);
    }
    expect(kind(importBookModule as unknown as Record<string, unknown>, "create")).toBe("public");
    expect(kind(replaceModule as unknown as Record<string, unknown>, "apply")).toBe("public");
    expect(kind(exportsModule as unknown as Record<string, unknown>, "bookForExport")).toBe("public");
  });
});

describe("createBook", () => {
  test("a classic is public, credited to an account that stands for its author, with a plain username", async () => {
    const { t } = setupTest(modules);
    const bookId = await t.mutation(internal.classics.createBook, {
      title: "Kaşağı",
      description: "Bir hikâye",
      kind: "story",
      language: "tr",
      classic: classic("Ömer Seyfettin", { year: "1919" }),
    });
    const book = await t.run((ctx) => ctx.db.get(bookId));
    const [account, ...rest] = await accountOf(t, "Ömer Seyfettin");
    expect(rest).toEqual([]);
    expect(book).toMatchObject({
      title: "Kaşağı",
      description: "Bir hikâye",
      kind: "story",
      language: "tr",
      visibility: "public",
      ownerId: account._id,
      likeCount: 0,
      shareCount: 0,
      classic: { author: "Ömer Seyfettin", year: "1919" },
    });
    expect(book?.rootChapterId).toBeUndefined();
    expect(await usernameOf(t, account._id)).toBe("omerseyfettin");
    expect(account).toMatchObject({ xp: 0, level: 1 });
  });

  test("books of one author share one account; another author gets another", async () => {
    const { t } = setupTest(modules);
    const a = await newClassic(t, "Bir", "Sabahattin Ali");
    const b = await newClassic(t, "İki", "Sabahattin Ali");
    const c = await newClassic(t, "Bir", "Ömer Seyfettin");
    const owners = await t.run(async (ctx) => [(await ctx.db.get(a))!.ownerId, (await ctx.db.get(b))!.ownerId, (await ctx.db.get(c))!.ownerId]);
    expect(owners[0]).toBe(owners[1]);
    expect(owners[2]).not.toBe(owners[0]);
    expect(await t.run((ctx) => ctx.db.query("users").collect())).toHaveLength(2);
  });

  test("the same title by the same author is refused and nothing is added", async () => {
    const { t } = setupTest(modules);
    await newClassic(t, "Kuyucaklı Yusuf", "Sabahattin Ali");
    await expect(newClassic(t, "Kuyucaklı Yusuf", "Sabahattin Ali")).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("books").collect())).toHaveLength(1);
    // Another author may use the same title.
    await expect(newClassic(t, "Kuyucaklı Yusuf", "Başka Yazar")).resolves.toBeTruthy();
  });

  test("a username already taken pushes the author's account to the next free one", async () => {
    const { t, authApi } = setupTest(modules);
    const squatter = await signInAsNewUser(t, authApi);
    await t.run((ctx) => ctx.runMutation(components.authUsername.public.setUsername, { userId: squatter.userId, username: "sabahattinali" }));
    const bookId = await newClassic(t, "Bir", "Sabahattin Ali");
    const owner = (await t.run((ctx) => ctx.db.get(bookId)))!.ownerId;
    expect(owner).not.toBe(squatter.userId);
    expect(await usernameOf(t, owner)).toBe("sabahattinali2");
  });

  test("an explicit owner keeps the book and makes no author account", async () => {
    const { t, authApi } = setupTest(modules);
    const me = await signInAsNewUser(t, authApi);
    const bookId = await newClassic(t, "Bir", "Sabahattin Ali", me.userId);
    expect((await t.run((ctx) => ctx.db.get(bookId)))?.ownerId).toBe(me.userId);
    expect(await accountOf(t, "Sabahattin Ali")).toEqual([]);
  });
});

describe("addChapter", () => {
  test("the first chapter becomes the root, later ones continue the line and are the author's own", async () => {
    const { t } = setupTest(modules);
    const bookId = await newClassic(t, "Roman", "Sabahattin Ali");
    const [first, second, third] = await addChain(t, bookId, 3);
    const book = await t.run((ctx) => ctx.db.get(bookId));
    expect(book?.rootChapterId).toBe(first);
    const rows = await chaptersOf(t, bookId);
    expect(rows).toHaveLength(3);
    const byId = new Map(rows.map((c) => [c._id, c]));
    expect(byId.get(first)?.parentChapterId).toBeUndefined();
    expect(byId.get(second)?.parentChapterId).toBe(first);
    expect(byId.get(third)?.parentChapterId).toBe(second);
    for (const c of rows) {
      expect(c).toMatchObject({ authorId: book!.ownerId, status: "published", isCanonical: true, order: 0, likeCount: 0 });
      expect(c.searchText).toContain("söz");
      expect(c.words).toBe(4);
    }
  });

  test("the desk numbers of the book follow the chapters", async () => {
    const { t } = setupTest(modules);
    const bookId = await newClassic(t, "Roman", "Sabahattin Ali");
    const ids = await addChain(t, bookId, 4);
    const book = await t.run((ctx) => ctx.db.get(bookId));
    expect(book).toMatchObject({ chapterCount: 4, wordCount: 16, lastEditedChapterId: ids[3] });
  });

  test("a chapter for a book that does not exist is refused", async () => {
    const { t } = setupTest(modules);
    const bookId = await newClassic(t, "Roman", "Sabahattin Ali");
    await t.run((ctx) => ctx.db.delete(bookId));
    await expect(t.mutation(internal.classics.addChapter, { bookId, title: "x", content: doc("x") })).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("chapters").collect())).toEqual([]);
  });
});

describe("the shelf", () => {
  test("anyone, signed out too, sees public classics that have text, and only those", async () => {
    const { t, authApi } = setupTest(modules);
    const writer = await signInAsNewUser(t, authApi);
    const shown = await newClassic(t, "Görünen", "Sabahattin Ali");
    await addChain(t, shown, 3);
    await newClassic(t, "Metinsiz", "Sabahattin Ali");
    const hidden = await newClassic(t, "Gizli", "Ömer Seyfettin");
    await addChain(t, hidden, 1);
    await t.run((ctx) => ctx.db.patch(hidden, { visibility: "private" }));
    const own = await writer.t.mutation(api.books.create, { title: "Benim", visibility: "public" });
    await writer.t.mutation(api.chapters.create, { bookId: own, title: "x", content: doc("a"), status: "published" });

    for (const viewer of [t, writer.t]) {
      const shelf = await viewer.query(api.classics.list, {});
      expect(shelf.map((b) => b.title)).toEqual(["Görünen"]);
      expect(shelf[0]).toMatchObject({
        _id: shown,
        description: null,
        coverStorageId: null,
        language: "tr",
        author: "Sabahattin Ali",
        year: null,
        kind: "book",
        chapters: 3,
        words: 12,
      });
      expect(shelf[0].rootChapterId).toBeDefined();
      expect(shelf[0]).not.toHaveProperty("ownerId");
    }
  });

  test("allClassicIds lists the classics and nothing else", async () => {
    const { t, authApi } = setupTest(modules);
    const writer = await signInAsNewUser(t, authApi);
    const a = await newClassic(t, "A", "Yazar Bir");
    const b = await newClassic(t, "B", "Yazar İki");
    await writer.t.mutation(api.books.create, { title: "Kullanıcı kitabı", visibility: "public" });
    expect((await t.query(internal.classics.allClassicIds, {})).sort()).toEqual([a, b].sort());
  });
});

describe("covers", () => {
  const store = (t: T, body = "png") => t.run((ctx) => ctx.storage.store(new Blob([body], { type: "image/png" })));

  afterEach(() => vi.unstubAllGlobals());

  test("attachCover gives the book the picture with its credit and the author's account owns the file", async () => {
    const { t } = setupTest(modules);
    const bookId = await newClassic(t, "Roman", "Sabahattin Ali");
    const storageId = await store(t);
    await t.mutation(internal.classics.attachCover, { bookId, storageId, credit: "Wikimedia" });
    const book = await t.run((ctx) => ctx.db.get(bookId));
    expect(book?.coverStorageId).toBe(storageId);
    expect(book?.classic?.coverCredit).toBe("Wikimedia");
    const rows = await t.run((ctx) => ctx.db.query("uploads").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ storageId, userId: book!.ownerId, claimed: true });
  });

  test("a new cover replaces the old one and the old file is deleted", async () => {
    const { t } = setupTest(modules);
    const bookId = await newClassic(t, "Roman", "Sabahattin Ali");
    const first = await store(t, "one");
    const second = await store(t, "two");
    await t.mutation(internal.classics.attachCover, { bookId, storageId: first, credit: "A" });
    await t.mutation(internal.classics.attachCover, { bookId, storageId: second, credit: "B" });
    const after = await t.run(async (ctx) => ({
      book: await ctx.db.get(bookId),
      firstFile: await ctx.db.system.get("_storage", first),
      secondFile: await ctx.db.system.get("_storage", second),
      rows: await ctx.db.query("uploads").collect(),
    }));
    expect(after.book).toMatchObject({ coverStorageId: second, classic: { coverCredit: "B" } });
    expect(after.firstFile).toBeNull();
    expect(after.secondFile).not.toBeNull();
    expect(after.rows.map((r) => r.storageId)).toEqual([second]);
  });

  test("attaching the same file again keeps it", async () => {
    const { t } = setupTest(modules);
    const bookId = await newClassic(t, "Roman", "Sabahattin Ali");
    const file = await store(t);
    await t.mutation(internal.classics.attachCover, { bookId, storageId: file, credit: "A" });
    await t.mutation(internal.classics.attachCover, { bookId, storageId: file, credit: "B" });
    expect(await t.run((ctx) => ctx.db.system.get("_storage", file))).not.toBeNull();
    expect((await t.run((ctx) => ctx.db.get(bookId)))?.classic?.coverCredit).toBe("B");
  });

  test("an old cover that someone else's upload row claims is left alone", async () => {
    const { t, authApi } = setupTest(modules);
    const other = await signInAsNewUser(t, authApi);
    const bookId = await newClassic(t, "Roman", "Sabahattin Ali");
    const old = await store(t, "old");
    await t.run(async (ctx) => {
      await ctx.db.insert("uploads", { storageId: old, userId: other.userId, createdAt: 0, claimed: true });
      await ctx.db.patch(bookId, { coverStorageId: old });
    });
    await t.mutation(internal.classics.attachCover, { bookId, storageId: await store(t, "new"), credit: "A" });
    expect(await t.run((ctx) => ctx.db.system.get("_storage", old))).not.toBeNull();
  });

  test("a book that is not a classic cannot be given a cover", async () => {
    const { t, authApi } = setupTest(modules);
    const writer = await signInAsNewUser(t, authApi);
    const bookId = await writer.t.mutation(api.books.create, { title: "Benim", visibility: "public" });
    await expect(t.mutation(internal.classics.attachCover, { bookId, storageId: await store(t), credit: "x" })).rejects.toThrow();
    expect((await t.run((ctx) => ctx.db.get(bookId)))?.coverStorageId).toBeUndefined();
  });

  test("setCover downloads an image, stores it and attaches it", async () => {
    const { t } = setupTest(modules);
    const bookId = await newClassic(t, "Roman", "Sabahattin Ali");
    const fetchMock = vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "image/jpeg; charset=binary" } }));
    vi.stubGlobal("fetch", fetchMock);
    const storageId = await t.action(internal.classics.setCover, { bookId, imageUrl: "https://example.test/c.jpg", credit: "Müze" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]).toEqual(["https://example.test/c.jpg", expect.objectContaining({ headers: expect.objectContaining({ "User-Agent": expect.any(String) }) })]);
    const book = await t.run((ctx) => ctx.db.get(bookId));
    expect(book).toMatchObject({ coverStorageId: storageId, classic: { coverCredit: "Müze" } });
    const meta = await t.run((ctx) => ctx.db.system.get("_storage", storageId));
    expect(meta).toMatchObject({ contentType: "image/jpeg", size: 3 });
  });

  test.each([
    ["an error status", () => new Response("no", { status: 404 })],
    ["something that is not an image", () => new Response("<html>", { status: 200, headers: { "content-type": "text/html" } })],
    ["no content type at all", () => new Response(new Uint8Array([1]), { status: 200 })],
  ])("setCover refuses %s and stores nothing", async (_name, respond) => {
    const { t } = setupTest(modules);
    const bookId = await newClassic(t, "Roman", "Sabahattin Ali");
    vi.stubGlobal("fetch", vi.fn(async () => respond()));
    await expect(t.action(internal.classics.setCover, { bookId, imageUrl: "https://example.test/c", credit: "x" })).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.system.query("_storage").collect())).toEqual([]);
    expect((await t.run((ctx) => ctx.db.get(bookId)))?.coverStorageId).toBeUndefined();
  });
});

describe("moving a classic to its author", () => {
  async function imported(chapterCount: number) {
    const w = setupTest(modules);
    const importer = await signInAsNewUser(w.t, w.authApi);
    const guest = await signInAsNewUser(w.t, w.authApi);
    const bookId = await newClassic(w.t, "Roman", "Sabahattin Ali", importer.userId);
    const ids = await addChain(w.t, bookId, chapterCount);
    const branch = await w.t.run((ctx) =>
      ctx.db.insert("chapters", {
        bookId,
        parentChapterId: ids[0],
        authorId: guest.userId,
        title: "Dal",
        content: doc("misafir"),
        order: 1,
        isCanonical: false,
        status: "published",
        updatedAt: 0,
        likeCount: 0,
        shareCount: 0,
        createdAt: 0,
      }),
    );
    return { ...w, importer, guest, bookId, ids, branch };
  }

  test("chapters move in batches of eight and the book follows only when the last one has", async () => {
    const w = await imported(10);
    const first = await w.t.mutation(internal.classics.moveToAuthor, { bookId: w.bookId });
    expect(first).toEqual({ moved: 8, done: false });
    // Not finished: the book is still the importer's, and the move can be resumed.
    expect((await w.t.run((ctx) => ctx.db.get(w.bookId)))?.ownerId).toBe(w.importer.userId);
    const second = await w.t.mutation(internal.classics.moveToAuthor, { bookId: w.bookId });
    expect(second).toEqual({ moved: 2, done: true });

    const [account] = await accountOf(w.t, "Sabahattin Ali");
    const book = await w.t.run((ctx) => ctx.db.get(w.bookId));
    expect(book?.ownerId).toBe(account._id);
    const rows = await chaptersOf(w.t, w.bookId);
    expect(rows.filter((c) => c.authorId === account._id)).toHaveLength(10);
    // The guest's own branch stays theirs.
    expect(rows.find((c) => c._id === w.branch)?.authorId).toBe(w.guest.userId);
    expect(rows.some((c) => c.authorId === w.importer.userId)).toBe(false);
  });

  test("a book already with its author's account is left as it is", async () => {
    const w = await imported(3);
    await w.t.mutation(internal.classics.moveToAuthor, { bookId: w.bookId });
    const before = await chaptersOf(w.t, w.bookId);
    expect(await w.t.mutation(internal.classics.moveToAuthor, { bookId: w.bookId })).toEqual({ moved: 0, done: true });
    expect(await chaptersOf(w.t, w.bookId)).toEqual(before);
  });

  test("the cover file goes along to the author's account", async () => {
    const w = await imported(2);
    const file = await w.t.run((ctx) => ctx.storage.store(new Blob(["x"], { type: "image/png" })));
    await w.t.mutation(internal.classics.attachCover, { bookId: w.bookId, storageId: file, credit: "A" });
    expect((await w.t.run((ctx) => ctx.db.query("uploads").collect()))[0].userId).toBe(w.importer.userId);
    await w.t.mutation(internal.classics.moveToAuthor, { bookId: w.bookId });
    const [account] = await accountOf(w.t, "Sabahattin Ali");
    expect((await w.t.run((ctx) => ctx.db.query("uploads").collect()))[0].userId).toBe(account._id);
  });

  test("a book that is not a classic is never moved", async () => {
    const w = setupTest(modules);
    const writer = await signInAsNewUser(w.t, w.authApi);
    const bookId = await writer.t.mutation(api.books.create, { title: "Benim", visibility: "public" });
    await expect(w.t.mutation(internal.classics.moveToAuthor, { bookId })).rejects.toThrow();
    expect((await w.t.run((ctx) => ctx.db.get(bookId)))?.ownerId).toBe(writer.userId);
  });

  describe("every classic at once", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    test("each book ends with its author, whatever the number of rounds it took", async () => {
      const w = setupTest(modules);
      const importer = await signInAsNewUser(w.t, w.authApi);
      const big = await newClassic(w.t, "Uzun", "Yazar Bir", importer.userId);
      await addChain(w.t, big, 17);
      const small = await newClassic(w.t, "Kısa", "Yazar İki", importer.userId);
      await addChain(w.t, small, 2);
      const already = await newClassic(w.t, "Zaten", "Yazar Üç");
      await addChain(w.t, already, 1);

      const run = w.t.action(internal.classics.moveAllToAuthors, {});
      let settled = false;
      void run.finally(() => (settled = true));
      while (!settled) await vi.advanceTimersByTimeAsync(5000);
      const report = await run;

      expect(report).toHaveLength(3);
      const totals = new Map(report.map((line) => line.split(": ")).map(([id, n]) => [id, Number(n)]));
      expect(totals.get(big)).toBe(17);
      expect(totals.get(small)).toBe(2);
      expect(totals.get(already)).toBe(0);
      for (const [bookId, author] of [[big, "Yazar Bir"], [small, "Yazar İki"], [already, "Yazar Üç"]] as const) {
        const [account] = await accountOf(w.t, author);
        expect((await w.t.run((ctx) => ctx.db.get(bookId)))?.ownerId).toBe(account._id);
        expect((await chaptersOf(w.t, bookId)).every((c) => c.authorId === account._id)).toBe(true);
      }
    });
  });
});

describe("removeBook", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  test("the classic and everything on it go, other books stay", async () => {
    const { t, authApi } = setupTest(modules);
    const reader = await signInAsNewUser(t, authApi);
    const gone = await newClassic(t, "Gidecek", "Yazar Bir");
    const [root] = await addChain(t, gone, 3);
    const kept = await newClassic(t, "Kalacak", "Yazar Bir");
    await addChain(t, kept, 2);
    await t.run((ctx) => ctx.db.insert("likes", { userId: reader.userId, targetType: "chapter", targetId: root, createdAt: 0 }));

    await t.mutation(internal.classics.removeBook, { bookId: gone });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(await t.run((ctx) => ctx.db.get(gone))).toBeNull();
    expect(await chaptersOf(t, gone)).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("likes").collect())).toEqual([]);
    expect(await chaptersOf(t, kept)).toHaveLength(2);
    expect((await t.query(api.classics.list, {})).map((b) => b.title)).toEqual(["Kalacak"]);
  });

  test("a writer's own book is not a classic and cannot be removed this way", async () => {
    const { t, authApi } = setupTest(modules);
    const writer = await signInAsNewUser(t, authApi);
    const bookId = await writer.t.mutation(api.books.create, { title: "Benim", visibility: "public" });
    await expect(t.mutation(internal.classics.removeBook, { bookId })).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.get(bookId))).not.toBeNull();
  });

  test("it can be imported again afterwards", async () => {
    const { t } = setupTest(modules);
    const first = await newClassic(t, "Roman", "Yazar Bir");
    await t.mutation(internal.classics.removeBook, { bookId: first });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    await expect(newClassic(t, "Roman", "Yazar Bir")).resolves.toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// The importers, with the open libraries stubbed out.

const wikiPage = (title: string, author: string, year: string | null, ...paragraphs: string[]) =>
  `<div id="headerContainer"><div><div><div><div><b><span id="header&#95;title&#95;text">${title}</span></b>${
    year ? `&#160;(${year})&#160;` : ""
  }<br /><a><span id="header&#95;author&#95;text" class="vcard"><span class="fn">${author}</span></span></a></div></div></div></div></div>${paragraphs
    .map((p) => `<p>${p}</p>`)
    .join("")}<div class="licenseContainer"><p>Lisans</p></div>`;

type WikiReply = { html: string } | { missing: true } | { status: number; retryAfter?: string };

function stubWikisource(pages: Record<string, WikiReply | WikiReply[]>) {
  const queues = new Map(Object.entries(pages).map(([k, v]) => [k, Array.isArray(v) ? [...v] : [v]]));
  const calls: { url: URL; init: RequestInit | undefined }[] = [];
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    calls.push({ url, init });
    const page = url.searchParams.get("page") ?? "";
    const queue = queues.get(page);
    const reply = queue && (queue.length > 1 ? queue.shift()! : queue[0]);
    if (!reply) return new Response("not found", { status: 404 });
    if ("status" in reply) {
      const headers: Record<string, string> = reply.retryAfter ? { "retry-after": reply.retryAfter } : {};
      return new Response("busy", { status: reply.status, headers });
    }
    if ("missing" in reply) return new Response(JSON.stringify({ error: { info: "yok" } }), { status: 200 });
    return new Response(JSON.stringify({ parse: { text: { "*": reply.html } } }), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return { fetchMock, calls };
}

// Lets the actions' polite pauses pass without waiting for them.
async function drive<R>(promise: Promise<R>) {
  let settled = false;
  const guarded = promise.finally(() => (settled = true));
  guarded.catch(() => undefined);
  while (!settled) await vi.advanceTimersByTimeAsync(10_000);
  return guarded;
}

const sentence = (n: number) => Array.from({ length: n }, (_, i) => `kelime${i}`).join(" ");

describe("importWikisource", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  test("a long page is cut into parts that continue one another, under the author's account", async () => {
    const { t } = setupTest(modules);
    const paras = Array.from({ length: 5 }, () => sentence(40));
    const { calls } = stubWikisource({ "Roman Sayfası": { html: wikiPage("Roman", "Ömer Seyfettin", "1920", ...paras) } });
    const result = await drive(
      t.action(internal.classics.importWikisource, { author: "Ömer Seyfettin", pages: ["Roman Sayfası"], kind: "book", splitWords: 100, description: "açıklama" }),
    );
    expect(result).toMatchObject({ chapters: 2, skipped: [] });
    const book = await t.run((ctx) => ctx.db.get(result.bookId));
    const [account] = await accountOf(t, "Ömer Seyfettin");
    expect(book).toMatchObject({
      title: "Roman",
      description: "açıklama",
      kind: "book",
      language: "tr",
      visibility: "public",
      ownerId: account._id,
      classic: { author: "Ömer Seyfettin", year: "1920", source: "Vikikaynak" },
    });
    expect(book?.classic?.sourceUrl).toBe("https://tr.wikisource.org/wiki/Roman_Sayfas%C4%B1");
    const rows = await chaptersOf(t, result.bookId);
    const root = rows.find((c) => c.parentChapterId === undefined)!;
    const next = rows.find((c) => c.parentChapterId === root._id)!;
    expect([root.title, next.title]).toEqual(["Bölüm 1", "Bölüm 2"]);
    expect(book?.rootChapterId).toBe(root._id);
    expect(root.words! + next.words!).toBe(200);
    expect(root.words!).toBe(120);
    // The api URL asks for the page by name, politely.
    expect(calls).toHaveLength(1);
    expect(calls[0].url.searchParams.get("page")).toBe("Roman Sayfası");
    expect(JSON.stringify(calls[0].init?.headers)).toContain("User-Agent");
    expect((await t.query(api.classics.list, {})).map((b) => b.title)).toEqual(["Roman"]);
  });

  test("a short page stays one chapter named after the page, and its text is unchanged", async () => {
    const { t } = setupTest(modules);
    stubWikisource({ Kaşağı: { html: wikiPage("Kaşağı", "Ömer Seyfettin", "1919", "Bir <i>sisli</i> sabah.", "İkinci.") } });
    const result = await drive(t.action(internal.classics.importWikisource, { author: "Ömer Seyfettin", pages: ["Kaşağı"], kind: "story" }));
    expect(result.chapters).toBe(1);
    const [chapter] = await chaptersOf(t, result.bookId);
    expect(chapter.title).toBe("Kaşağı");
    expect(JSON.parse(chapter.content)).toEqual({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Bir " }, { type: "text", text: "sisli", marks: [{ type: "italic" }] }, { type: "text", text: " sabah." }] },
        { type: "paragraph", content: [{ type: "text", text: "İkinci." }] },
      ],
    });
    expect((await t.run((ctx) => ctx.db.get(result.bookId)))?.title).toBe("Kaşağı");
  });

  test("several pages are the chapters of one collection; pages by someone else or without text are left out and named", async () => {
    const { t } = setupTest(modules);
    stubWikisource({
      "Koleksiyon/Birinci": { html: wikiPage("Koleksiyon", "Ömer Seyfettin", "1910", "Birinci metin.") },
      "Koleksiyon/İkinci": { html: wikiPage("İkinci", "Ömer Seyfettin", "1911", "İkinci metin.") },
      Yabancı: { html: wikiPage("Yabancı", "Başka Biri", "1900", "Yanlış kişinin metni.") },
      Boş: { html: wikiPage("Boş", "Ömer Seyfettin", "1900") },
      Yok: { missing: true },
      Hata: { status: 500 },
    });
    const result = await drive(
      t.action(internal.classics.importWikisource, {
        author: "Ömer Seyfettin",
        title: "Hikâyeler",
        kind: "book",
        pages: ["Koleksiyon/Birinci", "Koleksiyon/İkinci", "Yabancı", "Boş", "Yok", "Hata"],
      }),
    );
    expect(result.chapters).toBe(2);
    expect(result.skipped.map((s) => s.split(":")[0])).toEqual(["Yabancı", "Boş", "Yok", "Hata"]);
    const book = await t.run((ctx) => ctx.db.get(result.bookId));
    expect(book?.title).toBe("Hikâyeler");
    // Several works have no single year.
    expect(book?.classic?.year).toBeUndefined();
    const rows = await chaptersOf(t, result.bookId);
    const root = rows.find((c) => c.parentChapterId === undefined)!;
    const second = rows.find((c) => c.parentChapterId === root._id)!;
    expect([root.title, second.title]).toEqual(["Birinci", "İkinci"]);
    expect(rows.some((c) => c.content.includes("Yanlış kişinin"))).toBe(false);
  });

  test("a library that says 'too many requests' is waited for, then asked again", async () => {
    const { t } = setupTest(modules);
    const { fetchMock } = stubWikisource({
      Sayfa: [{ status: 429, retryAfter: "2" }, { status: 429 }, { html: wikiPage("Sayfa", "Yazar Bir", null, "Metin.") }],
    });
    const result = await drive(t.action(internal.classics.importWikisource, { author: "Yazar Bir", pages: ["Sayfa"], kind: "story" }));
    expect(result.chapters).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  test("a library that never stops saying it gives up after a few tries, and no book is made", async () => {
    const { t } = setupTest(modules);
    const { fetchMock } = stubWikisource({ Sayfa: { status: 429, retryAfter: "1" } });
    await expect(drive(t.action(internal.classics.importWikisource, { author: "Yazar Bir", pages: ["Sayfa"], kind: "story" }))).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(await t.run((ctx) => ctx.db.query("books").collect())).toEqual([]);
  });

  test("when no page can be taken the import fails before anything is created", async () => {
    const { t } = setupTest(modules);
    stubWikisource({ A: { html: wikiPage("A", "Başka Biri", null, "x") }, B: { missing: true } });
    await expect(drive(t.action(internal.classics.importWikisource, { author: "Yazar Bir", pages: ["A", "B"], kind: "story" }))).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("books").collect())).toEqual([]);
    expect(await accountOf(t, "Yazar Bir")).toEqual([]);
  });

  test("importing the same work twice fails the second time and leaves the first untouched", async () => {
    const { t } = setupTest(modules);
    stubWikisource({ Kaşağı: { html: wikiPage("Kaşağı", "Yazar Bir", null, "Metin.") } });
    const first = await drive(t.action(internal.classics.importWikisource, { author: "Yazar Bir", pages: ["Kaşağı"], kind: "story" }));
    await expect(drive(t.action(internal.classics.importWikisource, { author: "Yazar Bir", pages: ["Kaşağı"], kind: "story" }))).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("books").collect())).toHaveLength(1);
    expect(await chaptersOf(t, first.bookId)).toHaveLength(1);
  });

  test("a named owner gets the book instead of the author's account; an unknown one stops it before any request", async () => {
    const { t, authApi } = setupTest(modules);
    const me = await signInAsNewUser(t, authApi);
    await t.run((ctx) => ctx.runMutation(components.authUsername.public.setUsername, { userId: me.userId, username: "ben" }));
    const { fetchMock } = stubWikisource({ Sayfa: { html: wikiPage("Sayfa", "Yazar Bir", null, "Metin.") } });

    await expect(drive(t.action(internal.classics.importWikisource, { owner: "yok-boyle-biri", author: "Yazar Bir", pages: ["Sayfa"], kind: "story" }))).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();

    const result = await drive(t.action(internal.classics.importWikisource, { owner: "ben", author: "Yazar Bir", pages: ["Sayfa"], kind: "story" }));
    expect((await t.run((ctx) => ctx.db.get(result.bookId)))?.ownerId).toBe(me.userId);
    expect((await chaptersOf(t, result.bookId))[0].authorId).toBe(me.userId);
    expect(await accountOf(t, "Yazar Bir")).toEqual([]);
  });

  test("poetry keeps its line breaks inside the stanza", async () => {
    const { t } = setupTest(modules);
    stubWikisource({ Şiir: { html: wikiPage("Şiir", "Yazar Bir", null, "bir<br/>iki<br/>üç") } });
    const result = await drive(t.action(internal.classics.importWikisource, { author: "Yazar Bir", pages: ["Şiir"], kind: "poetry", poetry: true }));
    const [chapter] = await chaptersOf(t, result.bookId);
    const paragraph = JSON.parse(chapter.content).content[0].content as { type: string }[];
    expect(paragraph.map((n) => n.type)).toEqual(["text", "hardBreak", "text", "hardBreak", "text"]);
  });
});

describe("importStandardEbooks", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const BASE = "https://raw.githubusercontent.com/standardebooks";
  const chapterXhtml = (title: string, ...paras: string[]) =>
    `<html><head><title>${title}</title></head><body><section>${paras.map((p) => `<p>${p}</p>`).join("")}</section></body></html>`;

  function stubRepo(repo: string, files: Record<string, string | number>) {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const path = url.replace(`${BASE}/${repo}/master/src/epub/`, "");
      const body = files[path];
      if (body === undefined) return new Response("no", { status: 404 });
      if (typeof body === "number") return new Response("err", { status: body });
      return new Response(body, { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  const toc = (...names: string[]) => names.map((n) => `<a href="text/${n}.xhtml">x</a>`).join("");

  test("one chapter per file of the contents, in order, with roman titles named and empty ones left out", async () => {
    const { t } = setupTest(modules);
    const repo = "jane-austen_pride-and-prejudice";
    stubRepo(repo, {
      "toc.xhtml": toc("titlepage", "chapter-1", "chapter-2", "chapter-3", "colophon"),
      "text/chapter-1.xhtml": chapterXhtml("I", "It is a truth <i>universally</i> acknowledged."),
      "text/chapter-2.xhtml": chapterXhtml("II", "<br/>"),
      "text/chapter-3.xhtml": chapterXhtml("The End", "Fin."),
    });
    const result = await drive(
      t.action(internal.classics.importStandardEbooks, { repo, title: "Pride and Prejudice", author: "Jane Austen", year: "1813" }),
    );
    expect(result.chapters).toBe(2);
    const book = await t.run((ctx) => ctx.db.get(result.bookId));
    expect(book).toMatchObject({
      title: "Pride and Prejudice",
      kind: "book",
      language: "en",
      visibility: "public",
      classic: { author: "Jane Austen", year: "1813", source: "Standard Ebooks", sourceUrl: "https://standardebooks.org/ebooks/jane-austen/pride-and-prejudice" },
    });
    const [account] = await accountOf(t, "Jane Austen");
    expect(book?.ownerId).toBe(account._id);
    expect(await usernameOf(t, account._id)).toBe("janeausten");
    const rows = await chaptersOf(t, result.bookId);
    const root = rows.find((c) => c.parentChapterId === undefined)!;
    const next = rows.find((c) => c.parentChapterId === root._id)!;
    expect([root.title, next.title]).toEqual(["Chapter I", "The End"]);
    expect(book?.rootChapterId).toBe(root._id);
    expect(root.content).toContain("universally");
  });

  test("an empty contents page fails before anything is created", async () => {
    const { t } = setupTest(modules);
    stubRepo("a_b", { "toc.xhtml": toc("titlepage", "colophon") });
    await expect(drive(t.action(internal.classics.importStandardEbooks, { repo: "a_b", title: "T", author: "A" }))).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("books").collect())).toEqual([]);
  });

  test("a chapter that cannot be fetched fails the whole import, leaving no half-book", async () => {
    const { t } = setupTest(modules);
    stubRepo("a_b", {
      "toc.xhtml": toc("chapter-1", "chapter-2"),
      "text/chapter-1.xhtml": chapterXhtml("I", "Bir."),
      "text/chapter-2.xhtml": 500,
    });
    await expect(drive(t.action(internal.classics.importStandardEbooks, { repo: "a_b", title: "T", author: "A" }))).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("books").collect())).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("chapters").collect())).toEqual([]);
  });

  test("an unreachable contents page fails the import", async () => {
    const { t } = setupTest(modules);
    stubRepo("a_b", {});
    await expect(drive(t.action(internal.classics.importStandardEbooks, { repo: "a_b", title: "T", author: "A" }))).rejects.toThrow();
  });

  test("a named owner takes the book; an unknown one stops it before any request", async () => {
    const { t, authApi } = setupTest(modules);
    const me = await signInAsNewUser(t, authApi);
    await t.run((ctx) => ctx.runMutation(components.authUsername.public.setUsername, { userId: me.userId, username: "ben" }));
    const fetchMock = stubRepo("a_b", { "toc.xhtml": toc("chapter-1"), "text/chapter-1.xhtml": chapterXhtml("I", "Bir.") });
    await expect(drive(t.action(internal.classics.importStandardEbooks, { owner: "kimse", repo: "a_b", title: "T", author: "A" }))).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
    const result = await drive(t.action(internal.classics.importStandardEbooks, { owner: "ben", repo: "a_b", title: "T", author: "A" }));
    expect((await t.run((ctx) => ctx.db.get(result.bookId)))?.ownerId).toBe(me.userId);
  });
});
