/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

describe("users.setShelfStyle", () => {
  test("the chosen look is what others see on the profile", async () => {
    const { t, authApi } = setupTest(modules);
    const writer = await signInAsNewUser(t, authApi);
    const style = { book: "leather", shelf: "wood", desk: "ink" } as const;
    await writer.t.mutation(api.users.setShelfStyle, { style });
    expect((await t.query(api.users.publicProfile, { userId: writer.userId }))?.shelfStyle).toEqual(style);
  });

  test("a signed-out visitor can't set one", async () => {
    const { t } = setupTest(modules);
    await expect(t.mutation(api.users.setShelfStyle, { style: { book: "framed", shelf: "light", desk: "card" } })).rejects.toThrow();
  });
});
