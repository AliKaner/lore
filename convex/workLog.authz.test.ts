/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

async function cast(kind: "diary" | "journal" = "diary") {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const coAuthor = await signInAsNewUser(t, authApi);
  const beta = await signInAsNewUser(t, authApi);
  const stranger = await signInAsNewUser(t, authApi);
  const bookId = await owner.t.mutation(api.books.create, { title: "İş günlüğüm", kind, visibility: "private" });
  await t.run(async (ctx) => {
    await ctx.db.insert("bookMembers", { bookId, userId: coAuthor.userId, addedAt: 1 });
    await ctx.db.insert("betaReaders", { bookId, userId: beta.userId, addedAt: 1 });
  });
  const entry = { bookId, day: "2026-12-01", kind: "work" as const, title: "Başlık", body: "Gövde" };
  const fields = { day: entry.day, kind: entry.kind, title: entry.title, body: entry.body };
  return { t, owner, coAuthor, beta, stranger, bookId, entry, fields };
}

describe("a work diary is its owner's alone", () => {
  test("owner, co-author, beta reader, stranger and signed-out: only the owner may read or write", async () => {
    const { t, owner, coAuthor, beta, stranger, bookId, entry, fields } = await cast();
    const id = await owner.t.mutation(api.workLog.create, entry);
    const before = await t.run((ctx) => ctx.db.query("workLogEntries").collect());

    for (const who of [coAuthor.t, beta.t, stranger.t, t]) {
      await expect(who.query(api.workLog.list, { bookId })).rejects.toThrow();
      await expect(who.mutation(api.workLog.create, entry)).rejects.toThrow();
      await expect(who.mutation(api.workLog.update, { ...fields, entryId: id, title: "Ele geçti" })).rejects.toThrow();
      await expect(who.mutation(api.workLog.setDone, { entryId: id, done: true })).rejects.toThrow();
      await expect(who.mutation(api.workLog.remove, { entryId: id })).rejects.toThrow();
    }
    expect(await t.run((ctx) => ctx.db.query("workLogEntries").collect())).toEqual(before);
    expect(await owner.t.query(api.workLog.list, { bookId })).toHaveLength(1);
  });

  test("a journal works like a diary, but ordinary books and projects are refused", async () => {
    const { owner } = await cast();
    const journal = await owner.t.mutation(api.books.create, { title: "Günlük", kind: "journal", visibility: "private" });
    await owner.t.mutation(api.workLog.create, { bookId: journal, day: "2026-01-01", kind: "work", title: "t", body: "b" });
    for (const kind of ["project", undefined] as const) {
      const other = await owner.t.mutation(api.books.create, { title: "Diğer", ...(kind ? { kind } : {}), visibility: "private" });
      await expect(owner.t.query(api.workLog.list, { bookId: other })).rejects.toThrow();
      await expect(owner.t.mutation(api.workLog.create, { bookId: other, day: "2026-01-01", kind: "work", title: "t", body: "b" })).rejects.toThrow();
    }
  });

  test("an entry id of someone else's diary can't be edited, ticked or removed", async () => {
    const { t, owner, stranger, entry, fields } = await cast();
    const mineId = await owner.t.mutation(api.workLog.create, { ...entry, kind: "task" });
    const theirBook = await stranger.t.mutation(api.books.create, { title: "Onun", kind: "diary", visibility: "private" });
    const theirs = await stranger.t.mutation(api.workLog.create, { ...entry, bookId: theirBook, kind: "task" });
    const before = await t.run((ctx) => ctx.db.get(theirs));
    await expect(owner.t.mutation(api.workLog.update, { ...fields, entryId: theirs, title: "x" })).rejects.toThrow();
    await expect(owner.t.mutation(api.workLog.setDone, { entryId: theirs, done: true })).rejects.toThrow();
    await expect(owner.t.mutation(api.workLog.remove, { entryId: theirs })).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.get(theirs))).toEqual(before);
    // And mine stays mine: updating it cannot move it into their diary (bookId isn't an update arg).
    await owner.t.mutation(api.workLog.update, { ...fields, entryId: mineId, kind: "task" });
    expect((await t.run((ctx) => ctx.db.get(mineId)))?.bookId).toBe(entry.bookId);
  });

  test("a diary stays usable while its book is in the trash — but only for its owner", async () => {
    const { t, owner, coAuthor, bookId, entry } = await cast();
    await owner.t.mutation(api.workLog.create, entry);
    await t.run((ctx) => ctx.db.patch(bookId, { trashedAt: Date.now() }));
    expect(await owner.t.query(api.workLog.list, { bookId })).toHaveLength(1);
    await expect(coAuthor.t.query(api.workLog.list, { bookId })).rejects.toThrow();
  });
});

describe("entry content rules", () => {
  test("text is trimmed and capped; a blank entry is refused; a missing title becomes a default", async () => {
    const { t, owner, bookId, entry } = await cast();
    await expect(owner.t.mutation(api.workLog.create, { ...entry, title: "  ", body: " ", outcome: "  " })).rejects.toThrow();

    const id = await owner.t.mutation(api.workLog.create, {
      ...entry,
      title: ` ${"t".repeat(200)} `,
      body: "b".repeat(11_000),
      people: ` ${"p".repeat(400)} `,
      outcome: "o".repeat(5000),
    });
    expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({
      title: "t".repeat(160),
      body: "b".repeat(10_000),
      people: "p".repeat(300),
      outcome: "o".repeat(4000),
    });

    const untitled = await owner.t.mutation(api.workLog.create, { ...entry, title: "", body: "Sadece gövde" });
    const row = await t.run((ctx) => ctx.db.get(untitled));
    expect(row?.title.length).toBeGreaterThan(0);
    expect(row?.body).toBe("Sadece gövde");
    // An outcome alone is enough content.
    await owner.t.mutation(api.workLog.create, { ...entry, title: "", body: "", outcome: "Karar" });
    expect(await owner.t.query(api.workLog.list, { bookId })).toHaveLength(3);
  });

  test("empty people/outcome are stored as absent and listed as empty strings", async () => {
    const { owner, bookId, entry } = await cast();
    await owner.t.mutation(api.workLog.create, { ...entry, people: "  ", outcome: "" });
    expect((await owner.t.query(api.workLog.list, { bookId }))[0]).toMatchObject({ people: "", outcome: "", done: false });
  });

  test("the day is cut to ten characters, and the list is newest day first", async () => {
    const { t, owner, bookId, entry } = await cast();
    const id = await owner.t.mutation(api.workLog.create, { ...entry, day: "2026-12-05T10:00:00Z" });
    expect((await t.run((ctx) => ctx.db.get(id)))?.day).toBe("2026-12-05");
    await owner.t.mutation(api.workLog.create, { ...entry, day: "2026-11-30" });
    await owner.t.mutation(api.workLog.create, { ...entry, day: "2027-01-02" });
    expect((await owner.t.query(api.workLog.list, { bookId })).map((e) => e.day)).toEqual(["2027-01-02", "2026-12-05", "2026-11-30"]);
  });
});

describe("tasks", () => {
  test("only a task has a done flag: new tasks start undone, ticking toggles, other kinds can't be ticked", async () => {
    const { owner, bookId, entry } = await cast();
    const task = await owner.t.mutation(api.workLog.create, { ...entry, kind: "task" });
    const note = await owner.t.mutation(api.workLog.create, { ...entry, kind: "meeting" });
    await expect(owner.t.mutation(api.workLog.setDone, { entryId: note, done: true })).rejects.toThrow();

    await owner.t.mutation(api.workLog.setDone, { entryId: task, done: true });
    const flag = async () => (await owner.t.query(api.workLog.list, { bookId })).find((e) => e._id === task)?.done;
    expect(await flag()).toBe(true);
    await owner.t.mutation(api.workLog.setDone, { entryId: task, done: false });
    expect(await flag()).toBe(false);
  });

  test("editing a task keeps its tick; turning it into another kind drops the flag, turning it back starts undone", async () => {
    const { owner, bookId, entry, fields } = await cast();
    const id = await owner.t.mutation(api.workLog.create, { ...entry, kind: "task" });
    await owner.t.mutation(api.workLog.setDone, { entryId: id, done: true });
    const done = async () => (await owner.t.query(api.workLog.list, { bookId }))[0].done;

    await owner.t.mutation(api.workLog.update, { ...fields, entryId: id, kind: "task", title: "Yeni başlık" });
    expect(await done()).toBe(true);
    await owner.t.mutation(api.workLog.update, { ...fields, entryId: id, kind: "meeting" });
    expect(await done()).toBe(false);
    await expect(owner.t.mutation(api.workLog.setDone, { entryId: id, done: true })).rejects.toThrow();
    await owner.t.mutation(api.workLog.update, { ...fields, entryId: id, kind: "task" });
    expect(await done()).toBe(false);
  });

  test("a rejected update leaves the entry untouched, and removing it again is refused", async () => {
    const { t, owner, entry, fields } = await cast();
    const id = await owner.t.mutation(api.workLog.create, entry);
    await expect(owner.t.mutation(api.workLog.update, { ...fields, entryId: id, title: " ", body: " " })).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({ title: "Başlık", body: "Gövde" });
    await owner.t.mutation(api.workLog.remove, { entryId: id });
    await expect(owner.t.mutation(api.workLog.remove, { entryId: id })).rejects.toThrow();
  });
});
