/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

const DAY = 86_400_000;

// Frozen clock: a 30-day purge timer overflows Node's timer range and would fire at once
// on a real clock (the backend's own scheduler has no such limit), eating the trashed books
// these tests still need. Nothing fires unless a test advances time.
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function world() {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const guest = await signInAsNewUser(t, authApi);
  const stranger = await signInAsNewUser(t, authApi);
  const create = (visibility: "public" | "private" = "public", title = "Kuzey") =>
    owner.t.mutation(api.books.create, { title, visibility });
  const addMember = (bookId: Id<"books">) =>
    t.run((ctx) => ctx.db.insert("bookMembers", { bookId, userId: guest.userId, addedAt: Date.now() }));
  const row = (bookId: Id<"books">) => t.run((ctx) => ctx.db.get(bookId));
  const worldsOf = (bookId: Id<"books">) =>
    t.run(async (ctx) => {
      const links = await ctx.db.query("bookWorlds").withIndex("by_book", (q) => q.eq("bookId", bookId)).collect();
      return await Promise.all(links.map((l) => ctx.db.get(l.worldId)));
    });
  return { t, authApi, owner, guest, stranger, create, addMember, row, worldsOf };
}

describe("text limits", () => {
  test.each([
    ["title", 160, 161],
    ["description", 4000, 4001],
  ] as const)("a %s of %i characters is kept, one more is refused, on create and on update", async (field, max, over) => {
    const w = await world();
    const make = (length: number) => ({ title: "T", visibility: "public" as const, [field]: "x".repeat(length) });
    await expect(w.owner.t.mutation(api.books.create, make(over))).rejects.toThrow();
    const bookId = await w.owner.t.mutation(api.books.create, make(max));
    expect(((await w.row(bookId)) as Record<string, unknown>)[field]).toHaveLength(max);

    await expect(w.owner.t.mutation(api.books.update, { bookId, [field]: "y".repeat(over) })).rejects.toThrow();
    await w.owner.t.mutation(api.books.update, { bookId, [field]: "z".repeat(max) });
    expect(((await w.row(bookId)) as Record<string, unknown>)[field]).toBe("z".repeat(max));
    // A refused create left no extra book behind.
    expect(await w.t.run((ctx) => ctx.db.query("books").collect())).toHaveLength(1);
  });

  test("creating a book is limited to a small burst per writer, not per site", async () => {
    const w = await world();
    let made = 0;
    for (let i = 0; i < 8; i++) {
      try {
        await w.create("private", `K${i}`);
        made++;
      } catch {
        break;
      }
    }
    expect(made).toBe(5);
    await expect(w.stranger.t.mutation(api.books.create, { title: "Başka", visibility: "private" })).resolves.toBeTruthy();
  });
});

describe("who may change a writing", () => {
  test("update, remove, restore and deleteForever are the owner's alone", async () => {
    const w = await world();
    const bookId = await w.create();
    await w.addMember(bookId);
    for (const who of [w.guest, w.stranger, { t: w.t }]) {
      await expect(who.t.mutation(api.books.update, { bookId, title: "Ele geçirildi" })).rejects.toThrow();
      await expect(who.t.mutation(api.books.remove, { bookId })).rejects.toThrow();
    }
    await w.owner.t.mutation(api.books.remove, { bookId });
    for (const who of [w.guest, w.stranger, { t: w.t }]) {
      await expect(who.t.mutation(api.books.restore, { bookId })).rejects.toThrow();
      await expect(who.t.mutation(api.books.deleteForever, { bookId })).rejects.toThrow();
    }
    const book = await w.row(bookId);
    expect(book?.title).toBe("Kuzey");
    expect(book?.trashedAt).toBeTypeOf("number");
  });

  test("the public read hides internal fields", async () => {
    const w = await world();
    const bookId = await w.create();
    await w.t.run((ctx) => ctx.db.patch(bookId, { betaToken: "gizli", trashedVisibility: "public" }));
    const seen = await w.stranger.t.query(api.books.get, { bookId });
    expect(seen).not.toBeNull();
    expect(seen).not.toHaveProperty("betaToken");
    expect(seen).not.toHaveProperty("trashedVisibility");
    const [listed] = (await w.t.query(api.books.listPublic, { paginationOpts: { numItems: 5, cursor: null } })).page;
    expect(listed).not.toHaveProperty("betaToken");
    expect((await w.owner.t.query(api.books.listMine, {}))[0]).not.toHaveProperty("betaToken");
    expect((await w.owner.t.query(api.books.myDesk, {}))[0]).not.toHaveProperty("betaToken");
  });
});

describe("content markers and genre", () => {
  test("smut always means +18; +18 alone does not mean smut; unmarking +18 keeps a smut writing +18", async () => {
    const w = await world();
    const smut = await w.owner.t.mutation(api.books.create, { title: "A", visibility: "private", smut: true });
    expect(await w.row(smut)).toMatchObject({ adult: true, smut: true });
    const adult = await w.owner.t.mutation(api.books.create, { title: "B", visibility: "private", adult: true });
    expect(await w.row(adult)).toMatchObject({ adult: true, smut: false });
    const plain = await w.owner.t.mutation(api.books.create, { title: "C", visibility: "private" });
    expect(await w.row(plain)).toMatchObject({ adult: false, smut: false });

    await w.owner.t.mutation(api.books.update, { bookId: smut, adult: false });
    expect(await w.row(smut)).toMatchObject({ adult: true, smut: true });
    await w.owner.t.mutation(api.books.update, { bookId: smut, smut: false });
    expect(await w.row(smut)).toMatchObject({ adult: true, smut: false });
    await w.owner.t.mutation(api.books.update, { bookId: smut, adult: false });
    expect(await w.row(smut)).toMatchObject({ adult: false, smut: false });
    // Updating something else leaves the markers alone.
    await w.owner.t.mutation(api.books.update, { bookId: adult, title: "B2" });
    expect(await w.row(adult)).toMatchObject({ adult: true, smut: false });
  });

  test("genre: set, left alone when omitted, cleared with null", async () => {
    const w = await world();
    const bookId = await w.create();
    await w.owner.t.mutation(api.books.update, { bookId, genre: "fantasy" });
    expect((await w.row(bookId))?.genre).toBe("fantasy");
    await w.owner.t.mutation(api.books.update, { bookId, title: "Yeni" });
    expect((await w.row(bookId))?.genre).toBe("fantasy");
    await w.owner.t.mutation(api.books.update, { bookId, genre: null });
    expect((await w.row(bookId))?.genre).toBeUndefined();
  });
});

describe("the world made for a writing", () => {
  test("every new writing gets exactly one world of its name, owned by its owner", async () => {
    const w = await world();
    const bookId = await w.create("private", "  Sis Kitabı  ");
    const worlds = await w.worldsOf(bookId);
    expect(worlds).toHaveLength(1);
    expect(worlds[0]).toMatchObject({ title: "Sis Kitabı", autoForBookId: bookId, ownerId: w.owner.userId });
  });

  test("renaming the writing renames its own world, unless the writer named that world themselves", async () => {
    const w = await world();
    const bookId = await w.create("private", "Birinci");
    await w.owner.t.mutation(api.books.update, { bookId, title: "İkinci" });
    expect((await w.worldsOf(bookId))[0]?.title).toBe("İkinci");

    const [auto] = await w.worldsOf(bookId);
    await w.t.run((ctx) => ctx.db.patch(auto!._id, { title: "Benim Dünyam" }));
    await w.owner.t.mutation(api.books.update, { bookId, title: "Üçüncü" });
    expect((await w.worldsOf(bookId))[0]?.title).toBe("Benim Dünyam");
  });
});

describe("listings", () => {
  test("listPublicByOwner: only open, live, non-classic writings, readable signed out, with no secrets", async () => {
    const w = await world();
    const open = await w.create("public", "Açık");
    await w.create("private", "Gizli");
    const trashed = await w.create("public", "Çöpte");
    await w.owner.t.mutation(api.books.remove, { bookId: trashed });
    const classic = await w.create("public", "Klasik");
    await w.t.run((ctx) => ctx.db.patch(classic, { classic: { author: "Y", source: "wikisource", sourceUrl: "https://x", license: "PD" } }));

    for (const viewer of [w.t, w.stranger.t, w.owner.t]) {
      const shelf = await viewer.query(api.books.listPublicByOwner, { userId: w.owner.userId });
      expect(shelf.map((b) => b._id)).toEqual([open]);
    }
    const [item] = await w.t.query(api.books.listPublicByOwner, { userId: w.owner.userId });
    expect(Object.keys(item).sort()).toEqual(["_id", "adult", "chapterCount", "kind", "smut", "title", "wordCount"].sort());
    expect(await w.t.query(api.books.listPublicByOwner, { userId: w.stranger.userId })).toEqual([]);
  });

  test("listMine needs sign-in, skips the trash and others' writings, and includes private ones", async () => {
    const w = await world();
    const priv = await w.create("private", "Gizli");
    const gone = await w.create("public", "Çöp");
    await w.owner.t.mutation(api.books.remove, { bookId: gone });
    await w.stranger.t.mutation(api.books.create, { title: "Onun", visibility: "public" });
    await w.addMember(priv);
    await expect(w.t.query(api.books.listMine, {})).rejects.toThrow();
    expect((await w.owner.t.query(api.books.listMine, {})).map((b) => b._id)).toEqual([priv]);
    // A co-author's own list is theirs only; shared writings show elsewhere.
    expect(await w.guest.t.query(api.books.listMine, {})).toEqual([]);
  });

  test("listPublic: never private, never trashed, kind filter and pages hold", async () => {
    const w = await world();
    // Written straight into the table: creating books is rate-limited.
    const put = (title: string, extra: Partial<Doc<"books">> = {}) =>
      w.t.run((ctx) =>
        ctx.db.insert("books", { title, ownerId: w.owner.userId, visibility: "public", likeCount: 0, shareCount: 0, createdAt: Date.now(), ...extra }),
      );
    const ids = [await put("A0"), await put("A1"), await put("A2")];
    const priv = await put("Gizli", { visibility: "private" });
    const poem = await put("Şiir", { kind: "poetry" });
    const gone = await put("Çöp");
    await w.owner.t.mutation(api.books.remove, { bookId: gone });

    const first = await w.t.query(api.books.listPublic, { paginationOpts: { numItems: 2, cursor: null } });
    expect(first.page).toHaveLength(2);
    expect(first.isDone).toBe(false);
    const second = await w.t.query(api.books.listPublic, { paginationOpts: { numItems: 10, cursor: first.continueCursor } });
    const all = [...first.page, ...second.page].map((b) => b._id);
    expect(new Set(all).size).toBe(all.length);
    expect(all.sort()).toEqual([...ids, poem].sort());
    expect(all).not.toContain(priv);
    expect(all).not.toContain(gone);

    const poems = await w.t.query(api.books.listPublic, { paginationOpts: { numItems: 10, cursor: null }, kind: "poetry" });
    expect(poems.page.map((b) => b._id)).toEqual([poem]);
  });

  test("myDesk needs sign-in, lists the most recently worked on first, with the chapter to resume", async () => {
    const w = await world();
    const old = await w.create("private", "Eski");
    vi.setSystemTime(Date.now() + DAY);
    const fresh = await w.create("private", "Taze");
    vi.setSystemTime(Date.now() + DAY);
    const gone = await w.create("private", "Çöp");
    await w.owner.t.mutation(api.books.remove, { bookId: gone });
    // Working in the old writing makes it the freshest.
    vi.setSystemTime(Date.now() + DAY);
    const chapterId = await w.owner.t.mutation(api.chapters.create, {
      bookId: old,
      title: "Bölüm",
      content: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "bir iki" }] }] }),
      status: "draft",
    });

    await expect(w.t.query(api.books.myDesk, {})).rejects.toThrow();
    const desk = await w.owner.t.query(api.books.myDesk, {});
    expect(desk.map((b) => b._id)).toEqual([old, fresh]);
    expect(desk[0].lastChapter).toMatchObject({ _id: chapterId, status: "draft" });
    expect(desk[1].lastChapter).toBeNull();
    expect(desk[0].wordCount).toBe(2);
  });
});

describe("trash", () => {
  test("deleting twice keeps the first deadline and the original visibility", async () => {
    const w = await world();
    const bookId = await w.create("public");
    await w.owner.t.mutation(api.books.remove, { bookId });
    const first = await w.row(bookId);
    vi.setSystemTime(Date.now() + 5 * DAY);
    await w.owner.t.mutation(api.books.remove, { bookId });
    const second = await w.row(bookId);
    expect(second?.trashedAt).toBe(first?.trashedAt);
    expect(second?.trashedVisibility).toBe("public");
    await w.owner.t.mutation(api.books.restore, { bookId });
    expect((await w.row(bookId))?.visibility).toBe("public");
  });

  test("a private writing comes back private; restoring a live one is a no-op", async () => {
    const w = await world();
    const bookId = await w.create("private");
    await w.owner.t.mutation(api.books.restore, { bookId });
    expect(await w.row(bookId)).toMatchObject({ visibility: "private" });
    await w.owner.t.mutation(api.books.remove, { bookId });
    await w.owner.t.mutation(api.books.restore, { bookId });
    const book = await w.row(bookId);
    expect(book?.visibility).toBe("private");
    expect(book?.trashedAt).toBeUndefined();
    expect(book?.trashedVisibility).toBeUndefined();
  });

  test("a trashed writing is private to everyone but its owner, even its co-authors, and cannot be re-opened without restoring", async () => {
    const w = await world();
    const bookId = await w.create("public");
    await w.addMember(bookId);
    await w.owner.t.mutation(api.books.remove, { bookId });
    expect(await w.guest.t.query(api.books.get, { bookId })).toBeNull();
    expect(await w.stranger.t.query(api.books.get, { bookId })).toBeNull();
    expect(await w.t.query(api.books.get, { bookId })).toBeNull();
    expect(await w.owner.t.query(api.books.get, { bookId })).not.toBeNull();
    expect((await w.t.query(api.books.listPublic, { paginationOpts: { numItems: 5, cursor: null } })).page).toEqual([]);
    await expect(w.owner.t.mutation(api.books.update, { bookId, visibility: "public" })).rejects.toThrow();
    // Other edits stay possible while in the trash.
    await w.owner.t.mutation(api.books.update, { bookId, title: "Yeni ad" });
    expect((await w.row(bookId))?.title).toBe("Yeni ad");
  });

  test("a co-author cannot add chapters to a writing in the trash", async () => {
    const w = await world();
    const bookId = await w.create("public");
    await w.addMember(bookId);
    await w.owner.t.mutation(api.books.remove, { bookId });
    await expect(
      w.guest.t.mutation(api.chapters.create, { bookId, title: "x", content: "{}", status: "draft" }),
    ).rejects.toThrow();
  });

  test("trashed(): the owner's own, newest first, deleting 30 days after, empty when signed out", async () => {
    const w = await world();
    const a = await w.create("public", "A");
    vi.setSystemTime(Date.now() + 1000);
    const b = await w.create("public", "B");
    const live = await w.create("public", "Canlı");
    await w.owner.t.mutation(api.books.remove, { bookId: a });
    vi.setSystemTime(Date.now() + 1000);
    await w.owner.t.mutation(api.books.remove, { bookId: b });
    await w.stranger.t.mutation(api.books.create, { title: "Onun", visibility: "public" });

    const rows = await w.owner.t.query(api.books.trashed, {});
    expect(rows.map((r) => r._id)).toEqual([b, a]);
    expect(rows.map((r) => r._id)).not.toContain(live);
    for (const row of rows) expect(row.deletesAt - row.trashedAt).toBe(30 * DAY);
    expect(await w.t.query(api.books.trashed, {})).toEqual([]);
    expect(await w.stranger.t.query(api.books.trashed, {})).toEqual([]);
  });

  test("the scheduled purge removes a writing only if it is still in the very same trash stay", async () => {
    const w = await world();
    const bookId = await w.create("public");
    await w.owner.t.mutation(api.books.remove, { bookId });
    const firstStay = (await w.row(bookId))!.trashedAt!;
    // Restored and trashed again later: the first deadline must not take it.
    vi.setSystemTime(Date.now() + DAY);
    await w.owner.t.mutation(api.books.restore, { bookId });
    await expect(w.t.mutation(internal.books.emptyFromTrash, { bookId, trashedAt: firstStay })).resolves.toBeNull();
    expect(await w.row(bookId)).not.toBeNull();

    vi.setSystemTime(Date.now() + DAY);
    await w.owner.t.mutation(api.books.remove, { bookId });
    await w.t.mutation(internal.books.emptyFromTrash, { bookId, trashedAt: firstStay });
    expect(await w.row(bookId)).not.toBeNull();

    const secondStay = (await w.row(bookId))!.trashedAt!;
    expect(secondStay).not.toBe(firstStay);
    await w.t.mutation(internal.books.emptyFromTrash, { bookId, trashedAt: secondStay });
    expect(await w.row(bookId)).toBeNull();
  });

  test("a restored writing is not taken by its old deadline", async () => {
    const w = await world();
    const bookId = await w.create("public");
    await w.owner.t.mutation(api.books.remove, { bookId });
    const stay = (await w.row(bookId))!.trashedAt!;
    await w.owner.t.mutation(api.books.restore, { bookId });
    await w.t.mutation(internal.books.emptyFromTrash, { bookId, trashedAt: stay });
    expect(await w.row(bookId)).toMatchObject({ visibility: "public" });
  });
});
