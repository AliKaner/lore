/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { ENTITY_KINDS, ENTITY_KIND_ORDER, fieldsOf, kindFromSlug, markStyleOf } from "./entityKinds";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

async function writer() {
  const { t, authApi } = setupTest(modules);
  const { t: asOwner } = await signInAsNewUser(t, authApi);
  const bookId = await asOwner.mutation(api.books.create, { title: "Kuzey", visibility: "private" });
  const make = (kind: "character" | "place" | "item" | "weapon" | "creature" | "quest", name: string) =>
    asOwner.mutation(api.entities.create, { kind, name, bookId });
  return { asOwner, bookId, make };
}

describe("creature and quest kinds", () => {
  test("they are listed, found by slug, and every link leads to a kind that exists", () => {
    expect(ENTITY_KIND_ORDER).toEqual(expect.arrayContaining(["creature", "quest"]));
    expect(new Set(ENTITY_KIND_ORDER).size).toBe(ENTITY_KIND_ORDER.length);
    expect(Object.keys(ENTITY_KINDS).sort()).toEqual([...ENTITY_KIND_ORDER].sort());
    expect(kindFromSlug("creature")).toBe("creature");
    expect(kindFromSlug("quest")).toBe("quest");
    expect(markStyleOf("creature")).toBe("character");
    expect(markStyleOf("quest")).toBe("thing");
    for (const kind of ENTITY_KIND_ORDER) {
      for (const field of fieldsOf(kind)) {
        if (field.type === "link") for (const target of field.kinds) expect(ENTITY_KIND_ORDER).toContain(target);
      }
    }
  });

  test("a creature keeps its stats and loot, a quest its giver, place and reward", async () => {
    const { asOwner, bookId, make } = await writer();
    const dragon = await make("creature", "Kül Ejderi");
    const sword = await make("weapon", "Kızıl Pençe");
    const gem = await make("item", "Ejder taşı");
    const mara = await make("character", "Mara");
    const cave = await make("place", "Kara Mağara");
    const quest = await make("quest", "Ejderin inini bul");

    await asOwner.mutation(api.entities.update, {
      entityId: dragon,
      fields: { type: "Ejderha", size: "Kocaman", challenge: "12", hp: "256 (19d12 + 133)", armor: "19", speed: "12 m, uçarken 24 m", attacks: "Alev nefesi", behaviour: "Geceleri avlanır" },
    });
    await asOwner.mutation(api.entities.setLinks, { entityId: dragon, role: "habitat", toIds: [cave] });
    await asOwner.mutation(api.entities.setLinks, { entityId: dragon, role: "loot", toIds: [sword, gem] });
    const view = await asOwner.query(api.entities.get, { entityId: dragon });
    expect(view?.fields).toMatchObject({ type: "Ejderha", hp: "256 (19d12 + 133)", armor: "19" });
    expect(view?.links.loot.map((c) => c.name).sort()).toEqual(["Ejder taşı", "Kızıl Pençe"]);
    // Loot is an item or a weapon, never a person.
    await expect(asOwner.mutation(api.entities.setLinks, { entityId: dragon, role: "loot", toIds: [mara] })).rejects.toThrow();
    // A character's fields are not a creature's.
    await expect(asOwner.mutation(api.entities.update, { entityId: dragon, fields: { gender: "Dişi" } })).rejects.toThrow();

    await asOwner.mutation(api.entities.update, { entityId: quest, fields: { status: "Sürüyor", difficulty: "Zor", objective: "İni bul", reward: "500 altın", steps: "1. Haritayı al" } });
    await asOwner.mutation(api.entities.setLinks, { entityId: quest, role: "giver", toIds: [mara] });
    await asOwner.mutation(api.entities.setLinks, { entityId: quest, role: "location", toIds: [cave] });
    await asOwner.mutation(api.entities.setLinks, { entityId: quest, role: "rewardItems", toIds: [sword] });
    await asOwner.mutation(api.entities.setLinks, { entityId: quest, role: "creatures", toIds: [dragon] });
    await expect(asOwner.mutation(api.entities.setLinks, { entityId: quest, role: "giver", toIds: [cave] })).rejects.toThrow();
    await expect(asOwner.mutation(api.entities.setLinks, { entityId: quest, role: "creatures", toIds: [mara] })).rejects.toThrow();

    // Read from the other side.
    const fromDragon = await asOwner.query(api.entities.get, { entityId: dragon });
    expect(fromDragon?.incoming.map((group) => group.label)).toContain("Görevleri");
    const fromSword = await asOwner.query(api.entities.get, { entityId: sword });
    expect(fromSword?.incoming.map((group) => group.label).sort()).toEqual(["Düşüren yaratıklar", "Ödül olduğu görevler"]);
    expect((await asOwner.query(api.entities.listForBook, { bookId })).map((e) => e.kind).sort()).toEqual(
      ["character", "creature", "item", "place", "quest", "weapon"],
    );
  });
});
