/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

const doc = (text: string) =>
  JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

describe("postits", () => {
  test("a post-it keeps its colour, name and words, and only its reader sees and removes it", async () => {
    const { t, authApi } = setupTest(modules);
    const owner = await signInAsNewUser(t, authApi);
    const reader = await signInAsNewUser(t, authApi);
    const other = await signInAsNewUser(t, authApi);

    const bookId = await owner.t.mutation(api.books.create, { title: "Masal", visibility: "public" });
    const chapterId = await owner.t.mutation(api.chapters.create, {
      bookId,
      title: "Bir",
      content: doc("Rüzgâr pencereden içeri girdi ve mumu söndürdü."),
      status: "published",
    });

    const id = await reader.t.mutation(api.postits.add, {
      chapterId,
      quote: "mumu söndürdü",
      before: "",
      color: "rose",
      name: "  güzel replik ",
      body: " hatırla ",
    });

    const mine = await reader.t.query(api.postits.forChapter, { chapterId });
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ _id: id, color: "rose", name: "güzel replik", body: "hatırla", quote: "mumu söndürdü" });
    expect(await other.t.query(api.postits.forChapter, { chapterId })).toEqual([]);

    const listed = await reader.t.query(api.postits.mine, {});
    expect(listed[0]).toMatchObject({ color: "rose", name: "güzel replik", bookTitle: "Masal", chapterTitle: "Bir" });

    await expect(other.t.mutation(api.postits.remove, { postitId: id })).rejects.toThrow("Bu postiti silemezsin.");
    await reader.t.mutation(api.postits.remove, { postitId: id });
    expect(await reader.t.query(api.postits.forChapter, { chapterId })).toEqual([]);
  });

  test("a post-it needs words to sit on and a name", async () => {
    const { t, authApi } = setupTest(modules);
    const owner = await signInAsNewUser(t, authApi);
    const bookId = await owner.t.mutation(api.books.create, { title: "Masal", visibility: "public" });
    const chapterId = await owner.t.mutation(api.chapters.create, {
      bookId,
      title: "Bir",
      content: doc("Gün batarken kapıyı açtı."),
      status: "published",
    });
    await expect(
      owner.t.mutation(api.postits.add, { chapterId, quote: "   ", before: "", color: "caramel", name: "ad" }),
    ).rejects.toThrow("Postiti koyacağın bir yer seç.");
    await expect(
      owner.t.mutation(api.postits.add, { chapterId, quote: "Gün batarken", before: "", color: "caramel", name: "  " }),
    ).rejects.toThrow("Postite bir ad ver.");
  });

  test("a reader can leave 40 post-its, then must remove one", async () => {
    const { t, authApi } = setupTest(modules);
    const owner = await signInAsNewUser(t, authApi);
    const bookId = await owner.t.mutation(api.books.create, { title: "Masal", visibility: "public" });
    const chapterId = await owner.t.mutation(api.chapters.create, {
      bookId,
      title: "Bir",
      content: doc("Gün batarken kapıyı açtı."),
      status: "published",
    });
    for (let i = 0; i < 40; i++) {
      await owner.t.mutation(api.postits.add, { chapterId, quote: `Gün ${i}`, before: "", color: "sage", name: `not ${i}` });
    }
    await expect(
      owner.t.mutation(api.postits.add, { chapterId, quote: "Gün batarken", before: "", color: "sage", name: "fazla" }),
    ).rejects.toThrow("Postitlerin doldu; yeni biri için önce birini kaldır.");
  });
});
