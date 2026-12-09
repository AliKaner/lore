/// <reference types="vite/client" />
import { beforeEach, afterEach, describe, expect, test, vi } from "vitest";
import { api, internal, components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

const doc = (text: string) =>
  JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

// The 30-day trash timer overflows Node's timer range; keep the clock frozen.
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function world() {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const guest = await signInAsNewUser(t, authApi);
  const beta = await signInAsNewUser(t, authApi);
  const stranger = await signInAsNewUser(t, authApi);
  const bookId = await owner.t.mutation(api.books.create, { title: "Gece Kitabı", visibility: "private" });
  const chapterId = await owner.t.mutation(api.chapters.create, {
    bookId,
    title: "Bir",
    content: doc("Kandil söndü, sessizlik çöktü."),
    status: "published",
  });
  await t.run(async (ctx) => {
    await ctx.db.insert("bookMembers", { bookId, userId: guest.userId, addedAt: Date.now() });
    await ctx.db.insert("betaReaders", { bookId, userId: beta.userId, addedAt: Date.now() } as never);
  });
  const named = async (userId: Id<"users">, username: string) => {
    await t.run((ctx) => ctx.runMutation(components.authUsername.public.setUsername, { userId, username }));
    await t.mutation(internal.users.mirrorUsername, { userId });
  };
  return { t, authApi, owner, guest, beta, stranger, bookId, chapterId, named };
}

describe("search.texts: who reads what", () => {
  test("a private writing's text is found by its co-author and beta reader, not by strangers or visitors", async () => {
    const w = await world();
    const seenBy = async (who: { t: typeof w.owner.t }) => (await who.t.query(api.search.texts, { text: "kandil" })).length;
    expect(await seenBy(w.owner)).toBe(1);
    expect(await seenBy(w.guest)).toBe(1);
    expect(await seenBy(w.beta)).toBe(1);
    expect(await seenBy(w.stranger)).toBe(0);
    expect(await seenBy({ t: w.t })).toBe(0);
    // Scoping to the book changes nothing for those who may not read it.
    expect(await w.stranger.t.query(api.search.texts, { text: "kandil", bookId: w.bookId })).toEqual([]);
    expect(await w.t.query(api.search.texts, { text: "kandil", bookId: w.bookId })).toEqual([]);
  });

  test("another writer's draft stays hidden even from the owner of the book", async () => {
    const w = await world();
    await w.owner.t.mutation(api.books.update, { bookId: w.bookId, visibility: "public" });
    await w.stranger.t.mutation(api.chapters.create, {
      bookId: w.bookId,
      parentChapterId: w.chapterId,
      title: "Taslak",
      content: doc("Gizlitaslak kelimesi"),
      status: "draft",
    });
    expect(await w.owner.t.query(api.search.texts, { text: "gizlitaslak" })).toEqual([]);
    expect(await w.stranger.t.query(api.search.texts, { text: "gizlitaslak" })).toHaveLength(1);
  });

  test("a trashed writing's text can still be opened by scope only by its owner, never by others", async () => {
    const w = await world();
    await w.owner.t.mutation(api.books.update, { bookId: w.bookId, visibility: "public" });
    await w.owner.t.mutation(api.books.remove, { bookId: w.bookId });
    expect(await w.stranger.t.query(api.search.texts, { text: "kandil", bookId: w.bookId })).toEqual([]);
    expect(await w.guest.t.query(api.search.texts, { text: "kandil", bookId: w.bookId })).toEqual([]);
    // Global search drops it for everyone.
    expect(await w.owner.t.query(api.search.texts, { text: "kandil" })).toEqual([]);
  });
});

describe("search.texts and search.all: query shape", () => {
  test.each([
    ["empty", ""],
    ["blank", "   "],
    ["one letter", "k"],
    ["an @ with one letter", "@k"],
  ])("%s finds nothing", async (_name, text) => {
    const w = await world();
    expect(await w.owner.t.query(api.search.texts, { text })).toEqual([]);
    expect(await w.owner.t.query(api.search.all, { text })).toEqual({ users: [], books: [], worlds: [], entities: [] });
  });

  test("surrounding whitespace is trimmed before the minimum length", async () => {
    const w = await world();
    expect(await w.owner.t.query(api.search.texts, { text: "   kandil   " })).toHaveLength(1);
    expect((await w.owner.t.query(api.search.all, { text: "  gece  " })).books).toHaveLength(1);
  });

  test("an absurdly long query is cut, not rejected", async () => {
    const w = await world();
    await expect(w.owner.t.query(api.search.texts, { text: "kandil ".repeat(500) })).resolves.toBeDefined();
    await expect(w.owner.t.query(api.search.all, { text: "gece ".repeat(500) })).resolves.toBeDefined();
  });

  test.each([
    ["zero becomes one", 0, 1],
    ["negative becomes one", -5, 1],
    ["fractions round down", 2.9, 2],
    ["huge is capped at twenty", 1000, 20],
  ])("limit: %s", async (_name, limit, expected) => {
    const w = await world();
    await w.t.run(async (ctx) => {
      for (let i = 0; i < 25; i++) {
        await ctx.db.insert("books", {
          title: `Ortak ${i}`,
          ownerId: w.owner.userId,
          visibility: "public",
          likeCount: 0,
          shareCount: 0,
          createdAt: Date.now(),
        });
      }
    });
    const found = await w.stranger.t.query(api.search.all, { text: "ortak", limit });
    expect(found.books).toHaveLength(expected);
  });

  test("a writing found as the viewer's own and as public appears once", async () => {
    const w = await world();
    const open = await w.owner.t.mutation(api.books.create, { title: "Yıldız Atlası", visibility: "public" });
    const found = await w.owner.t.query(api.search.all, { text: "yıldız" });
    expect(found.books.map((b) => b._id)).toEqual([open]);
  });
});

describe("search.all: people", () => {
  test("deleted accounts and classic-author accounts are never offered as people", async () => {
    const w = await world();
    await w.named(w.guest.userId, "mercanada");
    await w.named(w.beta.userId, "mercanbeta");
    await w.named(w.stranger.userId, "mercanyabanci");
    await w.t.run(async (ctx) => {
      await ctx.db.patch(w.guest.userId, { deletedAt: Date.now() });
      await ctx.db.patch(w.beta.userId, { classicAuthor: "Homeros" });
    });
    const found = await w.owner.t.query(api.search.all, { text: "mercan" });
    expect(found.users.map((u) => u.username)).toEqual(["mercanyabanci"]);
  });

  test("signed-out visitors get people and public writings only, nothing of any private world", async () => {
    const w = await world();
    await w.t.run(async (ctx) => {
      await ctx.db.insert("worlds", { ownerId: w.owner.userId, title: "Gece Diyarı", createdAt: 1, updatedAt: 1 });
    });
    const found = await w.t.query(api.search.all, { text: "gece" });
    expect(found.worlds).toEqual([]);
    expect(found.entities).toEqual([]);
    expect(found.books).toEqual([]);
  });

  test("a world made for a writing is not listed twice (the writing already is)", async () => {
    const w = await world();
    const found = await w.owner.t.query(api.search.all, { text: "gece" });
    expect(found.books.map((b) => b._id)).toEqual([w.bookId]);
    expect(found.worlds).toEqual([]);
  });

  test("a trashed writing never turns up, not even for its owner", async () => {
    const w = await world();
    await w.owner.t.mutation(api.books.remove, { bookId: w.bookId });
    expect((await w.owner.t.query(api.search.all, { text: "gece" })).books).toEqual([]);
  });
});
