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
