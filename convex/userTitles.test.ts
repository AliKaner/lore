/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

describe("profile titles and shelf", () => {
  test("a title is given from the back office and shows in a fixed order; only open writings stand on the shelf", async () => {
    const { t, authApi } = setupTest(modules);
    const writer = await signInAsNewUser(t, authApi);
    const visitor = await signInAsNewUser(t, authApi);

    expect(await visitor.t.query(api.userTitles.forUser, { userId: writer.userId })).toEqual([]);
    expect(await t.mutation(internal.userTitles.grantByUsername, { username: "yok", title: "admin" })).toEqual({ done: false, reason: "no such user" });

    await t.run(async (ctx) => {
      await ctx.db.insert("userTitles", { userId: writer.userId, title: "betaTester", grantedAt: 1 });
      await ctx.db.insert("userTitles", { userId: writer.userId, title: "admin", grantedAt: 2 });
    });
    expect(await visitor.t.query(api.userTitles.forUser, { userId: writer.userId })).toEqual(["admin", "betaTester"]);

    await writer.t.mutation(api.books.create, { title: "Açık", visibility: "public" });
    await writer.t.mutation(api.books.create, { title: "Gizli", visibility: "private" });
    const shelf = await visitor.t.query(api.books.listPublicByOwner, { userId: writer.userId });
    expect(shelf.map((b) => b.title)).toEqual(["Açık"]);
  });
});
