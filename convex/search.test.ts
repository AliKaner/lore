/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api, internal, components } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

describe("search", () => {
  test("a short search finds nothing", async () => {
    const { t } = setupTest(modules);
    expect(await t.query(api.search.all, { text: "a" })).toEqual({ users: [], books: [], worlds: [], entities: [] });
  });

  test("finds writers by the start of their username, once it is copied over", async () => {
    const { t, authApi } = setupTest(modules);
    const { userId } = await signInAsNewUser(t, authApi);
    await t.run((ctx) => ctx.runMutation(components.authUsername.public.setUsername, { userId, username: "metecan" }));
    expect(await t.query(api.search.all, { text: "mete" })).toMatchObject({ users: [] });
    await t.mutation(internal.users.mirrorUsername, { userId });
    const found = await t.query(api.search.all, { text: "@mete" });
    expect(found.users.map((u) => u.username)).toEqual(["metecan"]);
  });

  test("a stranger finds public writings, never private ones; the owner finds both", async () => {
    const { t, authApi } = setupTest(modules);
    const { t: asOwner } = await signInAsNewUser(t, authApi);
    const { t: asStranger } = await signInAsNewUser(t, authApi);
    await asOwner.mutation(api.books.create, { title: "Karanlık Orman", visibility: "public" });
    await asOwner.mutation(api.books.create, { title: "Karanlık Günlük", visibility: "private" });

    const seen = await asStranger.query(api.search.all, { text: "karanlık" });
    expect(seen.books.map((b) => b.title)).toEqual(["Karanlık Orman"]);

    const mine = await asOwner.query(api.search.all, { text: "karanlık" });
    expect(mine.books.map((b) => b.title).sort()).toEqual(["Karanlık Günlük", "Karanlık Orman"]);
    expect(mine.books.every((b) => b.mine)).toBe(true);
  });

  test("worlds and entries are only the signed-in writer's own, and the limit holds", async () => {
    const { t, authApi } = setupTest(modules);
    const { t: asOwner, userId } = await signInAsNewUser(t, authApi);
    const { t: asStranger } = await signInAsNewUser(t, authApi);
    await t.run(async (ctx) => {
      await ctx.db.insert("worlds", { ownerId: userId, title: "Zümrüt Diyarı", createdAt: 1, updatedAt: 1 });
      await ctx.db.insert("entities", {
        kind: "character", name: "Zümrüt Kral", fields: {}, custom: [], images: [], creatorId: userId, createdAt: 1, updatedAt: 1,
      });
      for (let i = 0; i < 4; i++) {
        await ctx.db.insert("books", {
          title: `Zümrüt ${i}`, ownerId: userId, visibility: "public", likeCount: 0, shareCount: 0, createdAt: 1,
        });
      }
    });
    const mine = await asOwner.query(api.search.all, { text: "zümrüt", limit: 2 });
    expect(mine.worlds.map((w) => w.title)).toEqual(["Zümrüt Diyarı"]);
    expect(mine.entities.map((e) => e.name)).toEqual(["Zümrüt Kral"]);
    expect(mine.books).toHaveLength(2);

    const theirs = await asStranger.query(api.search.all, { text: "zümrüt" });
    expect(theirs.worlds).toEqual([]);
    expect(theirs.entities).toEqual([]);
    expect(theirs.books.length).toBe(4);
  });
});

const doc = (...paragraphs: string[]) =>
  JSON.stringify({ type: "doc", content: paragraphs.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })) });

const joined = (parts: { text: string; hit: boolean }[]) => parts.map((p) => p.text).join("");

describe("search inside texts", () => {
  async function world() {
    const { t, authApi } = setupTest(modules);
    const owner = await signInAsNewUser(t, authApi);
    const stranger = await signInAsNewUser(t, authApi);
    const publicBook = await owner.t.mutation(api.books.create, { title: "Açık Kitap", visibility: "public" });
    const publicChapter = await owner.t.mutation(api.chapters.create, {
      bookId: publicBook,
      title: "Liman",
      content: doc("Gece boyunca fener denizin üstünde yandı ve kimse uyumadı."),
      status: "published",
    });
    return { t, authApi, owner, stranger, publicBook, publicChapter };
  }

  test("finds a phrase in a public chapter with the matched words marked", async () => {
    const { stranger, publicBook, publicChapter } = await world();
    const hits = await stranger.t.query(api.search.texts, { text: "fener denizin" });
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ kind: "chapter", chapterId: publicChapter, bookId: publicBook, bookTitle: "Açık Kitap", chapterTitle: "Liman", mine: false, adult: false });
    expect(joined(hits[0].snippet)).toContain("fener denizin üstünde");
    expect(hits[0].snippet.filter((p) => p.hit).map((p) => p.text)).toEqual(["fener", "denizin"]);
    expect(await stranger.t.query(api.search.texts, { text: "a" })).toEqual([]);
    expect(await stranger.t.query(api.search.texts, { text: "kayıp sözcük" })).toEqual([]);
  });

  test("a private writing's text is found by its owner only, and a signed-out visitor sees only public text", async () => {
    const { t, owner, stranger } = await world();
    const privateBook = await owner.t.mutation(api.books.create, { title: "Gizli", visibility: "private" });
    await owner.t.mutation(api.chapters.create, { bookId: privateBook, title: "Sır", content: doc("Mercanköşk kokusu sinmişti odaya."), status: "published" });
    expect(await stranger.t.query(api.search.texts, { text: "mercanköşk" })).toEqual([]);
    expect(await t.query(api.search.texts, { text: "mercanköşk" })).toEqual([]);
    expect(await stranger.t.query(api.search.texts, { text: "mercanköşk", bookId: privateBook })).toEqual([]);
    const mine = await owner.t.query(api.search.texts, { text: "mercanköşk" });
    expect(mine.map((h) => [h.chapterTitle, h.mine])).toEqual([["Sır", true]]);
    expect((await owner.t.query(api.search.texts, { text: "mercanköşk", bookId: privateBook }))).toHaveLength(1);
    expect(await t.query(api.search.texts, { text: "fener" })).toHaveLength(1);
  });

  test("a draft is the author's alone, even in a public writing", async () => {
    const { owner, stranger, publicBook, publicChapter } = await world();
    await owner.t.mutation(api.chapters.create, { bookId: publicBook, parentChapterId: publicChapter, title: "Taslak", content: doc("Yarım kalmış kehribar cümlesi."), status: "draft" });
    expect(await stranger.t.query(api.search.texts, { text: "kehribar" })).toEqual([]);
    expect(await stranger.t.query(api.search.texts, { text: "kehribar", bookId: publicBook })).toEqual([]);
    expect(await owner.t.query(api.search.texts, { text: "kehribar" })).toHaveLength(1);
    expect(await owner.t.query(api.search.texts, { text: "kehribar", bookId: publicBook })).toHaveLength(1);
  });

  test("a trashed writing drops out of the global search", async () => {
    const { owner, stranger, publicBook } = await world();
    await owner.t.mutation(api.books.remove, { bookId: publicBook });
    expect(await stranger.t.query(api.search.texts, { text: "fener" })).toEqual([]);
    expect(await owner.t.query(api.search.texts, { text: "fener" })).toEqual([]);
  });

  test("author notes stay out of the search, the words they sit on do not", async () => {
    const { owner, stranger, publicBook, publicChapter } = await world();
    const withNote = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Kapı " },
            { type: "text", text: "gıcırdadı", marks: [{ type: "authorNote", attrs: { note: "bunu sonra düzelt kıskançlık" } }] },
          ],
        },
      ],
    });
    await owner.t.mutation(api.chapters.update, { chapterId: publicChapter, content: withNote });
    expect(await owner.t.query(api.search.texts, { text: "kıskançlık" })).toEqual([]);
    expect(await stranger.t.query(api.search.texts, { text: "kıskançlık", bookId: publicBook })).toEqual([]);
    expect(await stranger.t.query(api.search.texts, { text: "gıcırdadı" })).toHaveLength(1);
  });

  test("the search follows the text when a chapter is edited", async () => {
    const { owner, stranger, publicChapter } = await world();
    await owner.t.mutation(api.chapters.update, { chapterId: publicChapter, content: doc("Artık yalnızca yıldızlar kaldı.") });
    expect(await stranger.t.query(api.search.texts, { text: "fener" })).toEqual([]);
    expect(await stranger.t.query(api.search.texts, { text: "yıldızlar" })).toHaveLength(1);
    // A new title leaves the words alone.
    await owner.t.mutation(api.chapters.update, { chapterId: publicChapter, title: "Yıldız" });
    expect(await stranger.t.query(api.search.texts, { text: "yıldızlar" })).toHaveLength(1);
  });

  test("a +18 writing's snippet is only for those who wrote it", async () => {
    const { owner, stranger } = await world();
    const adultBook = await owner.t.mutation(api.books.create, { title: "Yetişkin", visibility: "public", adult: true });
    await owner.t.mutation(api.chapters.create, { bookId: adultBook, title: "Bir", content: doc("Nergis kokulu bir akşamdı."), status: "published" });
    const seen = await stranger.t.query(api.search.texts, { text: "nergis" });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ adult: true, chapterTitle: "Bir", snippet: [] });
    const mine = await owner.t.query(api.search.texts, { text: "nergis" });
    expect(joined(mine[0].snippet)).toContain("Nergis kokulu");
  });

  test("a +18 or smut writing stays in the results with its marks, to everyone", async () => {
    const { owner, stranger } = await world();
    await owner.t.mutation(api.books.create, { title: "Pembe Fener", visibility: "public", adult: true });
    const explicit = await owner.t.mutation(api.books.create, { title: "Kızıl Fener", visibility: "public", smut: true });
    await owner.t.mutation(api.chapters.create, { bookId: explicit, title: "Bir", content: doc("Mercan kokulu bir akşamdı."), status: "published" });
    const { books } = await stranger.t.query(api.search.all, { text: "fener" });
    expect(books.map((b) => [b.title, b.adult, b.smut]).sort()).toEqual([["Kızıl Fener", true, true], ["Pembe Fener", true, false]]);
    const [hit] = await stranger.t.query(api.search.texts, { text: "mercan" });
    expect(hit).toMatchObject({ adult: true, smut: true, snippet: [] });
  });

  test("a project's documents are found by the owner, in all or in that project, and by nobody else while it is private", async () => {
    const { t, authApi, owner, stranger } = await world();
    const project = await owner.t.mutation(api.books.create, { title: "Proje", kind: "project", visibility: "private" });
    const item = await owner.t.mutation(api.projects.create, { bookId: project, type: "doc", title: "Not" });
    await owner.t.mutation(api.projects.saveContent, { itemId: item, content: doc("Haritada zeytinlik vadisi işaretli.") });

    const all = await owner.t.query(api.search.texts, { text: "zeytinlik" });
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ kind: "doc", projectItemId: item, bookId: project, chapterTitle: "Not", mine: true });
    expect(await owner.t.query(api.search.texts, { text: "zeytinlik", bookId: project })).toHaveLength(1);
    expect(await stranger.t.query(api.search.texts, { text: "zeytinlik" })).toEqual([]);
    expect(await stranger.t.query(api.search.texts, { text: "zeytinlik", bookId: project })).toEqual([]);

    // Once it is public, its readers find the text in that project alone.
    await owner.t.mutation(api.books.update, { bookId: project, visibility: "public" });
    expect(await stranger.t.query(api.search.texts, { text: "zeytinlik", bookId: project })).toHaveLength(1);
    expect(await stranger.t.query(api.search.texts, { text: "zeytinlik" })).toEqual([]);
    // A rewrite moves the words.
    await owner.t.mutation(api.projects.saveContent, { itemId: item, content: doc("Şimdi yalnız çınar kaldı.") });
    expect(await owner.t.query(api.search.texts, { text: "zeytinlik" })).toEqual([]);
    expect(await owner.t.query(api.search.texts, { text: "çınar" })).toHaveLength(1);
    const { t: other } = await signInAsNewUser(t, authApi);
    expect(await other.query(api.search.texts, { text: "çınar", bookId: project })).toHaveLength(1);
  });

  test("the backfill gives older chapters their searchable words", async () => {
    const { t, stranger, publicBook, publicChapter } = await world();
    await t.run((ctx) => ctx.db.patch(publicChapter, { searchText: undefined }));
    expect(await stranger.t.query(api.search.texts, { text: "fener", bookId: publicBook })).toEqual([]);
    await t.mutation(internal.migrations.backfillSearchText, {});
    await t.finishAllScheduledFunctions(() => {});
    expect(await stranger.t.query(api.search.texts, { text: "fener", bookId: publicBook })).toHaveLength(1);
  });

  test("the limit holds", async () => {
    const { owner, publicBook, publicChapter } = await world();
    for (let i = 0; i < 4; i++) {
      await owner.t.mutation(api.chapters.create, { bookId: publicBook, parentChapterId: publicChapter, title: `Dal ${i}`, content: doc("fener yandı"), status: "published" });
    }
    expect(await owner.t.query(api.search.texts, { text: "fener", limit: 3 })).toHaveLength(3);
  });
});
