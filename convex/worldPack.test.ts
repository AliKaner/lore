/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

async function setup() {
  const { t, authApi } = setupTest(modules);
  const { t: asOwner } = await signInAsNewUser(t, authApi);
  const { t: asStranger } = await signInAsNewUser(t, authApi);
  const universe = await asOwner.mutation(api.worlds.create, { title: "Evren" });
  const planet = await asOwner.mutation(api.worlds.create, { title: "Gezegen", parentWorldId: universe });
  const selin = await asOwner.mutation(api.entities.create, { kind: "character", name: "Selin", worldId: universe });
  const harbor = await asOwner.mutation(api.entities.create, { kind: "place", name: "Liman", worldId: universe });
  const sword = await asOwner.mutation(api.entities.create, { kind: "weapon", name: "Kılıç", worldId: planet });
  const bookId = await asOwner.mutation(api.books.create, { title: "Kuzey", visibility: "private" });
  const inBook = async () => (await asOwner.query(api.entities.listForBook, { bookId })).map((entity) => entity._id).sort();
  return { asOwner, asStranger, universe, planet, selin, harbor, sword, bookId, inBook };
}

describe("packing a world into a writing", () => {
  test("the whole world goes in at once, and a second go adds nothing", async () => {
    const { asOwner, universe, selin, harbor, bookId, inBook } = await setup();
    const first = await asOwner.mutation(api.entities.attachWorldToBook, { worldId: universe, bookId });
    expect(first).toEqual({ added: 2, already: 0 });
    expect(await inBook()).toEqual([selin, harbor].sort());
    expect(await asOwner.mutation(api.entities.attachWorldToBook, { worldId: universe, bookId })).toEqual({ added: 0, already: 2 });
  });

  test("only the chosen kinds go in", async () => {
    const { asOwner, universe, harbor, bookId, inBook } = await setup();
    await asOwner.mutation(api.entities.attachWorldToBook, { worldId: universe, bookId, kinds: ["place"] });
    expect(await inBook()).toEqual([harbor]);
  });

  test("the worlds inside come along only when asked", async () => {
    const { asOwner, universe, sword, bookId, inBook } = await setup();
    await asOwner.mutation(api.entities.attachWorldToBook, { worldId: universe, bookId });
    expect(await inBook()).not.toContain(sword);
    expect(await asOwner.mutation(api.entities.attachWorldToBook, { worldId: universe, bookId, withInner: true })).toEqual({ added: 1, already: 2 });
    expect(await inBook()).toContain(sword);
  });

  test("nobody packs someone else's world, or into someone else's writing", async () => {
    const { asOwner, asStranger, universe, bookId } = await setup();
    await expect(asStranger.mutation(api.entities.attachWorldToBook, { worldId: universe, bookId })).rejects.toThrow();
    const theirs = await asStranger.mutation(api.books.create, { title: "Onun", visibility: "private" });
    await expect(asOwner.mutation(api.entities.attachWorldToBook, { worldId: universe, bookId: theirs })).rejects.toThrow();
  });
});
