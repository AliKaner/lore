/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

async function writer() {
  const { t, authApi } = setupTest(modules);
  const { t: asOwner } = await signInAsNewUser(t, authApi);
  return { t, authApi, asOwner };
}

describe("a world for every book", () => {
  test("a new book gets a world with its own name, and its characters live there", async () => {
    const { asOwner } = await writer();
    const bookId = await asOwner.mutation(api.books.create, { title: "Kuzey Rüzgârı", visibility: "private" });

    const worlds = await asOwner.query(api.worlds.listForBook, { bookId });
    expect(worlds.map((world) => world.title)).toEqual(["Kuzey Rüzgârı"]);

    const characterId = await asOwner.mutation(api.entities.create, { kind: "character", name: "Selin", bookId });
    const world = await asOwner.query(api.worlds.get, { worldId: worlds[0]._id });
    expect(world?.entities.map((entity) => entity._id)).toEqual([characterId]);
  });

  test("a world's linked +18 writing is marked in its list of books", async () => {
    const { asOwner } = await writer();
    const plain = await asOwner.mutation(api.books.create, { title: "Düz", visibility: "private" });
    const explicit = await asOwner.mutation(api.books.create, { title: "Kızıl", visibility: "private", smut: true });
    const [world] = await asOwner.query(api.worlds.listForBook, { bookId: explicit });
    await asOwner.mutation(api.worlds.attachBook, { worldId: world._id, bookId: plain });
    const shown = await asOwner.query(api.worlds.get, { worldId: world._id });
    expect(shown?.books.map((b) => [b.title, b.adult, b.smut]).sort()).toEqual([["Düz", false, false], ["Kızıl", true, true]]);
  });

  test("renaming the book renames its own world, until the world gets a name of its own", async () => {
    const { asOwner } = await writer();
    const bookId = await asOwner.mutation(api.books.create, { title: "Taslak", visibility: "private" });
    await asOwner.mutation(api.books.update, { bookId, title: "Kıyı" });
    expect((await asOwner.query(api.worlds.listForBook, { bookId }))[0].title).toBe("Kıyı");

    const worldId = (await asOwner.query(api.worlds.listForBook, { bookId }))[0]._id;
    await asOwner.mutation(api.worlds.update, { worldId, title: "Kıyı Dünyası" });
    await asOwner.mutation(api.books.update, { bookId, title: "Kıyı II" });
    expect((await asOwner.query(api.worlds.listForBook, { bookId }))[0].title).toBe("Kıyı Dünyası");
  });

  test("linking a book to a bigger world brings its characters along", async () => {
    const { asOwner } = await writer();
    const bookId = await asOwner.mutation(api.books.create, { title: "Bir", visibility: "private" });
    const characterId = await asOwner.mutation(api.entities.create, { kind: "character", name: "Ada", bookId });
    const universe = await asOwner.mutation(api.worlds.create, { title: "Evren" });
    await asOwner.mutation(api.worlds.attachBook, { worldId: universe, bookId });
    expect((await asOwner.query(api.worlds.get, { worldId: universe }))?.entities.map((entity) => entity._id)).toEqual([characterId]);
  });
});

describe("nested worlds", () => {
  test("a world can sit inside another, but never inside itself", async () => {
    const { asOwner } = await writer();
    const universe = await asOwner.mutation(api.worlds.create, { title: "Evren" });
    const planet = await asOwner.mutation(api.worlds.create, { title: "Gezegen", parentWorldId: universe });
    const country = await asOwner.mutation(api.worlds.create, { title: "Ülke", parentWorldId: planet });

    const inside = await asOwner.query(api.worlds.get, { worldId: country });
    expect(inside?.path.map((world) => world.title)).toEqual(["Evren", "Gezegen"]);
    expect((await asOwner.query(api.worlds.get, { worldId: universe }))?.children.map((world) => world.title)).toEqual(["Gezegen"]);

    await expect(asOwner.mutation(api.worlds.update, { worldId: universe, parentWorldId: country })).rejects.toThrow(
      "Bir dünya kendi içindeki bir dünyanın içine konamaz.",
    );
    await expect(asOwner.mutation(api.worlds.update, { worldId: planet, parentWorldId: planet })).rejects.toThrow();

    await asOwner.mutation(api.worlds.update, { worldId: country, parentWorldId: null });
    expect((await asOwner.query(api.worlds.get, { worldId: country }))?.path).toEqual([]);
  });

  test("a world can't go inside someone else's", async () => {
    const { t, authApi, asOwner } = await writer();
    const mine = await asOwner.mutation(api.worlds.create, { title: "Benim" });
    const { t: other } = await signInAsNewUser(t, authApi);
    await expect(other.mutation(api.worlds.create, { title: "Yabancı", parentWorldId: mine })).rejects.toThrow(
      "Bu dünyanın içine koyamazsın.",
    );
  });
});

describe("the universe on a book's page", () => {
  test("readers see the characters and the events of the world, but not another book's events", async () => {
    const { t, authApi, asOwner } = await writer();
    const bookId = await asOwner.mutation(api.books.create, { title: "Bir", visibility: "public" });
    const otherBook = await asOwner.mutation(api.books.create, { title: "İki", visibility: "public" });
    const universe = await asOwner.mutation(api.worlds.create, { title: "Evren" });
    await asOwner.mutation(api.worlds.attachBook, { worldId: universe, bookId });
    await asOwner.mutation(api.worlds.attachBook, { worldId: universe, bookId: otherBook });
    await asOwner.mutation(api.entities.create, { kind: "character", name: "Ada", bookId });
    await asOwner.mutation(api.events.create, { title: "Savaş başladı", year: 10, worldId: universe });
    await asOwner.mutation(api.events.create, { title: "İkinci kitabın sırrı", year: 20, worldId: universe, bookId: otherBook });

    const { t: reader } = await signInAsNewUser(t, authApi);
    const seen = await reader.query(api.worlds.universeOfBook, { bookId });
    expect(seen.entities.map((entity) => entity.name)).toEqual(["Ada"]);
    expect(seen.events.map((event) => event.title)).toEqual(["Savaş başladı"]);
    expect(seen.worlds.map((world) => world.title).sort()).toEqual(["Bir", "Evren"]);
  });

  test("a private book's universe stays private", async () => {
    const { t, authApi, asOwner } = await writer();
    const bookId = await asOwner.mutation(api.books.create, { title: "Gizli", visibility: "private" });
    await asOwner.mutation(api.entities.create, { kind: "character", name: "Sır", bookId });
    const { t: stranger } = await signInAsNewUser(t, authApi);
    expect(await stranger.query(api.worlds.universeOfBook, { bookId })).toEqual({ worlds: [], entities: [], events: [] });
  });
});

describe("backfill", () => {
  test("a writing made before worlds existed gets the world named like it, once", async () => {
    const { t, asOwner } = await writer();
    const bookId = await asOwner.mutation(api.books.create, { title: "Eski kitap", visibility: "private" });
    // Make it look like it predates worlds.
    await t.run(async (ctx) => {
      for (const link of await ctx.db.query("bookWorlds").collect()) {
        await ctx.db.delete(link._id);
        await ctx.db.delete(link.worldId);
      }
    });
    expect(await asOwner.query(api.worlds.listForBook, { bookId })).toEqual([]);
    await t.mutation(internal.migrations.backfillBookWorlds, {});
    await t.mutation(internal.migrations.backfillBookWorlds, {});
    expect((await asOwner.query(api.worlds.listForBook, { bookId })).map((world) => world.title)).toEqual(["Eski kitap"]);
  });
});
