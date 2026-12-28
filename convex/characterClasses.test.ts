/// <reference types="vite/client" />
import { expect, test } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

test("a writer sorts their own characters into classes, and nobody else can", async () => {
  const { t, authApi } = setupTest(modules);
  const { t: ada } = await signInAsNewUser(t, authApi);
  const { t: eve } = await signInAsNewUser(t, authApi);
  const entityId = await ada.mutation(api.entities.create, { kind: "character", name: "Gelio" });
  const classId = await ada.mutation(api.characterClasses.create, { name: "Altın Birlik", color: "amber", icon: "shield" });
  await ada.mutation(api.characterClasses.assign, { entityId, classId });
  expect((await ada.query(api.entities.listMine, {}))[0].class?.name).toBe("Altın Birlik");

  await expect(eve.mutation(api.characterClasses.update, { classId, name: "x" })).rejects.toThrow();
  await expect(eve.mutation(api.characterClasses.assign, { entityId, classId: null })).rejects.toThrow();
  await expect(eve.mutation(api.characterClasses.remove, { classId })).rejects.toThrow();

  await ada.mutation(api.characterClasses.remove, { classId });
  expect((await ada.query(api.entities.listMine, {}))[0].class).toBeNull();
});
