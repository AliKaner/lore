/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

describe("work diary entries", () => {
  test("stores dated captures and keeps them private to the diary owner", async () => {
    const { t, authApi } = setupTest(modules);
    const { t: asOwner } = await signInAsNewUser(t, authApi);
    const bookId = await asOwner.mutation(api.books.create, {
      title: "İş günlüğüm",
      kind: "diary",
      visibility: "private",
    });
    const entryId = await asOwner.mutation(api.workLog.create, {
      bookId,
      day: "2026-12-01",
      kind: "meeting",
      title: "Planlama",
      body: "Yeni haftanın işlerini konuştuk.",
    });
    await asOwner.mutation(api.workLog.create, {
      bookId,
      day: "2026-12-02",
      kind: "learning",
      title: "Öğrenim",
      body: "Yeni bir yöntem öğrendim.",
    });

    expect((await asOwner.query(api.workLog.list, { bookId })).map((entry) => entry.day)).toEqual([
      "2026-12-02",
      "2026-12-01",
    ]);
    await asOwner.mutation(api.workLog.update, {
      entryId,
      day: "2026-12-03",
      kind: "done",
      title: "Tamamlandı",
      body: "Planı bitirdim.",
    });
    expect((await asOwner.query(api.workLog.list, { bookId })).find((entry) => entry._id === entryId)?.kind).toBe("done");

    const { t: stranger } = await signInAsNewUser(t, authApi);
    await expect(stranger.query(api.workLog.list, { bookId })).rejects.toThrow();
    await asOwner.mutation(api.workLog.remove, { entryId });
    expect((await asOwner.query(api.workLog.list, { bookId })).map((entry) => entry._id)).not.toContain(entryId);
  });

  test("rejects work diary captures on another writing kind", async () => {
    const { t, authApi } = setupTest(modules);
    const { t: asOwner } = await signInAsNewUser(t, authApi);
    const bookId = await asOwner.mutation(api.books.create, { title: "Roman", visibility: "private" });
    await expect(
      asOwner.mutation(api.workLog.create, {
        bookId,
        day: "2026-12-02",
        kind: "work",
        title: "İş",
        body: "Not",
      }),
    ).rejects.toThrow("Bu yazı bir iş günlüğü değil.");
  });
});
