/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

// The 30-day trash timer overflows Node's timer range; keep the clock frozen.
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function world() {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const guest = await signInAsNewUser(t, authApi);
  const stranger = await signInAsNewUser(t, authApi);
  const bookId = await owner.t.mutation(api.books.create, { title: "Kuzey", visibility: "public" });
  await t.run((ctx) => ctx.db.insert("bookMembers", { bookId, userId: guest.userId, addedAt: Date.now() }));
  return { t, authApi, owner, guest, stranger, bookId };
}

describe("tag normalisation", () => {
  test("tags are trimmed, lower-cased the Turkish way, de-duplicated, cut at 24 characters, and blanks dropped", async () => {
    const w = await world();
    await w.owner.t.mutation(api.bookTags.set, {
      bookId: w.bookId,
      tags: ["  IŞIK  ", "ışık", "İSTANBUL", "", "   ", "x".repeat(40)],
    });
    expect(await w.owner.t.query(api.bookTags.forBook, { bookId: w.bookId })).toEqual(["ışık", "istanbul", "x".repeat(24)]);
  });

  test("only the first eight distinct tags are kept", async () => {
    const w = await world();
    const tags = Array.from({ length: 12 }, (_, i) => `etiket${i}`);
    await w.owner.t.mutation(api.bookTags.set, { bookId: w.bookId, tags });
    expect(await w.owner.t.query(api.bookTags.forBook, { bookId: w.bookId })).toEqual(tags.slice(0, 8));
  });

  test("searching normalises the query the same way, so capitals and padding still find the tag", async () => {
    const w = await world();
    await w.owner.t.mutation(api.bookTags.set, { bookId: w.bookId, tags: ["Işık"] });
    for (const query of ["IŞIK", "  ışık ", "Işık"]) {
      expect((await w.t.query(api.bookTags.searchPublic, { tag: query })).map((b) => b._id)).toEqual([w.bookId]);
    }
    expect(await w.t.query(api.bookTags.searchPublic, { tag: "   " })).toEqual([]);
  });

  test("clearing the list removes every tag row", async () => {
    const w = await world();
    await w.owner.t.mutation(api.bookTags.set, { bookId: w.bookId, tags: ["a1", "b2"] });
    await w.owner.t.mutation(api.bookTags.set, { bookId: w.bookId, tags: [] });
    expect(await w.t.run((ctx) => ctx.db.query("bookTags").collect())).toEqual([]);
  });
});

describe("tags and who may touch or see them", () => {
  test("only the owner sets tags; a co-author, stranger or visitor cannot, and nothing changes", async () => {
    const w = await world();
    await w.owner.t.mutation(api.bookTags.set, { bookId: w.bookId, tags: ["asıl"] });
    for (const who of [w.guest, w.stranger, { t: w.t }]) {
      await expect(who.t.mutation(api.bookTags.set, { bookId: w.bookId, tags: ["ele"] })).rejects.toThrow();
    }
    expect(await w.owner.t.query(api.bookTags.forBook, { bookId: w.bookId })).toEqual(["asıl"]);
  });

  test("a private writing's tags are visible to its writers but neither to strangers nor in public search", async () => {
    const w = await world();
    await w.owner.t.mutation(api.bookTags.set, { bookId: w.bookId, tags: ["gizli"] });
    await w.owner.t.mutation(api.books.update, { bookId: w.bookId, visibility: "private" });
    expect(await w.owner.t.query(api.bookTags.forBook, { bookId: w.bookId })).toEqual(["gizli"]);
    expect(await w.guest.t.query(api.bookTags.forBook, { bookId: w.bookId })).toEqual(["gizli"]);
    expect(await w.stranger.t.query(api.bookTags.forBook, { bookId: w.bookId })).toEqual([]);
    expect(await w.t.query(api.bookTags.forBook, { bookId: w.bookId })).toEqual([]);
    expect(await w.t.query(api.bookTags.searchPublic, { tag: "gizli" })).toEqual([]);
    expect(await w.t.query(api.bookTags.popularTags, {})).toEqual([]);
  });

  test("a trashed writing drops out of public search and the cloud, and returns when restored", async () => {
    const w = await world();
    await w.owner.t.mutation(api.bookTags.set, { bookId: w.bookId, tags: ["deniz"] });
    await w.owner.t.mutation(api.books.remove, { bookId: w.bookId });
    expect(await w.t.query(api.bookTags.searchPublic, { tag: "deniz" })).toEqual([]);
    expect(await w.t.query(api.bookTags.popularTags, {})).toEqual([]);
    await w.owner.t.mutation(api.books.restore, { bookId: w.bookId });
    expect(await w.t.query(api.bookTags.searchPublic, { tag: "deniz" })).toHaveLength(1);
  });

  test("search results hide the beta secret", async () => {
    const w = await world();
    await w.owner.t.mutation(api.bookTags.set, { bookId: w.bookId, tags: ["deniz"] });
    await w.t.run((ctx) => ctx.db.patch(w.bookId, { betaToken: "sır" }));
    const [hit] = await w.t.query(api.bookTags.searchPublic, { tag: "deniz" });
    expect(hit).not.toHaveProperty("betaToken");
  });

  test("results come newest writing first", async () => {
    const w = await world();
    const second = await w.t.run((ctx) =>
      ctx.db.insert("books", { title: "Yeni", ownerId: w.owner.userId, visibility: "public", likeCount: 0, shareCount: 0, createdAt: Date.now() + 1000 }),
    );
    await w.owner.t.mutation(api.bookTags.set, { bookId: w.bookId, tags: ["ortak"] });
    await w.owner.t.mutation(api.bookTags.set, { bookId: second, tags: ["ortak"] });
    expect((await w.t.query(api.bookTags.searchPublic, { tag: "ortak" })).map((b) => b._id)).toEqual([second, w.bookId]);
  });
});

describe("popular tags", () => {
  test("ranked by how many public writings carry them, capped at 24, counting each writing once", async () => {
    const w = await world();
    const extra = await w.t.run((ctx) =>
      ctx.db.insert("books", { title: "İkinci", ownerId: w.owner.userId, visibility: "public", likeCount: 0, shareCount: 0, createdAt: Date.now() }),
    );
    await w.owner.t.mutation(api.bookTags.set, { bookId: w.bookId, tags: ["sık", "seyrek", "sık"] });
    await w.owner.t.mutation(api.bookTags.set, { bookId: extra, tags: ["sık"] });
    expect(await w.t.query(api.bookTags.popularTags, {})).toEqual([
      { tag: "sık", count: 2 },
      { tag: "seyrek", count: 1 },
    ]);

    await w.t.run(async (ctx) => {
      for (let i = 0; i < 30; i++) await ctx.db.insert("bookTags", { bookId: w.bookId, tag: `bol${i}` });
    });
    expect(await w.t.query(api.bookTags.popularTags, {})).toHaveLength(24);
  });
});
