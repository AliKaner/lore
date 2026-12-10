/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-10T09:00:00Z"));
});
afterEach(() => vi.useRealTimers());

async function world() {
  const { t: raw, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(raw, authApi);
  const writer = await signInAsNewUser(raw, authApi);
  const coauthor = await signInAsNewUser(raw, authApi);
  const stranger = await signInAsNewUser(raw, authApi);
  const open = await writer.t.mutation(api.books.create, { title: "Açık Kitap", visibility: "public", adult: true });
  const open2 = await writer.t.mutation(api.books.create, { title: "İkinci", visibility: "public" });
  const open3 = await writer.t.mutation(api.books.create, { title: "Üçüncü", visibility: "public" });
  const secret = await writer.t.mutation(api.books.create, { title: "Gizli", visibility: "private" });
  await raw.run((ctx) => ctx.db.insert("bookMembers", { bookId: secret, userId: coauthor.userId, addedAt: 0 }));
  const list = await owner.t.mutation(api.readingLists.create, { title: "Kış listesi", description: "Soğuk günler", visibility: "public" });
  const rows = (listId: Id<"readingLists">) =>
    raw.run((ctx) => ctx.db.query("readingListBooks").withIndex("by_list_and_order", (q) => q.eq("listId", listId)).collect());
  const titles = async (viewer: typeof owner | null = owner, listId = list) => {
    const got = await (viewer?.t ?? raw).query(api.readingLists.get, { listId });
    return got?.books.map((b) => b.title) ?? null;
  };
  return { raw, owner, writer, coauthor, stranger, open, open2, open3, secret, list, rows, titles };
}

describe("readingLists.create / update / remove", () => {
  test("creates a list with a trimmed title and description, and refuses blank or over-long text", async () => {
    const w = await world();
    const id = await w.owner.t.mutation(api.readingLists.create, { title: "  Yaz  ", description: "  kısa  ", visibility: "private" });
    const mine = await w.owner.t.query(api.readingLists.mine, {});
    expect(mine.find((l) => l._id === id)).toMatchObject({ title: "Yaz", description: "kısa", visibility: "private", bookCount: 0 });
    await expect(w.owner.t.mutation(api.readingLists.create, { title: "   ", visibility: "public" })).rejects.toThrow("Liste adı boş olamaz.");
    await expect(w.owner.t.mutation(api.readingLists.create, { title: "a".repeat(81), visibility: "public" })).rejects.toThrow("en fazla 80");
    await w.owner.t.mutation(api.readingLists.create, { title: "a".repeat(80), visibility: "public" });
    await expect(
      w.owner.t.mutation(api.readingLists.create, { title: "x", description: "a".repeat(401), visibility: "public" }),
    ).rejects.toThrow("en fazla 400");
  });

  test("signed-out visitors cannot create, and a reader holds at most 30 lists", async () => {
    const w = await world();
    await expect(w.raw.mutation(api.readingLists.create, { title: "x", visibility: "public" })).rejects.toThrow("Giriş yapmalısın.");
    await w.raw.run(async (ctx) => {
      for (let i = 0; i < 28; i++) {
        await ctx.db.insert("readingLists", { ownerId: w.owner.userId, title: `L${i}`, visibility: "private", createdAt: 0, updatedAt: 0, bookCount: 0 });
      }
    });
    await w.owner.t.mutation(api.readingLists.create, { title: "otuzuncu", visibility: "public" });
    await expect(w.owner.t.mutation(api.readingLists.create, { title: "31", visibility: "public" })).rejects.toThrow("En fazla 30 liste");
    // Someone else's count is their own.
    await w.stranger.t.mutation(api.readingLists.create, { title: "benim", visibility: "public" });
  });

  test("creating lists is rate limited", async () => {
    const w = await world();
    let failure: unknown = null;
    for (let i = 0; i < 12 && failure === null; i++) {
      await w.stranger.t.mutation(api.readingLists.create, { title: `L${i}`, visibility: "private" }).catch((e) => (failure = e));
    }
    expect(String(failure)).toContain("Çok hızlı gidiyorsun");
  });

  test("only the owner edits: title, description (empty clears) and visibility", async () => {
    const w = await world();
    await expect(w.stranger.t.mutation(api.readingLists.update, { listId: w.list, title: "Hack" })).rejects.toThrow("Liste bulunamadı.");
    await expect(w.raw.mutation(api.readingLists.update, { listId: w.list, title: "Hack" })).rejects.toThrow("Giriş yapmalısın.");
    await w.owner.t.mutation(api.readingLists.update, { listId: w.list, title: "Yeni ad", description: "", visibility: "private" });
    const got = await w.owner.t.query(api.readingLists.get, { listId: w.list });
    expect(got).toMatchObject({ title: "Yeni ad", visibility: "private" });
    expect(got?.description).toBeUndefined();
    await expect(w.owner.t.mutation(api.readingLists.update, { listId: w.list, title: "" })).rejects.toThrow("Liste adı boş olamaz.");
  });

  test("remove deletes the list and its rows, for the owner only", async () => {
    const w = await world();
    await w.owner.t.mutation(api.readingLists.addBook, { listId: w.list, bookId: w.open });
    await expect(w.stranger.t.mutation(api.readingLists.remove, { listId: w.list })).rejects.toThrow("Liste bulunamadı.");
    expect(await w.rows(w.list)).toHaveLength(1);
    await w.owner.t.mutation(api.readingLists.remove, { listId: w.list });
    expect(await w.rows(w.list)).toHaveLength(0);
    expect(await w.owner.t.query(api.readingLists.mine, {})).toEqual([]);
    // The writing itself is untouched.
    expect(await w.raw.query(api.books.get, { bookId: w.open })).not.toBeNull();
  });
});

describe("readingLists.addBook / removeBook", () => {
  test("adds in order, refuses a duplicate, and only into my own list", async () => {
    const w = await world();
    await w.owner.t.mutation(api.readingLists.addBook, { listId: w.list, bookId: w.open });
    await w.owner.t.mutation(api.readingLists.addBook, { listId: w.list, bookId: w.open2 });
    await expect(w.owner.t.mutation(api.readingLists.addBook, { listId: w.list, bookId: w.open })).rejects.toThrow("Bu kitap listede zaten var.");
    await expect(w.stranger.t.mutation(api.readingLists.addBook, { listId: w.list, bookId: w.open3 })).rejects.toThrow("Liste bulunamadı.");
    await expect(w.raw.mutation(api.readingLists.addBook, { listId: w.list, bookId: w.open3 })).rejects.toThrow("Giriş yapmalısın.");
    expect(await w.titles()).toEqual(["Açık Kitap", "İkinci"]);
    expect((await w.owner.t.query(api.readingLists.mine, {}))[0].bookCount).toBe(2);
  });

  test("a list holds at most 200 writings", async () => {
    const w = await world();
    await w.raw.run(async (ctx) => {
      await ctx.db.patch(w.list, { bookCount: 200 });
    });
    await expect(w.owner.t.mutation(api.readingLists.addBook, { listId: w.list, bookId: w.open })).rejects.toThrow("en fazla 200 kitap");
  });

  test("a private writing goes only into the lists of its owner and co-authors", async () => {
    const w = await world();
    await expect(w.owner.t.mutation(api.readingLists.addBook, { listId: w.list, bookId: w.secret })).rejects.toThrow("Kitap bulunamadı.");
    const mine = await w.writer.t.mutation(api.readingLists.create, { title: "Taslaklarım", visibility: "private" });
    await w.writer.t.mutation(api.readingLists.addBook, { listId: mine, bookId: w.secret });
    const theirs = await w.coauthor.t.mutation(api.readingLists.create, { title: "Ortak", visibility: "private" });
    await w.coauthor.t.mutation(api.readingLists.addBook, { listId: theirs, bookId: w.secret });
    expect(await w.titles(w.writer, mine)).toEqual(["Gizli"]);
  });

  test("a trashed or missing writing cannot be added", async () => {
    const w = await world();
    await w.writer.t.mutation(api.books.remove, { bookId: w.open3 });
    await expect(w.owner.t.mutation(api.readingLists.addBook, { listId: w.list, bookId: w.open3 })).rejects.toThrow("Kitap bulunamadı.");
    const mine = await w.writer.t.mutation(api.readingLists.create, { title: "Ben", visibility: "private" });
    await expect(w.writer.t.mutation(api.readingLists.addBook, { listId: mine, bookId: w.open3 })).rejects.toThrow("Kitap bulunamadı.");
  });

  test("removeBook takes it out, keeps the count right, ignores what is not there, and is owner-only", async () => {
    const w = await world();
    await w.owner.t.mutation(api.readingLists.addBook, { listId: w.list, bookId: w.open });
    await expect(w.stranger.t.mutation(api.readingLists.removeBook, { listId: w.list, bookId: w.open })).rejects.toThrow("Liste bulunamadı.");
    await w.owner.t.mutation(api.readingLists.removeBook, { listId: w.list, bookId: w.open });
    await w.owner.t.mutation(api.readingLists.removeBook, { listId: w.list, bookId: w.open });
    expect(await w.titles()).toEqual([]);
    expect((await w.owner.t.query(api.readingLists.mine, {}))[0].bookCount).toBe(0);
    // Back in again afterwards.
    await w.owner.t.mutation(api.readingLists.addBook, { listId: w.list, bookId: w.open });
    expect(await w.titles()).toEqual(["Açık Kitap"]);
  });
});

describe("readingLists.reorder", () => {
  async function filled() {
    const w = await world();
    for (const bookId of [w.open, w.open2, w.open3]) await w.owner.t.mutation(api.readingLists.addBook, { listId: w.list, bookId });
    return w;
  }

  test("moves a writing up or down one place; the ends stay put", async () => {
    const w = await filled();
    await w.owner.t.mutation(api.readingLists.reorder, { listId: w.list, bookId: w.open3, direction: "up" });
    expect(await w.titles()).toEqual(["Açık Kitap", "Üçüncü", "İkinci"]);
    await w.owner.t.mutation(api.readingLists.reorder, { listId: w.list, bookId: w.open, direction: "down" });
    expect(await w.titles()).toEqual(["Üçüncü", "Açık Kitap", "İkinci"]);
    await w.owner.t.mutation(api.readingLists.reorder, { listId: w.list, bookId: w.open3, direction: "up" });
    await w.owner.t.mutation(api.readingLists.reorder, { listId: w.list, bookId: w.open2, direction: "down" });
    expect(await w.titles()).toEqual(["Üçüncü", "Açık Kitap", "İkinci"]);
    expect(new Set((await w.rows(w.list)).map((r) => r.order)).size).toBe(3);
  });

  test("steps over a writing the owner cannot see, so a move is always visible", async () => {
    const w = await filled();
    await w.writer.t.mutation(api.books.remove, { bookId: w.open2 });
    await w.owner.t.mutation(api.readingLists.reorder, { listId: w.list, bookId: w.open3, direction: "up" });
    expect(await w.titles()).toEqual(["Üçüncü", "Açık Kitap"]);
  });

  test("is owner-only and refuses a writing that is not in the list", async () => {
    const w = await filled();
    await expect(w.stranger.t.mutation(api.readingLists.reorder, { listId: w.list, bookId: w.open, direction: "down" })).rejects.toThrow("Liste bulunamadı.");
    await expect(w.raw.mutation(api.readingLists.reorder, { listId: w.list, bookId: w.open, direction: "down" })).rejects.toThrow("Giriş yapmalısın.");
    const other = await w.writer.t.mutation(api.books.create, { title: "Dışarıda", visibility: "public" });
    await expect(w.owner.t.mutation(api.readingLists.reorder, { listId: w.list, bookId: other, direction: "up" })).rejects.toThrow("Kitap listede yok.");
  });
});

describe("readingLists.get: who sees what", () => {
  test("a public list is open to the owner, a stranger and a signed-out visitor, with +18 flags and no secrets", async () => {
    const w = await world();
    await w.owner.t.mutation(api.readingLists.addBook, { listId: w.list, bookId: w.open });
    for (const viewer of [w.owner.t, w.stranger.t, w.raw]) {
      const got = await viewer.query(api.readingLists.get, { listId: w.list });
      expect(got).toMatchObject({ title: "Kış listesi", description: "Soğuk günler", visibility: "public", owner: { _id: w.owner.userId } });
      expect(got?.books).toHaveLength(1);
      expect(got?.books[0]).toMatchObject({ adult: true });
      expect(got?.books[0]).not.toHaveProperty("betaToken");
      expect(got?.books[0]).not.toHaveProperty("trashedVisibility");
    }
    expect((await w.owner.t.query(api.readingLists.get, { listId: w.list }))?.isOwner).toBe(true);
    expect((await w.stranger.t.query(api.readingLists.get, { listId: w.list }))?.isOwner).toBe(false);
    expect((await w.raw.query(api.readingLists.get, { listId: w.list }))?.isOwner).toBe(false);
  });

  test("a private list is the owner's alone", async () => {
    const w = await world();
    await w.owner.t.mutation(api.readingLists.update, { listId: w.list, visibility: "private" });
    expect(await w.owner.t.query(api.readingLists.get, { listId: w.list })).not.toBeNull();
    expect(await w.stranger.t.query(api.readingLists.get, { listId: w.list })).toBeNull();
    expect(await w.raw.query(api.readingLists.get, { listId: w.list })).toBeNull();
  });

  test("a writing that turns private, goes to the trash or is deleted drops out for others without leaving the list", async () => {
    const w = await world();
    for (const bookId of [w.open, w.open2, w.open3]) await w.owner.t.mutation(api.readingLists.addBook, { listId: w.list, bookId });
    await w.writer.t.mutation(api.books.update, { bookId: w.open, visibility: "private" });
    expect(await w.titles(w.stranger)).toEqual(["İkinci", "Üçüncü"]);
    expect(await w.titles(null)).toEqual(["İkinci", "Üçüncü"]);
    expect(await w.titles(w.owner)).toEqual(["İkinci", "Üçüncü"]);
    await w.writer.t.mutation(api.books.remove, { bookId: w.open2 });
    expect(await w.titles(w.stranger)).toEqual(["Üçüncü"]);
    expect(await w.rows(w.list)).toHaveLength(3);
    // Back in the open, it comes back where it was.
    await w.writer.t.mutation(api.books.restore, { bookId: w.open2 });
    await w.writer.t.mutation(api.books.update, { bookId: w.open, visibility: "public" });
    expect(await w.titles(w.stranger)).toEqual(["Açık Kitap", "İkinci", "Üçüncü"]);
  });

  test("a private writing in a co-author's public list is shown only to those who may open it", async () => {
    const w = await world();
    const shared = await w.writer.t.mutation(api.readingLists.create, { title: "Açık liste", visibility: "public" });
    await w.writer.t.mutation(api.readingLists.addBook, { listId: shared, bookId: w.secret });
    expect(await w.titles(w.writer, shared)).toEqual(["Gizli"]);
    expect(await w.titles(w.coauthor, shared)).toEqual(["Gizli"]);
    expect(await w.titles(w.stranger, shared)).toEqual([]);
    expect(await w.titles(null, shared)).toEqual([]);
  });

  test("a list of a deleted account is gone", async () => {
    const w = await world();
    await w.raw.run((ctx) => ctx.db.patch(w.owner.userId, { deletedAt: 1 }));
    expect(await w.stranger.t.query(api.readingLists.get, { listId: w.list })).toBeNull();
  });
});

describe("readingLists.mine / listsContaining / publicListsByUser", () => {
  test("mine is empty signed out and shows my lists newest first with up to three visible covers", async () => {
    const w = await world();
    expect(await w.raw.query(api.readingLists.mine, {})).toEqual([]);
    const second = await w.owner.t.mutation(api.readingLists.create, { title: "İkinci liste", visibility: "private" });
    for (const bookId of [w.open, w.open2, w.open3]) await w.owner.t.mutation(api.readingLists.addBook, { listId: w.list, bookId });
    const mine = await w.owner.t.query(api.readingLists.mine, {});
    expect(mine.map((l) => l._id)).toEqual([second, w.list]);
    expect(mine[1].covers.map((c) => c.title)).toEqual(["Açık Kitap", "İkinci", "Üçüncü"]);
    await w.writer.t.mutation(api.books.update, { bookId: w.open, visibility: "private" });
    const after = await w.owner.t.query(api.readingLists.mine, {});
    expect(after[1].covers.map((c) => c.title)).toEqual(["İkinci", "Üçüncü"]);
    expect(await w.stranger.t.query(api.readingLists.mine, {})).toEqual([]);
  });

  test("listsContaining flags which of my lists hold the writing, and is empty signed out", async () => {
    const w = await world();
    const other = await w.owner.t.mutation(api.readingLists.create, { title: "Boş", visibility: "private" });
    await w.owner.t.mutation(api.readingLists.addBook, { listId: w.list, bookId: w.open });
    const got = await w.owner.t.query(api.readingLists.listsContaining, { bookId: w.open });
    expect(Object.fromEntries(got.map((l) => [l._id, l.contains]))).toEqual({ [w.list]: true, [other]: false });
    expect(await w.raw.query(api.readingLists.listsContaining, { bookId: w.open })).toEqual([]);
    // Someone else's lists never show up, even holding the same writing.
    await w.stranger.t.mutation(api.readingLists.create, { title: "Onun", visibility: "public" });
    expect(await w.stranger.t.query(api.readingLists.listsContaining, { bookId: w.open })).toMatchObject([{ title: "Onun", contains: false }]);
  });

  test("publicListsByUser shows only public lists, to anyone, and nothing for a deleted account", async () => {
    const w = await world();
    await w.owner.t.mutation(api.readingLists.create, { title: "Gizli liste", visibility: "private" });
    for (const viewer of [w.raw, w.stranger.t, w.owner.t]) {
      const lists = await viewer.query(api.readingLists.publicListsByUser, { userId: w.owner.userId });
      expect(lists.map((l) => l.title)).toEqual(["Kış listesi"]);
    }
    await w.raw.run((ctx) => ctx.db.patch(w.owner.userId, { deletedAt: 1 }));
    expect(await w.raw.query(api.readingLists.publicListsByUser, { userId: w.owner.userId })).toEqual([]);
  });
});

describe("cascade", () => {
  test("a writing deleted for good leaves every list, and the counts follow", async () => {
    const w = await world();
    const second = await w.stranger.t.mutation(api.readingLists.create, { title: "Onun", visibility: "public" });
    for (const listId of [w.list, second]) {
      await (listId === w.list ? w.owner : w.stranger).t.mutation(api.readingLists.addBook, { listId, bookId: w.open });
      await (listId === w.list ? w.owner : w.stranger).t.mutation(api.readingLists.addBook, { listId, bookId: w.open2 });
    }
    await w.writer.t.mutation(api.books.remove, { bookId: w.open });
    await w.writer.t.mutation(api.books.deleteForever, { bookId: w.open });
    await w.raw.finishAllScheduledFunctions(vi.runAllTimers);
    for (const listId of [w.list, second]) {
      expect((await w.rows(listId)).map((r) => r.bookId)).toEqual([w.open2]);
    }
    expect((await w.owner.t.query(api.readingLists.mine, {}))[0].bookCount).toBe(1);
    expect(await w.raw.run((ctx) => ctx.db.query("readingListBooks").withIndex("by_book", (q) => q.eq("bookId", w.open)).collect())).toEqual([]);
  });

  test("a deleted account's lists and their rows go; others' lists stay", async () => {
    const w = await world();
    await w.owner.t.mutation(api.readingLists.addBook, { listId: w.list, bookId: w.open });
    const kept = await w.stranger.t.mutation(api.readingLists.create, { title: "Kalan", visibility: "public" });
    await w.stranger.t.mutation(api.readingLists.addBook, { listId: kept, bookId: w.open });
    await w.raw.mutation(internal.users.erase, { userId: w.owner.userId });
    await w.raw.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await w.raw.run((ctx) => ctx.db.query("readingLists").collect())).toMatchObject([{ _id: kept }]);
    expect((await w.raw.run((ctx) => ctx.db.query("readingListBooks").collect())).map((r) => r.listId)).toEqual([kept]);
  });

  test("a deleted writer's writings leave other people's lists", async () => {
    const w = await world();
    await w.owner.t.mutation(api.readingLists.addBook, { listId: w.list, bookId: w.open });
    await w.raw.mutation(internal.users.erase, { userId: w.writer.userId });
    await w.raw.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await w.rows(w.list)).toEqual([]);
    expect((await w.owner.t.query(api.readingLists.mine, {}))[0].bookCount).toBe(0);
  });
});

describe("readingLists: +18 writings stay listed, marked", () => {
  test("the list and its cover stack carry each writing's marks and whose it is, for any viewer", async () => {
    const w = await world();
    const explicit = await w.writer.t.mutation(api.books.create, { title: "Kızıl", visibility: "public", smut: true });
    await w.owner.t.mutation(api.readingLists.addBook, { listId: w.list, bookId: w.open });
    await w.owner.t.mutation(api.readingLists.addBook, { listId: w.list, bookId: w.open2 });
    await w.owner.t.mutation(api.readingLists.addBook, { listId: w.list, bookId: explicit });
    const marks = (books: { title: string; adult: boolean; smut: boolean; mine: boolean }[]) => books.map((b) => [b.title, b.adult, b.smut, b.mine]);
    const expected = [["Açık Kitap", true, false], ["İkinci", false, false], ["Kızıl", true, true]];

    const asReader = await w.stranger.t.query(api.readingLists.get, { listId: w.list });
    expect(marks(asReader!.books)).toEqual(expected.map((row) => [...row, false]));
    const asWriter = await w.writer.t.query(api.readingLists.get, { listId: w.list });
    expect(marks(asWriter!.books)).toEqual(expected.map((row) => [...row, true]));
    const signedOut = await w.raw.query(api.readingLists.get, { listId: w.list });
    expect(marks(signedOut!.books)).toEqual(expected.map((row) => [...row, false]));

    const [card] = await w.stranger.t.query(api.readingLists.publicListsByUser, { userId: w.owner.userId });
    expect(marks(card.covers)).toEqual(expected.map((row) => [...row, false]));
  });
});
