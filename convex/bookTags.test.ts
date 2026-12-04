/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

describe("book tags", () => {
  test("only the owner can set tags, and a search finds only public books with that tag", async () => {
    const { t, authApi } = setupTest(modules);
    const owner = await signInAsNewUser(t, authApi);
    const stranger = await signInAsNewUser(t, authApi);

    const publicBookId = await owner.t.mutation(api.books.create, { title: "Açık", visibility: "public" });
    const privateBookId = await owner.t.mutation(api.books.create, { title: "Gizli", visibility: "private" });

    await expect(
      stranger.t.mutation(api.bookTags.set, { bookId: publicBookId, tags: ["zaman yolculuğu"] }),
    ).rejects.toThrow();

    await owner.t.mutation(api.bookTags.set, { bookId: publicBookId, tags: ["Zaman Yolculuğu", " zaman yolculuğu "] });
    await owner.t.mutation(api.bookTags.set, { bookId: privateBookId, tags: ["zaman yolculuğu"] });

    expect(await owner.t.query(api.bookTags.forBook, { bookId: publicBookId })).toEqual(["zaman yolculuğu"]);

    const results = await stranger.t.query(api.bookTags.searchPublic, { tag: "Zaman Yolculuğu" });
    expect(results.map((b) => b._id)).toEqual([publicBookId]);
  });

  test("setting tags replaces the old list and respects the per-book cap", async () => {
    const { t, authApi } = setupTest(modules);
    const owner = await signInAsNewUser(t, authApi);
    const bookId = await owner.t.mutation(api.books.create, { title: "Kitap", visibility: "public" });

    await owner.t.mutation(api.bookTags.set, { bookId, tags: ["a", "b"] });
    await owner.t.mutation(api.bookTags.set, { bookId, tags: ["c"] });
    expect(await owner.t.query(api.bookTags.forBook, { bookId })).toEqual(["c"]);

    await owner.t.mutation(api.bookTags.set, { bookId, tags: Array.from({ length: 20 }, (_, i) => `tag${i}`) });
    expect((await owner.t.query(api.bookTags.forBook, { bookId })).length).toBeLessThanOrEqual(8);
  });

  test("popular tags only count public books, tallied by how many books carry them", async () => {
    const { t, authApi } = setupTest(modules);
    const owner = await signInAsNewUser(t, authApi);

    const bookA = await owner.t.mutation(api.books.create, { title: "A", visibility: "public" });
    const bookB = await owner.t.mutation(api.books.create, { title: "B", visibility: "public" });
    const privateBook = await owner.t.mutation(api.books.create, { title: "Gizli", visibility: "private" });

    await owner.t.mutation(api.bookTags.set, { bookId: bookA, tags: ["zaman yolculuğu", "aşk"] });
    await owner.t.mutation(api.bookTags.set, { bookId: bookB, tags: ["zaman yolculuğu"] });
    await owner.t.mutation(api.bookTags.set, { bookId: privateBook, tags: ["zaman yolculuğu", "gizli etiket"] });

    const popular = await owner.t.query(api.bookTags.popularTags, {});
    const byTag = Object.fromEntries(popular.map((p) => [p.tag, p.count]));
    expect(byTag["zaman yolculuğu"]).toBe(2);
    expect(byTag["aşk"]).toBe(1);
    expect(byTag["gizli etiket"]).toBeUndefined();
  });
});
