/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

async function publishedChapter(t: ReturnType<typeof setupTest>["t"], authApi: ReturnType<typeof setupTest>["authApi"]) {
  const { t: asAuthor } = await signInAsNewUser(t, authApi);
  const bookId = await asAuthor.mutation(api.books.create, { title: "Roman", visibility: "public" });
  const chapterId = await asAuthor.mutation(api.chapters.create, { bookId, title: "Bir", content: "{}", status: "published" });
  return { chapterId };
}

describe("bookmarks", () => {
  test("keeps the chosen look, and restyling moves nothing", async () => {
    const { t, authApi } = setupTest(modules);
    const { chapterId } = await publishedChapter(t, authApi);
    const { t: asReader } = await signInAsNewUser(t, authApi);

    await asReader.mutation(api.bookmarks.set, { chapterId, quote: "sis çöktü", before: "sabah", style: "star" });
    expect((await asReader.query(api.bookmarks.mine, { chapterId }))?.style).toBe("star");

    await asReader.mutation(api.bookmarks.restyle, { chapterId, style: "heart" });
    const restyled = await asReader.query(api.bookmarks.mine, { chapterId });
    expect(restyled).toMatchObject({ style: "heart", quote: "sis çöktü" });

    // Moving it without naming a look keeps the one it has.
    await asReader.mutation(api.bookmarks.set, { chapterId, quote: "iskele", before: "" });
    expect(await asReader.query(api.bookmarks.mine, { chapterId })).toMatchObject({ style: "heart", quote: "iskele" });
  });

  test("restyling never touches someone else's bookmark", async () => {
    const { t, authApi } = setupTest(modules);
    const { chapterId } = await publishedChapter(t, authApi);
    const { t: first } = await signInAsNewUser(t, authApi);
    const { t: second } = await signInAsNewUser(t, authApi);
    await first.mutation(api.bookmarks.set, { chapterId, quote: "bir", before: "", style: "flag" });

    await second.mutation(api.bookmarks.restyle, { chapterId, style: "feather" });
    expect((await first.query(api.bookmarks.mine, { chapterId }))?.style).toBe("flag");
    expect(await second.query(api.bookmarks.mine, { chapterId })).toBeNull();
  });
});
