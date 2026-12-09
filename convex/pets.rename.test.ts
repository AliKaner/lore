/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";
import { MAX_PET_NAME } from "./petStages";

const modules = import.meta.glob("./**/*.ts");

const doc = (text: string) =>
  JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

async function withPet(name = "Kırmızı") {
  const { t: raw, authApi } = setupTest(modules);
  const me = await signInAsNewUser(raw, authApi);
  await me.t.mutation(api.pets.adopt, { species: "fox", name });
  const pets = () => raw.run((ctx) => ctx.db.query("pets").collect());
  return { raw, authApi, me, pets };
}

describe("pets.rename", () => {
  test("changes the name and nothing else about the pet", async () => {
    const { me, pets } = await withPet();
    await me.t.mutation(api.chapters.create, {
      bookId: await me.t.mutation(api.books.create, { title: "K", visibility: "private" }),
      title: "B",
      content: doc("bir iki üç"),
      status: "draft",
    });
    const [before] = await pets();
    await me.t.mutation(api.pets.rename, { name: "Pamuk" });
    const [after] = await pets();
    expect(after).toEqual({ ...before, name: "Pamuk" });
    expect(after.food).toBe(3);
  });

  test("surrounding whitespace is trimmed, inner spacing kept", async () => {
    const { me } = await withPet();
    await me.t.mutation(api.pets.rename, { name: "  \t Gece  Kuşu \n" });
    expect((await me.t.query(api.pets.mine, {}))?.name).toBe("Gece  Kuşu");
  });

  test("a name past the limit is cut to it; exactly the limit is kept whole", async () => {
    const { me } = await withPet();
    const exact = "a".repeat(MAX_PET_NAME);
    await me.t.mutation(api.pets.rename, { name: exact });
    expect((await me.t.query(api.pets.mine, {}))?.name).toBe(exact);
    await me.t.mutation(api.pets.rename, { name: `${exact}bcd` });
    expect((await me.t.query(api.pets.mine, {}))?.name).toBe(exact);
  });

  test.each(["", " ", "\n\t  "])("an empty name %j is refused and the old one stays", async (name) => {
    const { me } = await withPet("Eski");
    await expect(me.t.mutation(api.pets.rename, { name })).rejects.toThrow();
    expect((await me.t.query(api.pets.mine, {}))?.name).toBe("Eski");
  });

  test("renaming only reaches the caller's own pet", async () => {
    const { raw, authApi, me, pets } = await withPet("Birinci");
    const other = await signInAsNewUser(raw, authApi);
    await other.t.mutation(api.pets.adopt, { species: "owl", name: "İkinci" });
    await other.t.mutation(api.pets.rename, { name: "Yeni" });
    expect((await me.t.query(api.pets.mine, {}))?.name).toBe("Birinci");
    expect((await other.t.query(api.pets.mine, {}))?.name).toBe("Yeni");
    expect((await pets()).map((p) => p.name).sort()).toEqual(["Birinci", "Yeni"]);
  });

  test("someone without a pet can't rename (and no pet appears); signed-out callers are refused", async () => {
    const { raw, authApi, pets } = await withPet();
    const none = await signInAsNewUser(raw, authApi);
    await expect(none.t.mutation(api.pets.rename, { name: "X" })).rejects.toThrow();
    await expect(raw.mutation(api.pets.rename, { name: "X" })).rejects.toThrow();
    expect(await pets()).toHaveLength(1);
    expect(await none.t.query(api.pets.mine, {})).toBeNull();
  });
});

describe("adopting", () => {
  test("the name is trimmed and capped like a rename, and an empty one adopts nothing", async () => {
    const { t, authApi } = setupTest(modules);
    const me = await signInAsNewUser(t, authApi);
    await expect(me.t.mutation(api.pets.adopt, { species: "cat", name: "   " })).rejects.toThrow();
    expect(await me.t.query(api.pets.mine, {})).toBeNull();
    await me.t.mutation(api.pets.adopt, { species: "cat", name: ` ${"b".repeat(40)} ` });
    expect((await me.t.query(api.pets.mine, {}))?.name).toBe("b".repeat(MAX_PET_NAME));
  });

  test("an unknown species is refused; signed-out can't adopt", async () => {
    const { t, authApi } = setupTest(modules);
    const me = await signInAsNewUser(t, authApi);
    // @ts-expect-error not a species
    await expect(me.t.mutation(api.pets.adopt, { species: "unicorn", name: "X" })).rejects.toThrow();
    await expect(t.mutation(api.pets.adopt, { species: "owl", name: "X" })).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("pets").collect())).toEqual([]);
  });
});

describe("feeding", () => {
  test("only the writer's own pet eats, only for added words", async () => {
    const { raw, authApi, me } = await withPet();
    const other = await signInAsNewUser(raw, authApi);
    await other.t.mutation(api.pets.adopt, { species: "owl", name: "Gece" });
    const bookId = await me.t.mutation(api.books.create, { title: "K", visibility: "private" });
    const id = await me.t.mutation(api.chapters.create, { bookId, title: "B", content: doc("bir iki üç dört"), status: "draft" });
    // A cut doesn't take food away.
    await me.t.mutation(api.chapters.update, { chapterId: id, content: doc("bir") });
    expect((await me.t.query(api.pets.mine, {}))?.food).toBe(4);
    expect((await other.t.query(api.pets.mine, {}))).toMatchObject({ food: 0, fedAt: null });
  });

  test("a signed-out visitor has no pet to see", async () => {
    const { raw } = await withPet();
    expect(await raw.query(api.pets.mine, {})).toBeNull();
  });
});
