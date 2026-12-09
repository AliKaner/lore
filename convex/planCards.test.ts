/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

// books.remove schedules a 30-day purge that convex-test would fire at once.
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function setup(visibility: "public" | "private" = "private") {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const ada = await signInAsNewUser(t, authApi);
  const beta = await signInAsNewUser(t, authApi);
  const stranger = await signInAsNewUser(t, authApi);
  await t.run((ctx) =>
    ctx.runMutation(components.authUsername.public.setUsername, { userId: ada.userId, username: "ada" }),
  );
  const bookId = await owner.t.mutation(api.books.create, { title: "Kuzey", visibility });
  await owner.t.mutation(api.members.add, { bookId, username: "ada" });
  await ada.t.mutation(api.members.accept, { bookId });
  await t.run((ctx) => ctx.db.insert("betaReaders", { bookId, userId: beta.userId, addedAt: Date.now() }));
  const cards = (id: Id<"books"> = bookId) =>
    t.run((ctx) => ctx.db.query("planCards").withIndex("by_book_and_order", (q) => q.eq("bookId", id)).collect());
  return { t, owner, ada, beta, stranger, bookId, cards };
}
type World = Awaited<ReturnType<typeof setup>>;

// A chapter row inserted directly, so chains of any shape and authorship exist.
function chapterRow(w: World, over: { authorId: Id<"users">; parent?: Id<"chapters">; title: string; status?: "draft" | "published"; canonical?: boolean; order?: number }) {
  return w.t.run((ctx) =>
    ctx.db.insert("chapters", {
      bookId: w.bookId,
      parentChapterId: over.parent,
      authorId: over.authorId,
      title: over.title,
      content: "{}",
      order: over.order ?? 0,
      isCanonical: over.canonical ?? true,
      status: over.status ?? "published",
      likeCount: 0,
      shareCount: 0,
      createdAt: 1,
    }),
  );
}

const titles = async (w: World) => (await w.owner.t.query(api.planCards.list, { bookId: w.bookId }))?.map((c) => c.title);

describe("planCards authorization", () => {
  test("owner and co-author can read and write; others cannot, on private and public writings", async () => {
    for (const visibility of ["private", "public"] as const) {
      const w = await setup(visibility);
      const card = await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "A" });
      expect((await w.owner.t.query(api.planCards.list, { bookId: w.bookId }))).toHaveLength(1);
      expect((await w.ada.t.query(api.planCards.list, { bookId: w.bookId }))).toHaveLength(1);
      for (const who of [w.beta, w.stranger, { t: w.t }]) {
        expect(await who.t.query(api.planCards.list, { bookId: w.bookId })).toBeNull();
        await expect(who.t.mutation(api.planCards.create, { bookId: w.bookId, title: "x" })).rejects.toThrow();
        await expect(who.t.mutation(api.planCards.update, { cardId: card, title: "x" })).rejects.toThrow();
        await expect(who.t.mutation(api.planCards.move, { cardId: card })).rejects.toThrow();
        await expect(who.t.mutation(api.planCards.remove, { cardId: card })).rejects.toThrow();
        await expect(who.t.mutation(api.planCards.fromChapters, { bookId: w.bookId })).rejects.toThrow();
      }
      const stored = await w.cards();
      expect(stored.map((c) => c.title)).toEqual(["A"]);
    }
  });

  test("a trashed writing's board is the owner's alone; restoring gives the co-author back", async () => {
    const w = await setup();
    const card = await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "A" });
    await w.owner.t.mutation(api.books.remove, { bookId: w.bookId });
    expect(await w.ada.t.query(api.planCards.list, { bookId: w.bookId })).toBeNull();
    await expect(w.ada.t.mutation(api.planCards.create, { bookId: w.bookId, title: "x" })).rejects.toThrow();
    await expect(w.ada.t.mutation(api.planCards.update, { cardId: card, title: "x" })).rejects.toThrow();
    await expect(w.ada.t.mutation(api.planCards.remove, { cardId: card })).rejects.toThrow();
    expect(await titles(w)).toEqual(["A"]);
    await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "B" });
    expect(await titles(w)).toEqual(["A", "B"]);
  });

  test("a co-author who is removed loses the board", async () => {
    const w = await setup();
    await w.owner.t.mutation(api.members.remove, { bookId: w.bookId, userId: w.ada.userId });
    expect(await w.ada.t.query(api.planCards.list, { bookId: w.bookId })).toBeNull();
    await expect(w.ada.t.mutation(api.planCards.create, { bookId: w.bookId, title: "x" })).rejects.toThrow();
  });

  test("a deleted writing or card is refused / empty", async () => {
    const w = await setup();
    const card = await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "A" });
    await w.owner.t.mutation(api.planCards.remove, { cardId: card });
    await expect(w.owner.t.mutation(api.planCards.update, { cardId: card, title: "B" })).rejects.toThrow();
    await expect(w.owner.t.mutation(api.planCards.remove, { cardId: card })).rejects.toThrow();
    await expect(w.owner.t.mutation(api.planCards.move, { cardId: card })).rejects.toThrow();
    await w.t.run((ctx) => ctx.db.delete(w.bookId));
    expect(await w.owner.t.query(api.planCards.list, { bookId: w.bookId })).toBeNull();
    await expect(w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "x" })).rejects.toThrow();
  });
});

describe("planCards.create", () => {
  test("defaults, trimmed title, creator and growing order", async () => {
    const w = await setup();
    const a = await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "  Açılış  " });
    const b = await w.ada.t.mutation(api.planCards.create, { bookId: w.bookId, title: "İkinci", synopsis: "  özet  ", color: "rose" });
    const [first, second] = await w.cards();
    expect(first).toMatchObject({ _id: a, title: "Açılış", color: "plain", status: "idea", createdBy: w.owner.userId });
    expect(first.synopsis).toBeUndefined();
    expect(second).toMatchObject({ _id: b, synopsis: "özet", color: "rose", createdBy: w.ada.userId });
    expect(second.order).toBeGreaterThan(first.order);
  });

  test("title limits: blank refused, 160 accepted, 161 refused", async () => {
    const w = await setup();
    for (const title of ["", "   "]) {
      await expect(w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title })).rejects.toThrow();
    }
    await expect(w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "x".repeat(161) })).rejects.toThrow();
    // Length is checked after trimming.
    await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: ` ${"x".repeat(160)} ` });
    expect(await w.cards()).toHaveLength(1);
  });

  test("synopsis limits: 3000 accepted, 3001 refused, whitespace-only stored as none", async () => {
    const w = await setup();
    await expect(w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "A", synopsis: "s".repeat(3001) })).rejects.toThrow();
    expect(await w.cards()).toHaveLength(0);
    await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "A", synopsis: "s".repeat(3000) });
    await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "B", synopsis: "   " });
    const [a, b] = await w.cards();
    expect(a.synopsis).toHaveLength(3000);
    expect(b.synopsis).toBeUndefined();
  });

  test("an invalid colour is refused by validation", async () => {
    const w = await setup();
    await expect(
      w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "A", color: "neon" as "rose" }),
    ).rejects.toThrow();
  });

  test("it may link a chapter of this writing but not one of another writing", async () => {
    const w = await setup();
    const mine = await chapterRow(w, { authorId: w.owner.userId, title: "Sis" });
    const otherBook = await w.owner.t.mutation(api.books.create, { title: "Başka", visibility: "private" });
    const foreign = await w.owner.t.mutation(api.chapters.create, { bookId: otherBook, title: "Yabancı", content: "{}", status: "draft" });
    await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "A", chapterId: mine });
    await expect(w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "B", chapterId: foreign })).rejects.toThrow();
    expect((await w.cards()).map((c) => c.chapterId)).toEqual([mine]);
  });
});

describe("planCards.list", () => {
  test("is ordered by board order and carries the linked chapter's summary", async () => {
    const w = await setup();
    const published = await chapterRow(w, { authorId: w.owner.userId, title: "Sis" });
    await w.t.run((ctx) => ctx.db.patch(published, { words: 42 }));
    const draft = await chapterRow(w, { authorId: w.owner.userId, title: "Taslak", parent: published, status: "draft" });
    await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "1", chapterId: published });
    await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "2", chapterId: draft });
    await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "3" });
    const list = await w.ada.t.query(api.planCards.list, { bookId: w.bookId });
    expect(list?.map((c) => c.title)).toEqual(["1", "2", "3"]);
    expect(list?.[0].chapter).toEqual({ _id: published, title: "Sis", words: 42, status: "published" });
    expect(list?.[1].chapter).toMatchObject({ title: "Taslak", words: 0, status: "draft" });
    expect(list?.[2].chapter).toBeNull();
  });

  test("a card whose chapter was deleted still lists, without a chapter", async () => {
    const w = await setup();
    const ch = await chapterRow(w, { authorId: w.owner.userId, title: "Sis" });
    await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "A", chapterId: ch });
    await w.t.run((ctx) => ctx.db.delete(ch));
    const list = await w.owner.t.query(api.planCards.list, { bookId: w.bookId });
    expect(list).toHaveLength(1);
    expect(list?.[0].chapter).toBeNull();
  });

  test("boards of different writings stay apart", async () => {
    const w = await setup();
    const other = await w.owner.t.mutation(api.books.create, { title: "Başka", visibility: "private" });
    await w.owner.t.mutation(api.planCards.create, { bookId: other, title: "başka" });
    await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "burada" });
    expect(await titles(w)).toEqual(["burada"]);
  });
});

describe("planCards.update", () => {
  test("patches only what is given and either author may edit", async () => {
    const w = await setup();
    const card = await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "A", synopsis: "özet", color: "sage" });
    await w.ada.t.mutation(api.planCards.update, { cardId: card, status: "revise" });
    let [row] = await w.cards();
    expect(row).toMatchObject({ title: "A", synopsis: "özet", color: "sage", status: "revise" });
    await w.owner.t.mutation(api.planCards.update, { cardId: card, title: "  B ", color: "caramel", status: "done" });
    [row] = await w.cards();
    expect(row).toMatchObject({ title: "B", synopsis: "özet", color: "caramel", status: "done" });
  });

  test("a blank synopsis clears it; an over-long one is refused and changes nothing", async () => {
    const w = await setup();
    const card = await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "A", synopsis: "özet" });
    await expect(w.owner.t.mutation(api.planCards.update, { cardId: card, synopsis: "s".repeat(3001) })).rejects.toThrow();
    expect((await w.cards())[0].synopsis).toBe("özet");
    await w.owner.t.mutation(api.planCards.update, { cardId: card, synopsis: "  " });
    expect((await w.cards())[0].synopsis).toBeUndefined();
  });

  test("a bad title is refused atomically", async () => {
    const w = await setup();
    const card = await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "A" });
    await expect(w.owner.t.mutation(api.planCards.update, { cardId: card, title: " ", status: "done" })).rejects.toThrow();
    await expect(w.owner.t.mutation(api.planCards.update, { cardId: card, title: "x".repeat(161), status: "done" })).rejects.toThrow();
    expect((await w.cards())[0]).toMatchObject({ title: "A", status: "idea" });
  });

  test("a status outside the set is refused", async () => {
    const w = await setup();
    const card = await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "A" });
    await expect(w.owner.t.mutation(api.planCards.update, { cardId: card, status: "later" as "idea" })).rejects.toThrow();
  });

  test("links, re-links and unlinks (null) a chapter; chapters of other writings are refused", async () => {
    const w = await setup();
    const c1 = await chapterRow(w, { authorId: w.owner.userId, title: "1" });
    const c2 = await chapterRow(w, { authorId: w.owner.userId, title: "2", parent: c1 });
    const otherBook = await w.owner.t.mutation(api.books.create, { title: "Başka", visibility: "private" });
    const foreign = await w.owner.t.mutation(api.chapters.create, { bookId: otherBook, title: "Y", content: "{}", status: "draft" });
    const card = await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "A", chapterId: c1 });
    await w.owner.t.mutation(api.planCards.update, { cardId: card, title: "A2" });
    expect((await w.cards())[0].chapterId).toBe(c1);
    await w.owner.t.mutation(api.planCards.update, { cardId: card, chapterId: c2 });
    expect((await w.cards())[0].chapterId).toBe(c2);
    await expect(w.owner.t.mutation(api.planCards.update, { cardId: card, chapterId: foreign })).rejects.toThrow();
    expect((await w.cards())[0].chapterId).toBe(c2);
    await w.owner.t.mutation(api.planCards.update, { cardId: card, chapterId: null });
    expect((await w.cards())[0].chapterId).toBeUndefined();
  });

  test("being a co-author of one writing gives no rights over another writing's cards", async () => {
    const w = await setup();
    const card = await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "A" });
    const other = await w.stranger.t.mutation(api.books.create, { title: "Başka", visibility: "private" });
    await w.t.run((ctx) => ctx.db.insert("bookMembers", { bookId: other, userId: w.beta.userId, addedAt: 1 }));
    await expect(w.beta.t.mutation(api.planCards.update, { cardId: card, title: "x" })).rejects.toThrow();
    await expect(w.beta.t.mutation(api.planCards.remove, { cardId: card })).rejects.toThrow();
    expect(await titles(w)).toEqual(["A"]);
  });
});

describe("planCards.move", () => {
  async function three(w: World) {
    const a = await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "A" });
    const b = await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "B" });
    const c = await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "C" });
    return { a, b, c };
  }

  test("moves a card before another, to the front, and to the end", async () => {
    const w = await setup();
    const { a, b, c } = await three(w);
    await w.ada.t.mutation(api.planCards.move, { cardId: c, beforeId: b });
    expect(await titles(w)).toEqual(["A", "C", "B"]);
    await w.owner.t.mutation(api.planCards.move, { cardId: b, beforeId: a });
    expect(await titles(w)).toEqual(["B", "A", "C"]);
    await w.owner.t.mutation(api.planCards.move, { cardId: b });
    expect(await titles(w)).toEqual(["A", "C", "B"]);
  });

  test("an unknown, foreign or self beforeId sends the card to the end", async () => {
    const w = await setup();
    const { a, b } = await three(w);
    const other = await w.owner.t.mutation(api.books.create, { title: "Başka", visibility: "private" });
    const foreign = await w.owner.t.mutation(api.planCards.create, { bookId: other, title: "F" });
    await w.owner.t.mutation(api.planCards.move, { cardId: a, beforeId: foreign });
    expect(await titles(w)).toEqual(["B", "C", "A"]);
    await w.owner.t.mutation(api.planCards.move, { cardId: b, beforeId: b });
    expect(await titles(w)).toEqual(["C", "A", "B"]);
    // The other board is untouched.
    expect((await w.cards(other)).map((c) => c.title)).toEqual(["F"]);
  });

  test("a lone card can be moved without error and keeps a finite order", async () => {
    const w = await setup();
    const only = await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "A" });
    await w.owner.t.mutation(api.planCards.move, { cardId: only });
    await w.owner.t.mutation(api.planCards.move, { cardId: only, beforeId: only });
    const [row] = await w.cards();
    expect(Number.isFinite(row.order)).toBe(true);
  });

  test("equal orders are spaced out again so the requested position holds", async () => {
    const w = await setup();
    const { a, b, c } = await three(w);
    await w.t.run(async (ctx) => {
      for (const id of [a, b, c]) await ctx.db.patch(id, { order: 5 });
    });
    await w.owner.t.mutation(api.planCards.move, { cardId: c, beforeId: b });
    const rows = await w.cards();
    expect(new Set(rows.map((r) => r.order)).size).toBe(3);
    expect(await titles(w)).toEqual(["A", "C", "B"]);
  });

  test("repeatedly squeezing a card into the same gap never loses the order", async () => {
    const w = await setup();
    const a = await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "A" });
    const x = await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "X" });
    const y = await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "Y" });
    const z = await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "Z" });
    void a;
    // Each move puts the mover just before the other one, halving the gap after A.
    let mover = y;
    let other = x;
    await w.owner.t.mutation(api.planCards.move, { cardId: x, beforeId: z });
    for (let i = 0; i < 40; i++) {
      await w.owner.t.mutation(api.planCards.move, { cardId: mover, beforeId: other });
      [mover, other] = [other, mover];
    }
    // After the last swap, `other` is the card that was just moved.
    const rows = await w.cards();
    const orders = rows.map((r) => r.order);
    expect([...orders].sort((p, q) => p - q)).toEqual(orders);
    expect(new Set(orders).size).toBe(4);
    expect(rows[0].title).toBe("A");
    expect(rows[3].title).toBe("Z");
    expect(rows[1]._id).toBe(other);
    expect(rows[2]._id).toBe(mover);
  });
});

describe("planCards.remove", () => {
  test("deletes exactly that card and leaves the rest and the linked chapter", async () => {
    const w = await setup();
    const ch = await chapterRow(w, { authorId: w.owner.userId, title: "Sis" });
    const a = await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "A", chapterId: ch });
    await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "B" });
    await w.ada.t.mutation(api.planCards.remove, { cardId: a });
    expect(await titles(w)).toEqual(["B"]);
    expect(await w.t.run((ctx) => ctx.db.get(ch))).not.toBeNull();
  });

  test("the next card goes after the remaining ones", async () => {
    const w = await setup();
    const a = await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "A" });
    await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "B" });
    await w.owner.t.mutation(api.planCards.remove, { cardId: a });
    await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "C" });
    expect(await titles(w)).toEqual(["B", "C"]);
  });
});

describe("planCards.fromChapters", () => {
  test("adds one card per main-line chapter in reading order, with statuses from the chapter", async () => {
    const w = await setup();
    const o = w.owner.userId;
    const c1 = await chapterRow(w, { authorId: o, title: "Bir" });
    const c2 = await chapterRow(w, { authorId: o, title: "İki", parent: c1, status: "draft" });
    await chapterRow(w, { authorId: o, title: "Üç", parent: c2 });
    const added = await w.owner.t.mutation(api.planCards.fromChapters, { bookId: w.bookId });
    expect(added).toBe(3);
    const rows = await w.cards();
    expect(rows.map((r) => [r.title, r.status, r.color, r.createdBy])).toEqual([
      ["Bir", "done", "plain", o],
      ["İki", "writing", "plain", o],
      ["Üç", "done", "plain", o],
    ]);
    expect(rows.map((r) => r.chapterId)).toContain(c1);
    expect(rows.map((r) => r.order)).toEqual([...rows.map((r) => r.order)].sort((p, q) => p - q));
  });

  test("is idempotent and only fills in the missing chapters, after the existing cards", async () => {
    const w = await setup();
    const o = w.owner.userId;
    const c1 = await chapterRow(w, { authorId: o, title: "Bir" });
    const c2 = await chapterRow(w, { authorId: o, title: "İki", parent: c1 });
    await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "Notum", chapterId: c1 });
    await w.owner.t.mutation(api.planCards.create, { bookId: w.bookId, title: "Serbest" });
    expect(await w.owner.t.mutation(api.planCards.fromChapters, { bookId: w.bookId })).toBe(1);
    expect(await titles(w)).toEqual(["Notum", "Serbest", "İki"]);
    expect((await w.cards())[2].chapterId).toBe(c2);
    expect(await w.owner.t.mutation(api.planCards.fromChapters, { bookId: w.bookId })).toBe(0);
    expect(await w.cards()).toHaveLength(3);
  });

  test("follows the canonical branch, ignoring side branches", async () => {
    const w = await setup();
    const o = w.owner.userId;
    const root = await chapterRow(w, { authorId: o, title: "Kök" });
    await chapterRow(w, { authorId: o, title: "Yan dal", parent: root, canonical: false, order: 0 });
    const main = await chapterRow(w, { authorId: o, title: "Ana", parent: root, canonical: true, order: 1 });
    await chapterRow(w, { authorId: o, title: "Ana devam", parent: main });
    await w.owner.t.mutation(api.planCards.fromChapters, { bookId: w.bookId });
    expect(await titles(w)).toEqual(["Kök", "Ana", "Ana devam"]);
  });

  test("falls back to the first child when none is canonical", async () => {
    const w = await setup();
    const o = w.owner.userId;
    const root = await chapterRow(w, { authorId: o, title: "Kök" });
    await chapterRow(w, { authorId: o, title: "Çocuk", parent: root, canonical: false });
    await w.owner.t.mutation(api.planCards.fromChapters, { bookId: w.bookId });
    expect(await titles(w)).toEqual(["Kök", "Çocuk"]);
  });

  test("someone else's draft is skipped, but the line goes on past it", async () => {
    const w = await setup();
    const root = await chapterRow(w, { authorId: w.owner.userId, title: "Kök" });
    const hers = await chapterRow(w, { authorId: w.ada.userId, title: "Adanın taslağı", parent: root, status: "draft" });
    await chapterRow(w, { authorId: w.ada.userId, title: "Adanın yayını", parent: hers });
    expect(await w.owner.t.mutation(api.planCards.fromChapters, { bookId: w.bookId })).toBe(2);
    expect(await titles(w)).toEqual(["Kök", "Adanın yayını"]);
    // She, in turn, gets cards for her own draft.
    expect(await w.ada.t.mutation(api.planCards.fromChapters, { bookId: w.bookId })).toBe(1);
    expect(await titles(w)).toEqual(["Kök", "Adanın yayını", "Adanın taslağı"]);
    const draftCard = (await w.cards()).find((c) => c.chapterId === hers);
    expect(draftCard).toMatchObject({ status: "writing", createdBy: w.ada.userId });
  });

  test("a writing with no chapters adds nothing", async () => {
    const w = await setup();
    expect(await w.owner.t.mutation(api.planCards.fromChapters, { bookId: w.bookId })).toBe(0);
    expect(await w.cards()).toHaveLength(0);
  });

  test("works on the writing it is asked for only", async () => {
    const w = await setup();
    const other = await w.owner.t.mutation(api.books.create, { title: "Başka", visibility: "private" });
    await w.owner.t.mutation(api.chapters.create, { bookId: other, title: "Başka bölüm", content: "{}", status: "published" });
    await chapterRow(w, { authorId: w.owner.userId, title: "Kök" });
    await w.owner.t.mutation(api.planCards.fromChapters, { bookId: w.bookId });
    expect(await titles(w)).toEqual(["Kök"]);
    expect(await w.cards(other)).toHaveLength(0);
  });

  test("on a trashed writing a co-author is refused", async () => {
    const w = await setup();
    await chapterRow(w, { authorId: w.owner.userId, title: "Kök" });
    await w.owner.t.mutation(api.books.remove, { bookId: w.bookId });
    await expect(w.ada.t.mutation(api.planCards.fromChapters, { bookId: w.bookId })).rejects.toThrow();
    expect(await w.cards()).toHaveLength(0);
  });
});
