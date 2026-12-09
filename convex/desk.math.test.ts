/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

const doc = (text: string) =>
  JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const words = (n: number) => Array.from({ length: n }, () => "söz").join(" ");
const T0 = new Date("2026-11-26T09:00:00Z").getTime();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});
afterEach(() => {
  vi.useRealTimers();
});

async function desk(visibility: "public" | "private" = "private") {
  const { t: raw, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(raw, authApi);
  const bookId = await owner.t.mutation(api.books.create, { title: "Roman", visibility });
  const book = () => raw.run((ctx) => ctx.db.get(bookId));
  return { raw, authApi, owner, bookId, book };
}

describe("desk numbers", () => {
  test("a fresh writing has no numbers; creating a chapter stamps the edit time and chapter", async () => {
    const d = await desk();
    expect((await d.book())?.lastEditedAt).toBeUndefined();
    vi.setSystemTime(T0 + 60_000);
    const id = await d.owner.t.mutation(api.chapters.create, { bookId: d.bookId, title: "Bir", content: doc(words(3)), status: "draft" });
    const book = await d.book();
    expect(book).toMatchObject({ wordCount: 3, chapterCount: 1, lastEditedChapterId: id });
    expect(book?.lastEditedAt).toBeGreaterThanOrEqual(T0 + 60_000);
    expect(book?.lastEditedAt).toBeLessThan(T0 + 120_000);
  });

  test("a save that changes nothing leaves the edit time and words alone; a title or status change moves the time only", async () => {
    const d = await desk();
    const id = await d.owner.t.mutation(api.chapters.create, { bookId: d.bookId, title: "Bir", content: doc(words(4)), status: "draft" });
    const created = (await d.book())?.lastEditedAt;

    vi.setSystemTime(T0 + 3_600_000);
    await d.owner.t.mutation(api.chapters.update, { chapterId: id, content: doc(words(4)), title: "Bir" });
    expect((await d.book())?.lastEditedAt).toBe(created);

    vi.setSystemTime(T0 + 7_200_000);
    await d.owner.t.mutation(api.chapters.update, { chapterId: id, title: "Yeni ad" });
    const retitled = await d.book();
    expect(retitled?.wordCount).toBe(4);
    expect(retitled?.lastEditedAt).toBeGreaterThanOrEqual(T0 + 7_200_000);

    vi.setSystemTime(T0 + 10_800_000);
    await d.owner.t.mutation(api.chapters.update, { chapterId: id, status: "published" });
    const published = await d.book();
    expect(published?.wordCount).toBe(4);
    expect(published?.lastEditedAt).toBeGreaterThanOrEqual(T0 + 10_800_000);
  });

  test("the edited chapter pointer follows the most recent touch", async () => {
    const d = await desk();
    const one = await d.owner.t.mutation(api.chapters.create, { bookId: d.bookId, title: "Bir", content: doc("a"), status: "draft" });
    const two = await d.owner.t.mutation(api.chapters.create, { bookId: d.bookId, parentChapterId: one, title: "İki", content: doc("b"), status: "draft" });
    expect((await d.book())?.lastEditedChapterId).toBe(two);
    await d.owner.t.mutation(api.chapters.update, { chapterId: one, content: doc("a c") });
    expect((await d.book())?.lastEditedChapterId).toBe(one);
  });

  test("cutting text lowers the count; it never goes below zero even if the stored number was off", async () => {
    const d = await desk();
    const id = await d.owner.t.mutation(api.chapters.create, { bookId: d.bookId, title: "Bir", content: doc(words(10)), status: "draft" });
    await d.owner.t.mutation(api.chapters.update, { chapterId: id, content: doc(words(2)) });
    expect((await d.book())?.wordCount).toBe(2);
    await d.raw.run((ctx) => ctx.db.patch(d.bookId, { wordCount: 1, chapterCount: 0 }));
    await d.owner.t.mutation(api.chapters.update, { chapterId: id, content: doc(words(1)) });
    expect((await d.book())?.wordCount).toBe(0);
    await d.owner.t.mutation(api.chapters.remove, { chapterId: id });
    expect(await d.book()).toMatchObject({ wordCount: 0, chapterCount: 0 });
  });

  test("deleting the chapter last edited clears the pointer but keeps the time; deleting another keeps the pointer", async () => {
    const d = await desk();
    const one = await d.owner.t.mutation(api.chapters.create, { bookId: d.bookId, title: "Bir", content: doc("a"), status: "draft" });
    const two = await d.owner.t.mutation(api.chapters.create, { bookId: d.bookId, parentChapterId: one, title: "İki", content: doc("b"), status: "draft" });
    const three = await d.owner.t.mutation(api.chapters.create, { bookId: d.bookId, parentChapterId: two, title: "Üç", content: doc("c"), status: "draft" });
    const stamped = (await d.book())?.lastEditedAt;
    await d.owner.t.mutation(api.chapters.update, { chapterId: one, content: doc("a z") });
    await d.owner.t.mutation(api.chapters.remove, { chapterId: three });
    expect((await d.book())?.lastEditedChapterId).toBe(one);
    await d.owner.t.mutation(api.chapters.remove, { chapterId: two });
    await d.owner.t.mutation(api.chapters.update, { chapterId: one, content: doc("a z") }); // unchanged
    const last = await d.owner.t.mutation(api.chapters.create, { bookId: d.bookId, parentChapterId: one, title: "Son", content: doc("q"), status: "draft" });
    await d.owner.t.mutation(api.chapters.remove, { chapterId: last });
    const book = await d.book();
    expect(book?.lastEditedChapterId).toBeUndefined();
    expect(book?.lastEditedAt).toBeGreaterThanOrEqual(stamped ?? 0);
    expect(book).toMatchObject({ chapterCount: 1, wordCount: 2 });
  });

  test("splitting a chapter keeps the words and adds the new chapter", async () => {
    const d = await desk();
    const id = await d.owner.t.mutation(api.chapters.create, { bookId: d.bookId, title: "Uzun", content: doc("bir iki üç dört beş"), status: "published" });
    const tail = await d.owner.t.mutation(api.chapters.splitAt, { chapterId: id, head: doc("bir iki"), tail: doc("üç dört beş"), tailTitle: "Devam" });
    expect(await d.book()).toMatchObject({ wordCount: 5, chapterCount: 2, lastEditedChapterId: tail });
  });

  test("a rejected save changes nothing", async () => {
    const d = await desk();
    const id = await d.owner.t.mutation(api.chapters.create, { bookId: d.bookId, title: "Bir", content: doc("bir iki"), status: "draft" });
    const before = await d.book();
    const { t: asOther } = await signInAsNewUser(d.raw, d.authApi);
    await expect(asOther.mutation(api.chapters.update, { chapterId: id, content: doc(words(50)) })).rejects.toThrow();
    expect(await d.book()).toEqual(before);
  });
});

describe("whose words move the desk", () => {
  async function shared() {
    const d = await desk("public");
    const coauthor = await signInAsNewUser(d.raw, d.authApi);
    const reader = await signInAsNewUser(d.raw, d.authApi);
    await d.raw.run((ctx) => ctx.db.insert("bookMembers", { bookId: d.bookId, userId: coauthor.userId, addedAt: 0 }));
    const root = await d.owner.t.mutation(api.chapters.create, { bookId: d.bookId, title: "Kök", content: doc(words(10)), status: "published" });
    return { ...d, coauthor, reader, root };
  }

  test("a co-author's chapter and edits don't move the owner's numbers", async () => {
    const s = await shared();
    vi.setSystemTime(T0 + 60_000);
    const mine = await s.coauthor.t.mutation(api.chapters.create, { bookId: s.bookId, parentChapterId: s.root, title: "Ortak", content: doc(words(20)), status: "published" });
    await s.coauthor.t.mutation(api.chapters.update, { chapterId: mine, content: doc(words(30)) });
    const book = await s.book();
    expect(book).toMatchObject({ wordCount: 10, chapterCount: 1, lastEditedChapterId: s.root });
    expect(book?.lastEditedAt).toBeLessThan(T0 + 60_000);
  });

  test("an owner removing someone else's branch doesn't take words off their own desk", async () => {
    const s = await shared();
    const branch = await s.reader.t.mutation(api.chapters.create, { bookId: s.bookId, parentChapterId: s.root, title: "Dal", content: doc(words(40)), status: "published" });
    await s.owner.t.mutation(api.chapters.remove, { chapterId: branch });
    expect(await s.book()).toMatchObject({ wordCount: 10, chapterCount: 1 });
  });

  test("a branch's author removing it likewise leaves the owner's numbers alone", async () => {
    const s = await shared();
    const branch = await s.reader.t.mutation(api.chapters.create, { bookId: s.bookId, parentChapterId: s.root, title: "Dal", content: doc(words(40)), status: "published" });
    await s.reader.t.mutation(api.chapters.remove, { chapterId: branch });
    expect(await s.book()).toMatchObject({ wordCount: 10, chapterCount: 1 });
  });

  test("deleting a chapter with its continuations subtracts only the owner's own chapters", async () => {
    const s = await shared();
    const mid = await s.reader.t.mutation(api.chapters.create, { bookId: s.bookId, parentChapterId: s.root, title: "Orta", content: doc(words(6)), status: "published" });
    const tip = await s.owner.t.mutation(api.chapters.create, { bookId: s.bookId, parentChapterId: mid, title: "Uç", content: doc(words(4)), status: "published" });
    expect(await s.book()).toMatchObject({ wordCount: 14, chapterCount: 2, lastEditedChapterId: tip });

    const res = await s.owner.t.mutation(api.chapters.removeWithContinuations, { chapterId: mid });
    expect(res.deleted).toBe(2);
    expect(await s.book()).toMatchObject({ wordCount: 10, chapterCount: 1 });
    expect((await s.book())?.lastEditedChapterId).toBeUndefined();

    await s.owner.t.mutation(api.chapters.removeWithContinuations, { chapterId: s.root });
    const empty = await s.book();
    expect(empty).toMatchObject({ wordCount: 0, chapterCount: 0 });
    expect(empty?.rootChapterId).toBeUndefined();
  });

  test("only the owner may delete a chapter together with what follows", async () => {
    const s = await shared();
    await expect(s.coauthor.t.mutation(api.chapters.removeWithContinuations, { chapterId: s.root })).rejects.toThrow();
    await expect(s.reader.t.mutation(api.chapters.removeWithContinuations, { chapterId: s.root })).rejects.toThrow();
    expect(await s.book()).toMatchObject({ wordCount: 10, chapterCount: 1 });
  });

  test("the owner writing in someone else's writing doesn't touch that writing's desk or their own", async () => {
    const s = await shared();
    const mine = await s.reader.t.mutation(api.books.create, { title: "Benim", visibility: "private" });
    const myBook = () => s.raw.run((ctx) => ctx.db.get(mine));
    await s.reader.t.mutation(api.chapters.create, { bookId: s.bookId, parentChapterId: s.root, title: "Dal", content: doc(words(25)), status: "published" });
    expect((await myBook())?.wordCount ?? 0).toBe(0);
    expect((await s.book())?.wordCount).toBe(10);
  });
});

describe("the desk list", () => {
  test("only my own writings, with their numbers; signed-out callers are refused", async () => {
    const d = await desk();
    const other = await signInAsNewUser(d.raw, d.authApi);
    await other.t.mutation(api.books.create, { title: "Başkası", visibility: "public" });
    await d.owner.t.mutation(api.chapters.create, { bookId: d.bookId, title: "Bir", content: doc(words(7)), status: "draft" });
    const list = await d.owner.t.query(api.books.myDesk, {});
    expect(list.map((b) => [b._id, b.wordCount, b.chapterCount])).toEqual([[d.bookId, 7, 1]]);
    expect(await d.raw.query(api.books.myDesk, {}).catch(() => "refused")).toBe("refused");
  });
});
