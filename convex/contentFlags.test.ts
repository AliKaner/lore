/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

describe("content flags", () => {
  test("smut implies +18; clearing +18 clears smut; only the owner may set them", async () => {
    const { t, authApi } = setupTest(modules);
    const { t: owner } = await signInAsNewUser(t, authApi);
    const bookId = await owner.mutation(api.books.create, { title: "K", visibility: "private" });

    await owner.mutation(api.books.update, { bookId, smut: true });
    let book = await owner.query(api.books.get, { bookId });
    expect([book?.adult, book?.smut]).toEqual([true, true]);

    await owner.mutation(api.books.update, { bookId, adult: false, smut: false });
    book = await owner.query(api.books.get, { bookId });
    expect([book?.adult, book?.smut]).toEqual([false, false]);

    const { t: other } = await signInAsNewUser(t, authApi);
    await expect(other.mutation(api.books.update, { bookId, adult: true })).rejects.toThrow();
  });
});
