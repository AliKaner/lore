/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function cast() {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const coAuthor = await signInAsNewUser(t, authApi);
  const beta = await signInAsNewUser(t, authApi);
  const stranger = await signInAsNewUser(t, authApi);
  const bookId = await owner.t.mutation(api.books.create, { title: "Gizli", visibility: "private" });
  await t.run(async (ctx) => {
    await ctx.db.insert("bookMembers", { bookId, userId: coAuthor.userId, addedAt: 1 });
    await ctx.db.insert("betaReaders", { bookId, userId: beta.userId, addedAt: 1 });
  });
  const upload = () => t.run((ctx) => ctx.storage.store(new Blob(["x"], { type: "image/png" })));
  return { t, owner, coAuthor, beta, stranger, bookId, upload };
}
type Cast = Awaited<ReturnType<typeof cast>>;

// Cards in board order as [side, id].
const layout = async (who: Cast["owner"], bookId: Id<"books">) =>
  (await who.t.query(api.boards.list, { bookId })).map((c) => [c.side, c._id] as const);

async function cards(who: Cast["owner"], bookId: Id<"books">, sides: ("left" | "right")[]) {
  const ids: Id<"boardItems">[] = [];
  for (const side of sides) ids.push(await who.t.mutation(api.boards.add, { bookId, side, kind: "note" }));
  return ids;
}

describe("who has a board", () => {
  test("anyone who may view the book gets their own private board; others get none", async () => {
    const { t, owner, coAuthor, beta, stranger, bookId } = await cast();
    for (const who of [owner, coAuthor, beta]) {
      const id = await who.t.mutation(api.boards.add, { bookId, side: "left", kind: "note" });
      await who.t.mutation(api.boards.update, { itemId: id, text: `not ${who.userId}` });
    }
    // Each sees exactly their own card.
    for (const who of [owner, coAuthor, beta]) {
      const board = await who.t.query(api.boards.list, { bookId });
      expect(board.map((c) => c.text)).toEqual([`not ${who.userId}`]);
    }
    expect(await stranger.t.query(api.boards.list, { bookId })).toEqual([]);
    expect(await t.query(api.boards.list, { bookId })).toEqual([]);
    await expect(stranger.t.mutation(api.boards.add, { bookId, side: "left", kind: "note" })).rejects.toThrow();
    await expect(t.mutation(api.boards.add, { bookId, side: "left", kind: "note" })).rejects.toThrow();
  });

  test("on a public book every signed-in reader may pin cards of their own, still invisible to others", async () => {
    const { owner, stranger, bookId } = await cast();
    await owner.t.mutation(api.books.update, { bookId, visibility: "public" });
    const mine = await owner.t.mutation(api.boards.add, { bookId, side: "left", kind: "note" });
    await stranger.t.mutation(api.boards.add, { bookId, side: "right", kind: "note" });
    expect((await owner.t.query(api.boards.list, { bookId })).map((c) => c._id)).toEqual([mine]);
    expect(await stranger.t.query(api.boards.list, { bookId })).toHaveLength(1);
  });

  test("a trashed book's board is the owner's alone", async () => {
    const { t, owner, coAuthor, bookId } = await cast();
    await cards(owner, bookId, ["left"]);
    await cards(coAuthor, bookId, ["left"]);
    await t.run((ctx) => ctx.db.patch(bookId, { trashedAt: Date.now() }));
    expect(await owner.t.query(api.boards.list, { bookId })).toHaveLength(1);
    expect(await coAuthor.t.query(api.boards.list, { bookId })).toEqual([]);
    await expect(coAuthor.t.mutation(api.boards.add, { bookId, side: "left", kind: "note" })).rejects.toThrow();
  });
});

describe("a card belongs to the person who pinned it", () => {
  test("nobody else can edit, move, place or remove it — not even the book's owner", async () => {
    const { t, owner, coAuthor, beta, stranger, bookId } = await cast();
    const [card, other] = await cards(coAuthor, bookId, ["left", "left"]);
    const before = await t.run((ctx) => ctx.db.query("boardItems").collect());
    for (const who of [owner, beta, stranger, { t }]) {
      await expect(who.t.mutation(api.boards.update, { itemId: card, text: "ele geçti" })).rejects.toThrow();
      await expect(who.t.mutation(api.boards.move, { itemId: card, to: "down" })).rejects.toThrow();
      await expect(who.t.mutation(api.boards.place, { itemId: card, side: "right" })).rejects.toThrow();
      await expect(who.t.mutation(api.boards.remove, { itemId: card })).rejects.toThrow();
    }
    expect(await t.run((ctx) => ctx.db.query("boardItems").collect())).toEqual(before);
    expect(other).toBeDefined();
  });

  test("an entity can only be pinned if it is the caller's own — a co-author can't pin the owner's characters", async () => {
    const { owner, coAuthor, bookId } = await cast();
    const hero = await owner.t.mutation(api.entities.create, { kind: "character", name: "Ada", bookId });
    await expect(coAuthor.t.mutation(api.boards.add, { bookId, side: "left", kind: "entity", entityId: hero })).rejects.toThrow();
    await expect(owner.t.mutation(api.boards.add, { bookId, side: "left", kind: "entity" })).rejects.toThrow();
    const pinned = await owner.t.mutation(api.boards.add, { bookId, side: "left", kind: "entity", entityId: hero });
    expect((await owner.t.query(api.boards.list, { bookId }))[0]).toMatchObject({ _id: pinned, entity: { _id: hero, name: "Ada" } });
  });

  test("a pinned entity that is later deleted shows an empty card, not an error", async () => {
    const { t, owner, bookId } = await cast();
    const hero = await owner.t.mutation(api.entities.create, { kind: "character", name: "Ada", bookId });
    await owner.t.mutation(api.boards.add, { bookId, side: "left", kind: "entity", entityId: hero });
    await t.run((ctx) => ctx.db.delete(hero));
    expect((await owner.t.query(api.boards.list, { bookId }))[0].entity).toBeNull();
  });

  test("an image card needs a file of the caller's own, which is deleted with the card", async () => {
    const { t, owner, stranger, bookId, upload } = await cast();
    const pic = await upload();
    await expect(owner.t.mutation(api.boards.add, { bookId, side: "left", kind: "image" })).rejects.toThrow();
    const theirBook = await stranger.t.mutation(api.books.create, { title: "Onun", visibility: "private" });
    const theirPic = await upload();
    await stranger.t.mutation(api.boards.add, { bookId: theirBook, side: "left", kind: "image", storageId: theirPic });
    // Someone else's file can't be pinned by me.
    await expect(owner.t.mutation(api.boards.add, { bookId, side: "left", kind: "image", storageId: theirPic })).rejects.toThrow();

    const card = await owner.t.mutation(api.boards.add, { bookId, side: "left", kind: "image", storageId: pic });
    expect((await owner.t.query(api.boards.list, { bookId }))[0].imageUrl).not.toBeNull();
    await owner.t.mutation(api.boards.remove, { itemId: card });
    expect(await t.run((ctx) => ctx.storage.getUrl(pic))).toBeNull();
    expect(await t.run((ctx) => ctx.storage.getUrl(theirPic))).not.toBeNull();
  });
});

describe("limits", () => {
  test("a board holds at most 60 cards per writer and book; other boards are unaffected", async () => {
    const { t, owner, coAuthor, bookId } = await cast();
    await t.run(async (ctx) => {
      for (let i = 0; i < 60; i++) {
        await ctx.db.insert("boardItems", { ownerId: owner.userId, bookId, side: "left", order: i + 1, kind: "note", createdAt: 1 });
      }
    });
    await expect(owner.t.mutation(api.boards.add, { bookId, side: "left", kind: "note" })).rejects.toThrow();
    await coAuthor.t.mutation(api.boards.add, { bookId, side: "left", kind: "note" });
    const other = await owner.t.mutation(api.books.create, { title: "Diğer", visibility: "private" });
    await owner.t.mutation(api.boards.add, { bookId: other, side: "left", kind: "note" });
    // Removing one makes room again.
    const first = (await t.run((ctx) => ctx.db.query("boardItems").first()))!;
    await owner.t.mutation(api.boards.remove, { itemId: first._id });
    await owner.t.mutation(api.boards.add, { bookId, side: "right", kind: "note" });
  });

  test("update: text ≤ 5000, checklist ≤ 50 items of ≤ 300 chars, names ≤ 100 trimmed to 60 with blanks dropped, title cut to 120", async () => {
    const { t, owner, bookId } = await cast();
    const note = await owner.t.mutation(api.boards.add, { bookId, side: "left", kind: "note" });
    const list = await owner.t.mutation(api.boards.add, { bookId, side: "left", kind: "checklist" });
    const names = await owner.t.mutation(api.boards.add, { bookId, side: "left", kind: "names" });
    const row = (id: Id<"boardItems">) => t.run((ctx) => ctx.db.get(id));

    await expect(owner.t.mutation(api.boards.update, { itemId: note, text: "x".repeat(5001) })).rejects.toThrow();
    await owner.t.mutation(api.boards.update, { itemId: note, text: "x".repeat(5000), title: "t".repeat(200) });
    expect((await row(note))?.text).toHaveLength(5000);
    expect((await row(note))?.title).toHaveLength(120);

    const check = (n: number) => Array.from({ length: n }, (_, i) => ({ text: `m${i}`, done: false }));
    await expect(owner.t.mutation(api.boards.update, { itemId: list, items: check(51) })).rejects.toThrow();
    await owner.t.mutation(api.boards.update, { itemId: list, items: [...check(49), { text: "u".repeat(400), done: true }] });
    const stored = (await row(list))?.items;
    expect(stored).toHaveLength(50);
    expect(stored?.[49]).toEqual({ text: "u".repeat(300), done: true });

    await expect(owner.t.mutation(api.boards.update, { itemId: names, names: Array(101).fill("a") })).rejects.toThrow();
    await owner.t.mutation(api.boards.update, { itemId: names, names: ["  Ada  ", "   ", "n".repeat(80)] });
    expect((await row(names))?.names).toEqual(["Ada", "n".repeat(60)]);
  });

  test("a failed update leaves the card as it was", async () => {
    const { t, owner, bookId } = await cast();
    const note = await owner.t.mutation(api.boards.add, { bookId, side: "left", kind: "note" });
    await owner.t.mutation(api.boards.update, { itemId: note, text: "eski" });
    await expect(owner.t.mutation(api.boards.update, { itemId: note, title: "yeni", text: "x".repeat(6000) })).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.get(note))).toMatchObject({ text: "eski" });
  });
});

describe("order stays one clean sequence", () => {
  test("new cards go last on the whole board, and the list is sorted by that order", async () => {
    const { owner, bookId } = await cast();
    const [a, b, c] = await cards(owner, bookId, ["left", "right", "left"]);
    const board = await owner.t.query(api.boards.list, { bookId });
    expect(board.map((x) => x._id)).toEqual([a, b, c]);
    expect(board.map((x) => x.order)).toEqual([1, 2, 3]);
  });

  test("move up/down swaps within the column and is a no-op at the ends", async () => {
    const { t, owner, bookId } = await cast();
    const [a, , c, d] = await cards(owner, bookId, ["left", "right", "left", "left"]);
    await owner.t.mutation(api.boards.move, { itemId: c, to: "up" });
    expect((await layout(owner, bookId)).filter(([s]) => s === "left").map(([, id]) => id)).toEqual([c, a, d]);
    const before = await t.run((ctx) => ctx.db.query("boardItems").collect());
    await owner.t.mutation(api.boards.move, { itemId: c, to: "up" });
    await owner.t.mutation(api.boards.move, { itemId: d, to: "down" });
    expect(await t.run((ctx) => ctx.db.query("boardItems").collect())).toEqual(before);
    // The right column's lone card has no neighbours.
    const right = before.find((x) => x.side === "right")!;
    await owner.t.mutation(api.boards.move, { itemId: right._id, to: "up" });
    await owner.t.mutation(api.boards.move, { itemId: right._id, to: "down" });
    expect(await t.run((ctx) => ctx.db.query("boardItems").collect())).toEqual(before);
  });

  test("move left/right sends the card to the end of the other board, and does nothing when it is already there", async () => {
    const { t, owner, bookId } = await cast();
    const [a, b, c] = await cards(owner, bookId, ["left", "left", "right"]);
    await owner.t.mutation(api.boards.move, { itemId: a, to: "right" });
    const rows = await t.run((ctx) => ctx.db.query("boardItems").collect());
    const moved = rows.find((r) => r._id === a)!;
    expect(moved.side).toBe("right");
    expect(moved.order).toBeGreaterThan(Math.max(...rows.filter((r) => r._id !== a).map((r) => r.order)));
    const before = rows;
    await owner.t.mutation(api.boards.move, { itemId: c, to: "right" });
    expect(await t.run((ctx) => ctx.db.query("boardItems").collect())).toEqual(before);
    expect(b).toBeDefined();
  });

  test("place puts a card before another in either column and renumbers 1..n without gaps or duplicates", async () => {
    const { t, owner, bookId } = await cast();
    const [a, b, c, d, e] = await cards(owner, bookId, ["left", "left", "left", "right", "right"]);

    await owner.t.mutation(api.boards.place, { itemId: c, side: "left", beforeId: a });
    expect(await layout(owner, bookId)).toEqual([["left", c], ["left", a], ["left", b], ["right", d], ["right", e]]);

    // Across to the other column, in the middle.
    await owner.t.mutation(api.boards.place, { itemId: a, side: "right", beforeId: e });
    expect(await layout(owner, bookId)).toEqual([["left", c], ["left", b], ["right", d], ["right", a], ["right", e]]);

    // Dropped with no target: last of that column.
    await owner.t.mutation(api.boards.place, { itemId: d, side: "left" });
    expect(await layout(owner, bookId)).toEqual([["left", c], ["left", b], ["left", d], ["right", a], ["right", e]]);

    const orders = (await t.run((ctx) => ctx.db.query("boardItems").collect())).map((r) => r.order).sort((x, y) => x - y);
    expect(orders).toEqual([1, 2, 3, 4, 5]);
  });

  test("place with a target that isn't in the destination column (or is the card itself) puts it last there", async () => {
    const { owner, bookId } = await cast();
    const [a, b, c] = await cards(owner, bookId, ["left", "left", "right"]);
    await owner.t.mutation(api.boards.place, { itemId: a, side: "left", beforeId: a });
    expect(await layout(owner, bookId)).toEqual([["left", b], ["left", a], ["right", c]]);
    // `b` sits in the left column, but the drop is on the right.
    await owner.t.mutation(api.boards.place, { itemId: a, side: "right", beforeId: b });
    expect(await layout(owner, bookId)).toEqual([["left", b], ["right", c], ["right", a]]);
  });

  test("place can't use another person's card as the drop target, and never touches their board", async () => {
    const { t, owner, coAuthor, bookId } = await cast();
    const [mine] = await cards(owner, bookId, ["left"]);
    const [theirs] = await cards(coAuthor, bookId, ["left"]);
    const before = await t.run((ctx) => ctx.db.get(theirs));
    await owner.t.mutation(api.boards.place, { itemId: mine, side: "right", beforeId: theirs });
    expect(await t.run((ctx) => ctx.db.get(theirs))).toEqual(before);
    expect(await layout(owner, bookId)).toEqual([["right", mine]]);
  });

  test("place after removals still renumbers from 1", async () => {
    const { t, owner, bookId } = await cast();
    const [a, b, c] = await cards(owner, bookId, ["left", "left", "left"]);
    await owner.t.mutation(api.boards.remove, { itemId: a });
    await owner.t.mutation(api.boards.place, { itemId: c, side: "left", beforeId: b });
    expect((await t.run((ctx) => ctx.db.query("boardItems").collect())).map((r) => r.order).sort()).toEqual([1, 2]);
    expect(await layout(owner, bookId)).toEqual([["left", c], ["left", b]]);
  });
});
