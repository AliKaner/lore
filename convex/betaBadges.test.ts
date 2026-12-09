/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

const doc = (text: string) =>
  JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

describe("beta readers", () => {
  test("a link lets someone read a private writing and leave notes; drafts stay hidden; the writer sees and resolves notes", async () => {
    const { t, authApi } = setupTest(modules);
    const owner = await signInAsNewUser(t, authApi);
    const reader = await signInAsNewUser(t, authApi);
    const stranger = await signInAsNewUser(t, authApi);
    const bookId = await owner.t.mutation(api.books.create, { title: "Gizli", visibility: "private" });
    const chapterId = await owner.t.mutation(api.chapters.create, { bookId, title: "Bir", content: doc("Selin kapıyı açtı."), status: "published" });
    const draftId = await owner.t.mutation(api.chapters.create, { bookId, parentChapterId: chapterId, title: "Taslak", content: doc("x"), status: "draft" });

    expect(await reader.t.query(api.books.get, { bookId })).toBeNull();
    const token = await owner.t.mutation(api.beta.openLink, { bookId });
    expect(await owner.t.mutation(api.beta.openLink, { bookId })).toBe(token);
    expect((await reader.t.query(api.beta.invitation, { token }))?.already).toBe(false);
    await reader.t.mutation(api.beta.join, { token });

    expect((await reader.t.query(api.books.get, { bookId }))?.title).toBe("Gizli");
    expect((await reader.t.query(api.chapters.get, { chapterId }))?.title).toBe("Bir");
    expect(await reader.t.query(api.chapters.get, { chapterId: draftId })).toBeNull();
    expect((await owner.t.query(api.notifications.list, {})).map((n) => n.kind)).toContain("betaJoined");

    await reader.t.mutation(api.beta.addNote, { chapterId, quote: "kapıyı açtı", before: "Selin ", body: "Bu cümle çok güzel." });
    await expect(stranger.t.mutation(api.beta.addNote, { chapterId, quote: "Selin", before: "", body: "x" })).rejects.toThrow();
    expect(await stranger.t.query(api.beta.forChapter, { chapterId })).toBeNull();

    const forOwner = await owner.t.query(api.beta.forChapter, { chapterId });
    expect(forOwner?.writer).toBe(true);
    expect(forOwner?.notes.map((n) => n.body)).toEqual(["Bu cümle çok güzel."]);
    await expect(reader.t.mutation(api.beta.resolveNote, { noteId: forOwner!.notes[0]._id, resolved: true })).rejects.toThrow();
    await owner.t.mutation(api.beta.resolveNote, { noteId: forOwner!.notes[0]._id, resolved: true });
    expect((await reader.t.query(api.beta.forChapter, { chapterId }))?.notes[0].resolved).toBe(true);

    // Closing the link keeps who is in; removing them shuts the door.
    await owner.t.mutation(api.beta.closeLink, { bookId });
    expect(await stranger.t.query(api.beta.invitation, { token })).toBeNull();
    expect((await owner.t.query(api.beta.panel, { bookId }))?.readers.map((r) => r.notes)).toEqual([1]);
    await owner.t.mutation(api.beta.removeReader, { bookId, userId: reader.userId });
    expect(await reader.t.query(api.books.get, { bookId })).toBeNull();
  });
});

describe("badges and the month's challenge", () => {
  test("a published chapter and a relation earn their badges; a challenge counts the month's words", async () => {
    const { t, authApi } = setupTest(modules);
    const writer = await signInAsNewUser(t, authApi);
    const bookId = await writer.t.mutation(api.books.create, { title: "Kuzey", visibility: "public" });
    await writer.t.mutation(api.chapters.create, { bookId, title: "Bir", content: doc("bir iki üç dört beş"), status: "published" });

    const badges = await writer.t.query(api.badges.forUser, { userId: writer.userId });
    const earned = badges?.badges.filter((b) => b.earned).map((b) => b.id);
    expect(earned).toContain("firstChapter");
    expect(earned).toContain("firstWords");
    expect(earned).not.toContain("words1k");
    // Others see only what is earned.
    const other = await signInAsNewUser(t, authApi);
    expect((await other.t.query(api.badges.forUser, { userId: writer.userId }))?.badges.every((b) => b.earned)).toBe(true);

    const month = new Date().toISOString().slice(0, 7);
    await expect(writer.t.mutation(api.badges.joinChallenge, { month, target: 123 })).rejects.toThrow();
    await writer.t.mutation(api.badges.joinChallenge, { month, target: 5000 });
    const challenge = await writer.t.query(api.badges.challenge, { month });
    expect(challenge).toMatchObject({ target: 5000, participants: 1 });
    expect(challenge?.words).toBeGreaterThan(0);
    await writer.t.mutation(api.badges.leaveChallenge, { month });
    expect((await writer.t.query(api.badges.challenge, { month }))?.target).toBeNull();
  });
});

describe("badges on show", () => {
  test("a writer picks which earned badges stand on the profile; unearned and unknown ones are dropped", async () => {
    const { t, authApi } = setupTest(modules);
    const writer = await signInAsNewUser(t, authApi);
    const visitor = await signInAsNewUser(t, authApi);
    const bookId = await writer.t.mutation(api.books.create, { title: "Kuzey", visibility: "public" });
    await writer.t.mutation(api.chapters.create, { bookId, title: "Bir", content: doc("bir iki üç dört beş"), status: "published" });

    // Unset: every earned one is on show.
    expect((await visitor.t.query(api.badges.forUser, { userId: writer.userId }))?.featured).toBeNull();

    await writer.t.mutation(api.badges.setFeatured, { ids: ["firstChapter", "words100k", "nope", "firstChapter"] });
    const mine = await writer.t.query(api.badges.forUser, { userId: writer.userId });
    expect(mine?.featured).toEqual(["firstChapter"]);
    expect((await visitor.t.query(api.badges.forUser, { userId: writer.userId }))?.featured).toEqual(["firstChapter"]);

    // Showing none is a choice too.
    await writer.t.mutation(api.badges.setFeatured, { ids: [] });
    expect((await visitor.t.query(api.badges.forUser, { userId: writer.userId }))?.featured).toEqual([]);
  });
});

describe("badges seen by others", () => {
  test("when someone writes and what sits in their drafts stays theirs", async () => {
    const { t, authApi } = setupTest(modules);
    const writer = await signInAsNewUser(t, authApi);
    const visitor = await signInAsNewUser(t, authApi);
    const bookId = await writer.t.mutation(api.books.create, { title: "Gece", visibility: "public" });
    await writer.t.mutation(api.chapters.create, { bookId, title: "Bir", content: doc("bir iki üç"), status: "published" });
    await writer.t.mutation(api.chapters.create, { bookId, title: "Taslak", content: doc("kelime ".repeat(1200)), status: "draft" });
    const hours = Array.from({ length: 24 }, (_, h) => (h === 6 ? 600 : 0));
    await t.run((ctx) => ctx.db.insert("dailyActivity", { userId: writer.userId, day: "2026-01-01", wordsWritten: 600, hours, secondsRead: 0 }));

    const own = await writer.t.query(api.badges.forUser, { userId: writer.userId });
    expect(own?.badges.find((b) => b.id === "earlyBird")?.earned).toBe(true);
    expect(own?.badges.find((b) => b.id === "words1k")?.earned).toBe(true);

    const seen = await visitor.t.query(api.badges.forUser, { userId: writer.userId });
    const ids = seen?.badges.map((b) => b.id) ?? [];
    for (const secret of ["earlyBird", "nightOwl", "betaReader"]) expect(ids).not.toContain(secret);
    expect(ids).toContain("firstChapter");
    // The 1,200 words are in an unpublished draft.
    expect(ids).not.toContain("words1k");
  });
});
