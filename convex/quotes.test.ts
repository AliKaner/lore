/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

const doc = (text: string) =>
  JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

describe("quotes", () => {
  test("a reader's quotes on a public chapter show on their profile; a private one is hidden from a stranger", async () => {
    const { t, authApi } = setupTest(modules);
    const owner = await signInAsNewUser(t, authApi);
    const reader = await signInAsNewUser(t, authApi);
    const stranger = await signInAsNewUser(t, authApi);

    const publicBookId = await owner.t.mutation(api.books.create, { title: "Açık", visibility: "public" });
    const publicChapterId = await owner.t.mutation(api.chapters.create, {
      bookId: publicBookId,
      title: "Bir",
      content: doc("Gün batarken kapıyı açtı."),
      status: "published",
    });
    const privateBookId = await owner.t.mutation(api.books.create, { title: "Gizli", visibility: "private" });
    const privateChapterId = await owner.t.mutation(api.chapters.create, {
      bookId: privateBookId,
      title: "İki",
      content: doc("Kimsenin görmediği bir satır."),
      status: "published",
    });

    await reader.t.mutation(api.quotes.add, { chapterId: publicChapterId, quote: "Gün batarken", before: "" });
    await owner.t.mutation(api.quotes.add, { chapterId: privateChapterId, quote: "Kimsenin görmediği", before: "" });

    const readerQuotesSeenByStranger = await stranger.t.query(api.quotes.forUser, { userId: reader.userId });
    expect(readerQuotesSeenByStranger).toHaveLength(1);
    expect(readerQuotesSeenByStranger[0].quote).toBe("Gün batarken");

    const ownerQuotesSeenByStranger = await stranger.t.query(api.quotes.forUser, { userId: owner.userId });
    expect(ownerQuotesSeenByStranger).toHaveLength(0);
    const ownerQuotesSeenByOwner = await owner.t.query(api.quotes.forUser, { userId: owner.userId });
    expect(ownerQuotesSeenByOwner).toHaveLength(1);
  });

  test("popular highlights tally every reader's matching underline, and stay empty for a chapter a visitor can't see", async () => {
    const { t, authApi } = setupTest(modules);
    const owner = await signInAsNewUser(t, authApi);
    const a = await signInAsNewUser(t, authApi);
    const b = await signInAsNewUser(t, authApi);
    const stranger = await signInAsNewUser(t, authApi);

    const bookId = await owner.t.mutation(api.books.create, { title: "Masal", visibility: "public" });
    const chapterId = await owner.t.mutation(api.chapters.create, {
      bookId,
      title: "Bir",
      content: doc("Rüzgâr pencereden içeri girdi ve mumu söndürdü."),
      status: "published",
    });

    await a.t.mutation(api.quotes.add, { chapterId, quote: "Rüzgâr pencereden", before: "" });
    await b.t.mutation(api.quotes.add, { chapterId, quote: "Rüzgâr pencereden", before: "" });
    await owner.t.mutation(api.quotes.add, { chapterId, quote: "mumu söndürdü", before: "" });

    const popular = await stranger.t.query(api.quotes.popularForChapter, { chapterId });
    expect(popular[0]).toMatchObject({ quote: "Rüzgâr pencereden", count: 2 });
    expect(popular[1]).toMatchObject({ quote: "mumu söndürdü", count: 1 });

    const privateBookId = await owner.t.mutation(api.books.create, { title: "Gizli defter", visibility: "private" });
    const privateChapterId = await owner.t.mutation(api.chapters.create, {
      bookId: privateBookId,
      title: "Tek",
      content: doc("Sadece bana ait bir satır."),
      status: "published",
    });
    await owner.t.mutation(api.quotes.add, { chapterId: privateChapterId, quote: "Sadece bana ait", before: "" });
    expect(await stranger.t.query(api.quotes.popularForChapter, { chapterId: privateChapterId })).toEqual([]);
    expect(await owner.t.query(api.quotes.popularForChapter, { chapterId: privateChapterId })).toHaveLength(1);
  });

  test("an underline keeps the colour it was made in; older ones read as sapphire; only its owner recolours or removes it", async () => {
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

    const rose = await reader.t.mutation(api.quotes.add, { chapterId, quote: "pencereden içeri", before: "Rüzgâr", color: "rose" });
    await reader.t.mutation(api.quotes.add, { chapterId, quote: "mumu söndürdü", before: "" });

    const kept = await reader.t.query(api.quotes.forChapter, { chapterId });
    expect(kept.find((q) => q._id === rose)?.color).toBe("rose");
    const listed = await reader.t.query(api.quotes.mine, {});
    expect(listed.find((q) => q.quote === "pencereden içeri")?.color).toBe("rose");
    expect(listed.find((q) => q.quote === "mumu söndürdü")?.color).toBe("sapphire");

    await reader.t.mutation(api.quotes.recolor, { quoteId: rose, color: "sage" });
    expect((await reader.t.query(api.quotes.forChapter, { chapterId })).find((q) => q._id === rose)?.color).toBe("sage");

    await expect(other.t.mutation(api.quotes.recolor, { quoteId: rose, color: "caramel" })).rejects.toThrow("Bu alıntıyı değiştiremezsin.");
    await expect(other.t.mutation(api.quotes.remove, { quoteId: rose })).rejects.toThrow("Bu alıntıyı silemezsin.");
    await expect(reader.t.mutation(api.quotes.add, { chapterId, quote: "pencereden içeri", before: "Rüzgâr" })).rejects.toThrow(
      "Bu satırın altı zaten çizili.",
    );
  });

  test("an underline that was removed can be made again (undo)", async () => {
    const { t, authApi } = setupTest(modules);
    const owner = await signInAsNewUser(t, authApi);
    const bookId = await owner.t.mutation(api.books.create, { title: "Masal", visibility: "public" });
    const chapterId = await owner.t.mutation(api.chapters.create, {
      bookId,
      title: "Bir",
      content: doc("Gün batarken kapıyı açtı."),
      status: "published",
    });
    const id = await owner.t.mutation(api.quotes.add, { chapterId, quote: "Gün batarken", before: "", color: "caramel" });
    await owner.t.mutation(api.quotes.remove, { quoteId: id });
    expect(await owner.t.query(api.quotes.forChapter, { chapterId })).toHaveLength(0);
    await owner.t.mutation(api.quotes.add, { chapterId, quote: "Gün batarken", before: "", color: "caramel" });
    expect(await owner.t.query(api.quotes.forChapter, { chapterId })).toHaveLength(1);
  });
});
