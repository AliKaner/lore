/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";
import { moodOf, stageOf } from "./petStages";

const modules = import.meta.glob("./**/*.ts");

describe("pet", () => {
  test("eats the words written after it was adopted, and only the added ones", async () => {
    const { t, authApi } = setupTest(modules);
    const { t: asWriter } = await signInAsNewUser(t, authApi);
    const bookId = await asWriter.mutation(api.books.create, { title: "Roman", visibility: "private" });
    // Written before the pet: not eaten.
    await asWriter.mutation(api.chapters.create, { bookId, title: "Bir", content: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "bir iki üç" }] }] }), status: "draft" });

    expect(await asWriter.query(api.pets.mine, {})).toBeNull();
    await asWriter.mutation(api.pets.adopt, { species: "fox", name: "  Kırmızı " });
    const adopted = await asWriter.query(api.pets.mine, {});
    expect(adopted).toMatchObject({ species: "fox", name: "Kırmızı", food: 0, fedAt: null });

    await asWriter.mutation(api.chapters.create, { bookId, title: "İki", content: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "dört beş altı yedi" }] }] }), status: "draft" });
    const fed = await asWriter.query(api.pets.mine, {});
    expect(fed?.food).toBe(4);
    expect(fed?.fedAt).not.toBeNull();
  });

  test("one pet per writer", async () => {
    const { t, authApi } = setupTest(modules);
    const { t: asWriter } = await signInAsNewUser(t, authApi);
    await asWriter.mutation(api.pets.adopt, { species: "owl", name: "Gece" });
    await expect(asWriter.mutation(api.pets.adopt, { species: "cat", name: "Pamuk" })).rejects.toThrow("Zaten bir evcil hayvanın var.");
  });
});

describe("pet growth", () => {
  test("stages follow the food and report the way to the next", () => {
    expect(stageOf(0).id).toBe("egg");
    expect(stageOf(99).id).toBe("egg");
    expect(stageOf(100).id).toBe("baby");
    expect(stageOf(100).toNext).toBe(1_900);
    expect(stageOf(40_000)).toMatchObject({ id: "elder", toNext: null, progress: 1 });
  });

  test("mood fades with the hours since the last meal", () => {
    const now = 1_000_000_000_000;
    expect(moodOf(null, now)).toBe("hungry");
    expect(moodOf(now - 3_600_000, now)).toBe("full");
    expect(moodOf(now - 12 * 3_600_000, now)).toBe("content");
    expect(moodOf(now - 48 * 3_600_000, now)).toBe("hungry");
    expect(moodOf(now - 100 * 3_600_000, now)).toBe("starving");
  });
});
