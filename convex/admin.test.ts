/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api, components, internal } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

async function named(username: string) {
  const { t, authApi } = setupTest(modules);
  const user = await signInAsNewUser(t, authApi);
  await t.run((ctx) => ctx.runMutation(components.authUsername.public.setUsername, { userId: user.userId, username }));
  return { t, authApi, userId: user.userId };
}

describe("admin.setAdmin", () => {
  test("makes a user an admin and takes it away again", async () => {
    const { t, userId } = await named("ayse");
    expect((await t.run((ctx) => ctx.db.get(userId)))?.isAdmin).toBeUndefined();
    expect(await t.mutation(internal.admin.setAdmin, { username: "ayse", isAdmin: true })).toBeNull();
    expect((await t.run((ctx) => ctx.db.get(userId)))?.isAdmin).toBe(true);
    await t.mutation(internal.admin.setAdmin, { username: "ayse", isAdmin: false });
    expect((await t.run((ctx) => ctx.db.get(userId)))?.isAdmin).toBe(false);
  });

  test("accepts a leading @ and surrounding spaces", async () => {
    const { t, userId } = await named("ayse");
    await t.mutation(internal.admin.setAdmin, { username: "  @ayse ", isAdmin: true });
    expect((await t.run((ctx) => ctx.db.get(userId)))?.isAdmin).toBe(true);
  });

  test("an unknown username throws and changes no one", async () => {
    const { t, userId } = await named("ayse");
    await expect(t.mutation(internal.admin.setAdmin, { username: "yok", isAdmin: true })).rejects.toThrow();
    expect((await t.run((ctx) => ctx.db.get(userId)))?.isAdmin).toBeUndefined();
  });
});

describe("admin gate (isAdmin / requireAdmin through plus.grant)", () => {
  test("only a live admin passes; the flag of a deleted account or a plain user does not", async () => {
    const { t, authApi, userId: target } = await named("hedef");
    const admin = await signInAsNewUser(t, authApi);
    const plain = await signInAsNewUser(t, authApi);
    await t.run((ctx) => ctx.db.patch(admin.userId, { isAdmin: true }));

    await expect(plain.t.mutation(api.plus.grant, { userId: target })).rejects.toThrow();
    await expect(t.mutation(api.plus.grant, { userId: target })).rejects.toThrow();
    await admin.t.mutation(api.plus.grant, { userId: target });
    expect((await t.run((ctx) => ctx.db.query("memberships").collect())).map((m) => m.userId)).toEqual([target]);

    // The same admin, once deleted, loses the power.
    await t.run((ctx) => ctx.db.patch(admin.userId, { deletedAt: Date.now() }));
    await expect(admin.t.mutation(api.plus.revoke, { userId: target })).rejects.toThrow();
  });

  test("plus.mine reports the admin flag only for admins", async () => {
    const { t, authApi } = setupTest(modules);
    const admin = await signInAsNewUser(t, authApi);
    const plain = await signInAsNewUser(t, authApi);
    await t.run((ctx) => ctx.db.patch(admin.userId, { isAdmin: true }));
    expect((await admin.t.query(api.plus.mine, {})).isAdmin).toBe(true);
    expect((await plain.t.query(api.plus.mine, {})).isAdmin).toBe(false);
    expect((await t.query(api.plus.mine, {})).isAdmin).toBe(false);
  });
});
