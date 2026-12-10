/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function world() {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const coauthor = await signInAsNewUser(t, authApi);
  const reader = await signInAsNewUser(t, authApi);
  const reader2 = await signInAsNewUser(t, authApi);
  const stranger = await signInAsNewUser(t, authApi);
  const branchAuthor = await signInAsNewUser(t, authApi);

  const bookId = await t.run(async (ctx) => {
    const stamp = Date.now();
    const id = await ctx.db.insert("books", { title: "Gizli", ownerId: owner.userId, visibility: "private", likeCount: 0, shareCount: 0, createdAt: stamp });
    await ctx.db.insert("bookMembers", { bookId: id, userId: coauthor.userId, addedAt: stamp });
    return id;
  });
  const chapter = (status: "draft" | "published", authorId: Id<"users"> = owner.userId) =>
    t.run((ctx) =>
      ctx.db.insert("chapters", { bookId, authorId, title: "B", content: "{}", order: 0, isCanonical: true, status, likeCount: 0, shareCount: 0, createdAt: Date.now() }),
    );
  const published = await chapter("published");
  const draft = await chapter("draft");
  const branchChapter = await chapter("published", branchAuthor.userId);
  const readers = () => t.run((ctx) => ctx.db.query("betaReaders").collect());
  const notes = () => t.run((ctx) => ctx.db.query("notes").collect());
  const invite = () => owner.t.mutation(api.beta.openLink, { bookId });
  const note = { quote: "kapıyı açtı", before: "Selin ", body: "Güzel." };
  return { t, owner, coauthor, reader, reader2, stranger, branchAuthor, bookId, published, draft, branchChapter, readers, notes, note, invite };
}

describe("the invitation link", () => {
  test("only the owner opens, closes or reads the link; nobody else, signed in or not", async () => {
    const w = await world();
    for (const who of [w.coauthor, w.reader, w.stranger, { t: w.t }]) {
      await expect(who.t.mutation(api.beta.openLink, { bookId: w.bookId })).rejects.toThrow();
      await expect(who.t.mutation(api.beta.closeLink, { bookId: w.bookId })).rejects.toThrow();
      expect(await who.t.query(api.beta.panel, { bookId: w.bookId })).toBeNull();
    }
    expect((await w.t.run((ctx) => ctx.db.get(w.bookId)))?.betaToken).toBeUndefined();
    const token = await w.invite();
    expect(token).toMatch(/^[0-9a-f]{32}$/);
    expect((await w.owner.t.query(api.beta.panel, { bookId: w.bookId }))?.token).toBe(token);
    // The secret does not leak through the writing itself.
    expect(await w.owner.t.query(api.books.get, { bookId: w.bookId })).not.toHaveProperty("betaToken");
    expect(await w.coauthor.t.query(api.books.get, { bookId: w.bookId })).not.toHaveProperty("betaToken");
    for (const who of [w.coauthor, w.stranger]) await expect(who.t.mutation(api.beta.closeLink, { bookId: w.bookId })).rejects.toThrow();
    expect((await w.t.run((ctx) => ctx.db.get(w.bookId)))?.betaToken).toBe(token);
  });

  test("closing kills the link; opening again makes a different one and the old one stays dead", async () => {
    const w = await world();
    const first = await w.invite();
    expect(await w.invite()).toBe(first);
    await w.owner.t.mutation(api.beta.closeLink, { bookId: w.bookId });
    expect(await w.stranger.t.query(api.beta.invitation, { token: first })).toBeNull();
    await expect(w.stranger.t.mutation(api.beta.join, { token: first })).rejects.toThrow();
    expect((await w.owner.t.query(api.beta.panel, { bookId: w.bookId }))?.token).toBeNull();

    const second = await w.invite();
    expect(second).not.toBe(first);
    expect(await w.stranger.t.query(api.beta.invitation, { token: first })).toBeNull();
    await expect(w.stranger.t.mutation(api.beta.join, { token: first })).rejects.toThrow();
    expect((await w.stranger.t.query(api.beta.invitation, { token: second }))?.bookId).toBe(w.bookId);
    expect(await w.readers()).toEqual([]);
  });

  test("anything that is not a 32-character lowercase hex token finds nothing", async () => {
    const w = await world();
    const token = await w.invite();
    const bad = ["", "abc", token.toUpperCase(), `${token}0`, token.slice(1), `${token.slice(0, 31)}g`, "' OR 1=1", "0".repeat(32)];
    for (const attempt of bad) {
      expect(await w.stranger.t.query(api.beta.invitation, { token: attempt }), attempt).toBeNull();
      await expect(w.stranger.t.mutation(api.beta.join, { token: attempt }), attempt).rejects.toThrow();
    }
    expect(await w.readers()).toEqual([]);
  });

  test("the invitation page shows only what an invitee needs and who is already in", async () => {
    const w = await world();
    const token = await w.invite();
    await w.reader.t.mutation(api.beta.join, { token });
    const shown = await w.stranger.t.query(api.beta.invitation, { token });
    expect(Object.keys(shown!).sort()).toEqual(["adult", "already", "bookId", "coverStorageId", "kind", "mine", "ownerName", "signedIn", "smut", "title"]);
    expect(shown).toMatchObject({ already: false, signedIn: true });
    expect(await w.t.query(api.beta.invitation, { token })).toMatchObject({ already: false, signedIn: false });
    for (const who of [w.owner, w.coauthor, w.reader]) expect((await who.t.query(api.beta.invitation, { token }))?.already).toBe(true);
  });

  test("the invitation page carries the writing's +18 and smut marks, and tells its owner from everyone else", async () => {
    const w = await world();
    const token = await w.invite();
    expect(await w.stranger.t.query(api.beta.invitation, { token })).toMatchObject({ adult: false, smut: false, mine: false });
    await w.owner.t.mutation(api.books.update, { bookId: w.bookId, smut: true });
    expect(await w.stranger.t.query(api.beta.invitation, { token })).toMatchObject({ adult: true, smut: true, mine: false });
    expect(await w.owner.t.query(api.beta.invitation, { token })).toMatchObject({ adult: true, smut: true, mine: true });
    expect(await w.t.query(api.beta.invitation, { token })).toMatchObject({ mine: false });
  });
});

describe("joining and leaving", () => {
  test("a signed-out visitor cannot join; joining opens the private writing, once, and tells the owner once", async () => {
    const w = await world();
    const token = await w.invite();
    await expect(w.t.mutation(api.beta.join, { token })).rejects.toThrow();
    expect(await w.reader.t.query(api.books.get, { bookId: w.bookId })).toBeNull();

    expect(await w.reader.t.mutation(api.beta.join, { token })).toBe(w.bookId);
    expect(await w.reader.t.mutation(api.beta.join, { token })).toBe(w.bookId);
    expect((await w.readers()).map((r) => r.userId)).toEqual([w.reader.userId]);
    expect((await w.owner.t.query(api.notifications.list, {})).filter((n) => n.kind === "betaJoined")).toHaveLength(1);
    expect((await w.reader.t.query(api.books.get, { bookId: w.bookId }))?._id).toBe(w.bookId);
    expect(await w.stranger.t.query(api.books.get, { bookId: w.bookId })).toBeNull();
  });

  test("the owner following their own link is not made a reader", async () => {
    const w = await world();
    const token = await w.invite();
    expect(await w.owner.t.mutation(api.beta.join, { token })).toBe(w.bookId);
    expect(await w.readers()).toEqual([]);
  });

  test("at most 50 readers; someone already in can still follow the link", async () => {
    const w = await world();
    const token = await w.invite();
    await w.t.run(async (ctx) => {
      for (let i = 0; i < 49; i++) {
        const id = await ctx.db.insert("users", { xp: 0, level: 1 });
        await ctx.db.insert("betaReaders", { bookId: w.bookId, userId: id, addedAt: i });
      }
    });
    await w.reader.t.mutation(api.beta.join, { token });
    await expect(w.reader2.t.mutation(api.beta.join, { token })).rejects.toThrow();
    expect(await w.readers()).toHaveLength(50);
    expect(await w.reader.t.mutation(api.beta.join, { token })).toBe(w.bookId);
  });

  test("only the owner removes a reader; a reader cannot remove another or themself; removal ends access but keeps nothing dangling", async () => {
    const w = await world();
    const token = await w.invite();
    await w.reader.t.mutation(api.beta.join, { token });
    await w.reader2.t.mutation(api.beta.join, { token });
    for (const who of [w.reader, w.reader2, w.coauthor, w.stranger, { t: w.t }]) {
      await expect(who.t.mutation(api.beta.removeReader, { bookId: w.bookId, userId: w.reader.userId })).rejects.toThrow();
    }
    expect(await w.readers()).toHaveLength(2);

    await w.owner.t.mutation(api.beta.removeReader, { bookId: w.bookId, userId: w.reader.userId });
    // Removing someone who is not in is harmless.
    await w.owner.t.mutation(api.beta.removeReader, { bookId: w.bookId, userId: w.stranger.userId });
    await w.owner.t.mutation(api.beta.removeReader, { bookId: w.bookId, userId: w.reader.userId });
    expect((await w.readers()).map((r) => r.userId)).toEqual([w.reader2.userId]);
    expect(await w.reader.t.query(api.books.get, { bookId: w.bookId })).toBeNull();
    expect(await w.reader.t.query(api.chapters.get, { chapterId: w.published })).toBeNull();
    expect((await w.reader2.t.query(api.books.get, { bookId: w.bookId }))?._id).toBe(w.bookId);
    // Someone removed can come back through the still-open link.
    await w.reader.t.mutation(api.beta.join, { token });
    expect(await w.readers()).toHaveLength(2);
  });

  test("a trashed writing cannot be managed, joined or read through beta any more", async () => {
    const w = await world();
    const token = await w.invite();
    await w.reader.t.mutation(api.beta.join, { token });
    await w.owner.t.mutation(api.books.remove, { bookId: w.bookId });
    await expect(w.owner.t.mutation(api.beta.closeLink, { bookId: w.bookId })).rejects.toThrow();
    await expect(w.owner.t.mutation(api.beta.removeReader, { bookId: w.bookId, userId: w.reader.userId })).rejects.toThrow();
    expect(await w.reader.t.query(api.beta.forChapter, { chapterId: w.published })).toBeNull();
    await expect(w.reader.t.mutation(api.beta.addNote, { chapterId: w.published, ...w.note })).rejects.toThrow();
    expect(await w.notes()).toEqual([]);
  });
});

describe("notes on passages", () => {
  async function joined() {
    const w = await world();
    const token = await w.invite();
    await w.reader.t.mutation(api.beta.join, { token });
    await w.reader2.t.mutation(api.beta.join, { token });
    return w;
  }

  test("beta readers note published chapters only; writers note anything; strangers and signed-out visitors nothing", async () => {
    const w = await joined();
    await w.reader.t.mutation(api.beta.addNote, { chapterId: w.published, ...w.note });
    await expect(w.reader.t.mutation(api.beta.addNote, { chapterId: w.draft, ...w.note })).rejects.toThrow();
    for (const who of [w.stranger, { t: w.t }]) {
      await expect(who.t.mutation(api.beta.addNote, { chapterId: w.published, ...w.note })).rejects.toThrow();
      expect(await who.t.query(api.beta.forChapter, { chapterId: w.published })).toBeNull();
    }
    await w.owner.t.mutation(api.beta.addNote, { chapterId: w.draft, ...w.note });
    await w.coauthor.t.mutation(api.beta.addNote, { chapterId: w.draft, ...w.note });
    // A branch author is a writer of their own chapter, not of the others.
    await w.branchAuthor.t.mutation(api.beta.addNote, { chapterId: w.branchChapter, ...w.note });
    await expect(w.branchAuthor.t.mutation(api.beta.addNote, { chapterId: w.published, ...w.note })).rejects.toThrow();
    expect(await w.notes()).toHaveLength(4);
    // The draft stays closed to readers when asking for its notes too.
    expect(await w.reader.t.query(api.beta.forChapter, { chapterId: w.draft })).toBeNull();
  });

  test("a note needs a quote and a body; the body is capped at 2000, the quote at 400 and the context at 60 characters", async () => {
    const w = await joined();
    const add = (extra: Partial<typeof w.note>) => w.reader.t.mutation(api.beta.addNote, { chapterId: w.published, ...w.note, ...extra });
    await expect(add({ body: "  " })).rejects.toThrow();
    await expect(add({ quote: "  " })).rejects.toThrow();
    await expect(add({ body: "a".repeat(2001) })).rejects.toThrow();
    expect(await w.notes()).toEqual([]);

    await add({ body: "a".repeat(2000), quote: `  ${"q".repeat(500)}  `, before: `${"x".repeat(100)}SON` });
    const [saved] = await w.notes();
    expect(saved.body).toHaveLength(2000);
    expect(saved.quote).toHaveLength(400);
    expect(saved.before).toHaveLength(60);
    expect(saved.before.endsWith("SON")).toBe(true);
    expect(saved).toMatchObject({ resolved: false, userId: w.reader.userId, bookId: w.bookId, chapterId: w.published });
  });

  test("the chapter's writer and the owner are told of a note; nobody is told of their own", async () => {
    const w = await joined();
    await w.reader.t.mutation(api.beta.addNote, { chapterId: w.branchChapter, ...w.note });
    expect((await w.branchAuthor.t.query(api.notifications.list, {})).map((n) => n.kind)).toEqual(["note"]);
    expect((await w.owner.t.query(api.notifications.list, {})).map((n) => n.kind)).toContain("note");
    expect((await w.reader.t.query(api.notifications.list, {})).map((n) => n.kind)).toEqual([]);
    await w.owner.t.mutation(api.beta.addNote, { chapterId: w.published, ...w.note });
    expect((await w.owner.t.query(api.notifications.list, {})).filter((n) => n.kind === "note")).toHaveLength(1);
  });

  test("a reader sees only their own notes; writers see all with who wrote them; removed readers see nothing", async () => {
    const w = await joined();
    await w.reader.t.mutation(api.beta.addNote, { chapterId: w.published, ...w.note, body: "birinci" });
    await w.reader2.t.mutation(api.beta.addNote, { chapterId: w.published, ...w.note, body: "ikinci" });
    await w.owner.t.mutation(api.beta.addNote, { chapterId: w.published, ...w.note, body: "sahip" });

    const bodies = async (who: { t: typeof w.reader.t }) => (await who.t.query(api.beta.forChapter, { chapterId: w.published }))?.notes.map((n) => [n.body, n.mine]);
    expect(await bodies(w.reader)).toEqual([["birinci", true]]);
    expect(await bodies(w.reader2)).toEqual([["ikinci", true]]);
    expect(await bodies(w.owner)).toEqual([["birinci", false], ["ikinci", false], ["sahip", true]]);
    expect(await bodies(w.coauthor)).toHaveLength(3);
    expect((await w.reader.t.query(api.beta.forChapter, { chapterId: w.published }))?.writer).toBe(false);

    await w.owner.t.mutation(api.beta.removeReader, { bookId: w.bookId, userId: w.reader.userId });
    expect(await bodies(w.reader)).toBeUndefined();
    const panel = await w.owner.t.query(api.beta.panel, { bookId: w.bookId });
    expect(panel?.readers.map((r) => [r.userId, r.notes])).toEqual([[w.reader2.userId, 1]]);
  });

  test("only writers close a note — not even the reader who wrote it", async () => {
    const w = await joined();
    const noteId = await w.reader.t.mutation(api.beta.addNote, { chapterId: w.published, ...w.note });
    for (const who of [w.reader, w.reader2, w.stranger, { t: w.t }]) {
      await expect(who.t.mutation(api.beta.resolveNote, { noteId, resolved: true })).rejects.toThrow();
    }
    expect((await w.notes())[0].resolved).toBe(false);
    await w.coauthor.t.mutation(api.beta.resolveNote, { noteId, resolved: true });
    expect((await w.notes())[0].resolved).toBe(true);
    await w.owner.t.mutation(api.beta.resolveNote, { noteId, resolved: false });
    expect((await w.notes())[0].resolved).toBe(false);
    // The author of the chapter in question is a writer there.
    const onBranch = await w.reader.t.mutation(api.beta.addNote, { chapterId: w.branchChapter, ...w.note });
    await w.branchAuthor.t.mutation(api.beta.resolveNote, { noteId: onBranch, resolved: true });
    await w.t.run((ctx) => ctx.db.delete(noteId));
    expect(await w.owner.t.mutation(api.beta.resolveNote, { noteId, resolved: true })).toBeNull();
  });

  test("removeNote: its author, or a writer of the chapter; not another reader, a stranger or a signed-out visitor", async () => {
    const w = await joined();
    const add = (chapterId: Id<"chapters">) => w.reader.t.mutation(api.beta.addNote, { chapterId, ...w.note });
    const strangers = [w.reader2, w.stranger, { t: w.t }];

    let noteId = await add(w.published);
    for (const who of strangers) await expect(who.t.mutation(api.beta.removeNote, { noteId })).rejects.toThrow();
    // A writer of some other chapter has no say here.
    await expect(w.branchAuthor.t.mutation(api.beta.removeNote, { noteId })).rejects.toThrow();
    expect(await w.notes()).toHaveLength(1);

    await w.reader.t.mutation(api.beta.removeNote, { noteId });
    expect(await w.notes()).toEqual([]);
    for (const who of [w.owner, w.coauthor]) {
      noteId = await add(w.published);
      await who.t.mutation(api.beta.removeNote, { noteId });
    }
    noteId = await add(w.branchChapter);
    await w.branchAuthor.t.mutation(api.beta.removeNote, { noteId });
    expect(await w.notes()).toEqual([]);
    // What is already gone is not an error.
    expect(await w.owner.t.mutation(api.beta.removeNote, { noteId })).toBeNull();
  });

  test("a reader who was removed can still withdraw their own words, but not touch anyone else's", async () => {
    const w = await joined();
    const mine = await w.reader.t.mutation(api.beta.addNote, { chapterId: w.published, ...w.note });
    const theirs = await w.reader2.t.mutation(api.beta.addNote, { chapterId: w.published, ...w.note });
    await w.owner.t.mutation(api.beta.removeReader, { bookId: w.bookId, userId: w.reader.userId });
    await expect(w.reader.t.mutation(api.beta.removeNote, { noteId: theirs })).rejects.toThrow();
    await w.reader.t.mutation(api.beta.removeNote, { noteId: mine });
    expect((await w.notes()).map((n) => n._id)).toEqual([theirs]);
  });

  test("deleting a chapter takes its notes along; deleting the writing for good takes readers and notes", async () => {
    const w = await joined();
    await w.reader.t.mutation(api.beta.addNote, { chapterId: w.branchChapter, ...w.note });
    await w.reader.t.mutation(api.beta.addNote, { chapterId: w.published, ...w.note });
    await w.branchAuthor.t.mutation(api.chapters.remove, { chapterId: w.branchChapter });
    await w.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await w.notes()).map((n) => n.chapterId)).toEqual([w.published]);

    await w.owner.t.mutation(api.books.remove, { bookId: w.bookId });
    await w.owner.t.mutation(api.books.deleteForever, { bookId: w.bookId });
    await w.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await w.notes()).toEqual([]);
    expect(await w.readers()).toEqual([]);
  });
});
