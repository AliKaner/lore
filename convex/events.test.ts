/// <reference types="vite/client" />
import { expect, test } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

test("timeline events can belong to a world without belonging to a book", async () => {
  const { t, authApi } = setupTest(modules);
  const { t: owner } = await signInAsNewUser(t, authApi);
  const worldId = await owner.mutation(api.worlds.create, { title: "Kıyı Dünyası" });
  const characterId = await owner.mutation(api.entities.create, { kind: "character", name: "Ada", worldId });
  await owner.mutation(api.events.create, { title: "İlk şehir kuruldu", year: 1, worldId, entityIds: [characterId] });
  const events = await owner.query(api.events.list, { worldId });
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({ title: "İlk şehir kuruldu", worldId, bookId: null, worldTitle: "Kıyı Dünyası" });
});

test("a timeline rejects a book that is not linked to the selected world", async () => {
  const { t, authApi } = setupTest(modules);
  const { t: owner } = await signInAsNewUser(t, authApi);
  const worldId = await owner.mutation(api.worlds.create, { title: "Kıyı Dünyası" });
  const bookId = await owner.mutation(api.books.create, { title: "Bağımsız kitap", visibility: "private" });
  await expect(owner.mutation(api.events.create, { title: "Yanlış bağ", worldId, bookId })).rejects.toThrow();
});
