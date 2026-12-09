/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api, components, internal } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";
import { USER_TITLES } from "./userTitleKinds";

const modules = import.meta.glob("./**/*.ts");

async function named(username: string) {
  const { t, authApi } = setupTest(modules);
  const user = await signInAsNewUser(t, authApi);
  await t.run((ctx) => ctx.runMutation(components.authUsername.public.setUsername, { userId: user.userId, username }));
  return { t, authApi, userId: user.userId };
}

describe("userTitles.grantByUsername / revokeByUsername", () => {
  test("grant then revoke round-trips through the public listing", async () => {
    const { t, userId } = await named("ayse");
    expect(await t.mutation(internal.userTitles.grantByUsername, { username: "ayse", title: "betaTester" })).toEqual({ done: true, reason: "" });
    expect(await t.query(api.userTitles.forUser, { userId })).toEqual(["betaTester"]);
    expect(await t.mutation(internal.userTitles.revokeByUsername, { username: "ayse", title: "betaTester" })).toEqual({ done: true, reason: "" });
    expect(await t.query(api.userTitles.forUser, { userId })).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("userTitles").collect())).toHaveLength(0);
  });

  test("granting twice keeps one row; revoking twice reports nothing to remove", async () => {
    const { t, userId } = await named("ayse");
    await t.mutation(internal.userTitles.grantByUsername, { username: "ayse", title: "vip" });
    const again = await t.mutation(internal.userTitles.grantByUsername, { username: "ayse", title: "vip" });
    expect(again.done).toBe(false);
    expect(await t.run((ctx) => ctx.db.query("userTitles").withIndex("by_user", (q) => q.eq("userId", userId)).collect())).toHaveLength(1);

    await t.mutation(internal.userTitles.revokeByUsername, { username: "ayse", title: "vip" });
    const twice = await t.mutation(internal.userTitles.revokeByUsername, { username: "ayse", title: "vip" });
    expect(twice.done).toBe(false);
  });

  test("revoking a title the user lacks, or from an unknown user, is a no-op that says why", async () => {
    const { t, userId } = await named("ayse");
    await t.mutation(internal.userTitles.grantByUsername, { username: "ayse", title: "founder" });
    const lacking = await t.mutation(internal.userTitles.revokeByUsername, { username: "ayse", title: "admin" });
    const unknown = await t.mutation(internal.userTitles.revokeByUsername, { username: "yok", title: "founder" });
    expect(lacking.done).toBe(false);
    expect(unknown.done).toBe(false);
    expect(lacking.reason).not.toBe(unknown.reason);
    expect(await t.query(api.userTitles.forUser, { userId })).toEqual(["founder"]);
  });

  test("revoking one title leaves the others, and another user's same title", async () => {
    const { t, authApi, userId } = await named("ayse");
    const other = await signInAsNewUser(t, authApi);
    await t.run((ctx) => ctx.runMutation(components.authUsername.public.setUsername, { userId: other.userId, username: "bora" }));
    for (const username of ["ayse", "bora"]) {
      for (const title of ["admin", "editor", "vip"] as const) await t.mutation(internal.userTitles.grantByUsername, { username, title });
    }
    await t.mutation(internal.userTitles.revokeByUsername, { username: "ayse", title: "editor" });
    expect(await t.query(api.userTitles.forUser, { userId })).toEqual(["admin", "vip"]);
    expect(await t.query(api.userTitles.forUser, { userId: other.userId })).toEqual(["admin", "editor", "vip"]);
  });

  test("a title outside the known set is rejected by validation", async () => {
    const { t } = await named("ayse");
    await expect(
      t.mutation(internal.userTitles.grantByUsername, { username: "ayse", title: "god" as unknown as (typeof USER_TITLES)[number] }),
    ).rejects.toThrow();
  });

  test("forUser returns every title in the canonical order whatever order they were granted in", async () => {
    const { t, userId } = await named("ayse");
    for (const title of [...USER_TITLES].reverse()) await t.mutation(internal.userTitles.grantByUsername, { username: "ayse", title });
    expect(await t.query(api.userTitles.forUser, { userId })).toEqual([...USER_TITLES]);
  });
});
