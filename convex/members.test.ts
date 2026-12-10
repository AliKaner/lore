/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

// books.remove schedules a 30-day purge that convex-test would fire at once.
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function setup(visibility: "public" | "private" = "private") {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const ada = await signInAsNewUser(t, authApi);
  const beta = await signInAsNewUser(t, authApi);
  const stranger = await signInAsNewUser(t, authApi);
  await t.run(async (ctx) => {
    await ctx.runMutation(components.authUsername.public.setUsername, { userId: owner.userId, username: "sahip" });
    await ctx.runMutation(components.authUsername.public.setUsername, { userId: ada.userId, username: "ada" });
  });
  const bookId = await owner.t.mutation(api.books.create, { title: "Kuzey", visibility });
  const chapterId = await owner.t.mutation(api.chapters.create, { bookId, title: "Sis", content: "{}", status: "published" });
  await t.run((ctx) => ctx.db.insert("betaReaders", { bookId, userId: beta.userId, addedAt: Date.now() }));
  const rows = (id: Id<"books"> = bookId) =>
    t.run((ctx) => ctx.db.query("bookMembers").withIndex("by_book", (q) => q.eq("bookId", id)).collect());
  return { t, authApi, owner, ada, beta, stranger, bookId, chapterId, rows };
}

type Client = Awaited<ReturnType<typeof signInAsNewUser>>;

// The owner invites, and the invitee accepts: from then on a co-author.
async function join(owner: Client, invitee: Client, bookId: Id<"books">, username = "ada") {
  await owner.t.mutation(api.members.add, { bookId, username });
  await invitee.t.mutation(api.members.accept, { bookId });
}

async function namedUser(t: ReturnType<typeof setupTest>["t"], name: string) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { xp: 0, level: 1 });
    await ctx.runMutation(components.authUsername.public.setUsername, { userId, username: name });
    return userId;
  });
}

describe("members.add", () => {
  test("only the owner adds; everyone else is refused and nothing is stored", async () => {
    const { t, owner, ada, beta, stranger, bookId, rows } = await setup();
    await owner.t.mutation(api.members.add, { bookId, username: "ada" });
    expect(await rows()).toHaveLength(1);
    const target = await namedUser(t, "bob");
    expect(target).toBeTruthy();
    for (const who of [ada, beta, stranger]) {
      await expect(who.t.mutation(api.members.add, { bookId, username: "bob" })).rejects.toThrow();
    }
    await expect(t.mutation(api.members.add, { bookId, username: "bob" })).rejects.toThrow();
    expect(await rows()).toHaveLength(1);
  });

  test("a public writing is no different: strangers still cannot add", async () => {
    const { stranger, bookId, rows } = await setup("public");
    await expect(stranger.t.mutation(api.members.add, { bookId, username: "ada" })).rejects.toThrow();
    expect(await rows()).toHaveLength(0);
  });

  test("the name is trimmed and an @ prefix is ignored", async () => {
    const { owner, ada, bookId, rows } = await setup();
    await owner.t.mutation(api.members.add, { bookId, username: "  @ada  " });
    expect((await rows()).map((r) => r.userId)).toEqual([ada.userId]);
  });

  test.each(["", "   ", "@", " @ "])("blank username %j is refused", async (username) => {
    const { owner, bookId, rows } = await setup();
    await expect(owner.t.mutation(api.members.add, { bookId, username })).rejects.toThrow();
    expect(await rows()).toHaveLength(0);
  });

  test("an unknown username and the owner's own name are refused", async () => {
    const { owner, bookId, rows } = await setup();
    await expect(owner.t.mutation(api.members.add, { bookId, username: "kimsekimse" })).rejects.toThrow();
    await expect(owner.t.mutation(api.members.add, { bookId, username: "sahip" })).rejects.toThrow();
    expect(await rows()).toHaveLength(0);
  });

  test("inviting again while pending is idempotent: one row and one notification", async () => {
    const { owner, ada, bookId, rows } = await setup();
    await owner.t.mutation(api.members.add, { bookId, username: "ada" });
    await owner.t.mutation(api.members.add, { bookId, username: "@ada" });
    expect(await rows()).toHaveLength(1);
    const notes = await ada.t.query(api.notifications.list, {});
    expect(notes.map((n) => n.kind)).toEqual(["invite"]);
  });

  test("the invitee is notified, with the owner as the actor", async () => {
    const { t, owner, ada, bookId } = await setup();
    await owner.t.mutation(api.members.add, { bookId, username: "ada" });
    const stored = await t.run((ctx) => ctx.db.query("notifications").collect());
    const member = stored.filter((n) => n.kind === "invite");
    expect(member).toHaveLength(1);
    expect(member[0]).toMatchObject({ userId: ada.userId, actorId: owner.userId, bookId, read: false });
  });

  test("a writing holds at most 20 co-authors; an existing one can still be re-added", async () => {
    const { t, owner, ada, bookId, rows } = await setup();
    await owner.t.mutation(api.members.add, { bookId, username: "ada" });
    await t.run(async (ctx) => {
      for (let i = 0; i < 19; i++) {
        const userId = await ctx.db.insert("users", { xp: 0, level: 1 });
        await ctx.db.insert("bookMembers", { bookId, userId, addedAt: Date.now() });
      }
    });
    expect(await rows()).toHaveLength(20);
    await namedUser(t, "yirmibir");
    await expect(owner.t.mutation(api.members.add, { bookId, username: "yirmibir" })).rejects.toThrow();
    expect(await rows()).toHaveLength(20);
    await owner.t.mutation(api.members.add, { bookId, username: "ada" });
    expect(await rows()).toHaveLength(20);
    expect((await rows()).some((r) => r.userId === ada.userId)).toBe(true);
  });

  test("adding co-authors is rate limited per owner (burst of 10)", async () => {
    const { t, owner, bookId, rows } = await setup();
    for (let i = 0; i < 11; i++) await namedUser(t, `yazar${i}`);
    for (let i = 0; i < 10; i++) await owner.t.mutation(api.members.add, { bookId, username: `yazar${i}` });
    await expect(owner.t.mutation(api.members.add, { bookId, username: "yazar10" })).rejects.toThrow();
    expect(await rows()).toHaveLength(10);
  });

  test("a missing writing is refused", async () => {
    const { t, owner, bookId } = await setup();
    await t.run((ctx) => ctx.db.delete(bookId));
    await expect(owner.t.mutation(api.members.add, { bookId, username: "ada" })).rejects.toThrow();
  });
});

describe("members.remove", () => {
  test("the owner removes a co-author, who loses access and corkboard rights but keeps their chapters", async () => {
    const { t, owner, ada, bookId, chapterId, rows } = await setup();
    await join(owner, ada, bookId);
    const theirs = await ada.t.mutation(api.chapters.create, {
      bookId,
      parentChapterId: chapterId,
      title: "Liman",
      content: "{}",
      status: "published",
    });
    expect((await ada.t.query(api.books.get, { bookId }))?._id).toBe(bookId);
    await owner.t.mutation(api.members.remove, { bookId, userId: ada.userId });
    expect(await rows()).toHaveLength(0);
    expect(await ada.t.query(api.books.get, { bookId })).toBeNull();
    expect(await ada.t.query(api.members.myRole, { bookId })).toBeNull();
    expect(await ada.t.query(api.members.sharedWithMe, {})).toEqual([]);
    await expect(ada.t.mutation(api.planCards.create, { bookId, title: "x" })).rejects.toThrow();
    // What they wrote stays theirs.
    const chapter = await t.run((ctx) => ctx.db.get(theirs));
    expect(chapter?.authorId).toBe(ada.userId);
  });

  test("a co-author may leave but cannot remove another co-author", async () => {
    const { t, owner, ada, bookId, rows } = await setup();
    const bob = await namedUser(t, "bob");
    await join(owner, ada, bookId);
    await owner.t.mutation(api.members.add, { bookId, username: "bob" });
    await expect(ada.t.mutation(api.members.remove, { bookId, userId: bob })).rejects.toThrow();
    expect(await rows()).toHaveLength(2);
    await ada.t.mutation(api.members.remove, { bookId, userId: ada.userId });
    expect((await rows()).map((r) => r.userId)).toEqual([bob]);
  });

  test("strangers, beta readers and signed-out callers cannot remove a co-author", async () => {
    const { t, owner, ada, beta, stranger, bookId, rows } = await setup();
    await join(owner, ada, bookId);
    for (const who of [beta, stranger]) {
      await expect(who.t.mutation(api.members.remove, { bookId, userId: ada.userId })).rejects.toThrow();
    }
    await expect(t.mutation(api.members.remove, { bookId, userId: ada.userId })).rejects.toThrow();
    expect(await rows()).toHaveLength(1);
  });

  test("removing someone who isn't a co-author is a harmless no-op", async () => {
    const { owner, stranger, ada, bookId, rows } = await setup();
    await join(owner, ada, bookId);
    await owner.t.mutation(api.members.remove, { bookId, userId: stranger.userId });
    await stranger.t.mutation(api.members.remove, { bookId, userId: stranger.userId });
    expect((await rows()).map((r) => r.userId)).toEqual([ada.userId]);
  });

  test("a missing writing is refused", async () => {
    const { t, owner, ada, bookId } = await setup();
    await t.run((ctx) => ctx.db.delete(bookId));
    await expect(owner.t.mutation(api.members.remove, { bookId, userId: ada.userId })).rejects.toThrow();
  });

  test("a removed co-author can be added back", async () => {
    const { owner, ada, bookId, rows } = await setup();
    await join(owner, ada, bookId);
    await owner.t.mutation(api.members.remove, { bookId, userId: ada.userId });
    await join(owner, ada, bookId);
    expect(await rows()).toHaveLength(1);
    expect(await ada.t.query(api.members.myRole, { bookId })).toBe("coauthor");
  });
});

describe("members.list", () => {
  test("owner and co-authors see the people, owner first; viewerIsOwner is only true for the owner", async () => {
    const { owner, ada, bookId } = await setup();
    await join(owner, ada, bookId);
    const forOwner = await owner.t.query(api.members.list, { bookId });
    expect(forOwner?.viewerIsOwner).toBe(true);
    expect(forOwner?.people).toEqual([
      { userId: owner.userId, username: "sahip", owner: true, pending: false },
      { userId: ada.userId, username: "ada", owner: false, pending: false },
    ]);
    const forAda = await ada.t.query(api.members.list, { bookId });
    expect(forAda?.viewerIsOwner).toBe(false);
    expect(forAda?.people.map((p) => p.userId)).toEqual([owner.userId, ada.userId]);
  });

  test.each(["private", "public"] as const)("on a %s writing, beta readers, strangers and signed-out callers get null", async (visibility) => {
    const { t, owner, beta, stranger, bookId } = await setup(visibility);
    for (const who of [beta, stranger, { t }]) {
      expect(await who.t.query(api.members.list, { bookId })).toBeNull();
    }
    expect((await owner.t.query(api.members.list, { bookId }))?.people).toHaveLength(1);
  });

  test("a trashed writing's people are listed to its owner only", async () => {
    const { owner, ada, bookId } = await setup();
    await join(owner, ada, bookId);
    await owner.t.mutation(api.books.remove, { bookId });
    expect(await ada.t.query(api.members.list, { bookId })).toBeNull();
    expect((await owner.t.query(api.members.list, { bookId }))?.people).toHaveLength(2);
  });

  test("a deleted writing yields null", async () => {
    const { t, owner, bookId } = await setup();
    await t.run((ctx) => ctx.db.delete(bookId));
    expect(await owner.t.query(api.members.list, { bookId })).toBeNull();
  });
});

describe("members.myRole", () => {
  test("owner, co-author, and nothing for beta reader / stranger / signed-out", async () => {
    const { t, owner, ada, beta, stranger, bookId } = await setup();
    await join(owner, ada, bookId);
    expect(await owner.t.query(api.members.myRole, { bookId })).toBe("owner");
    expect(await ada.t.query(api.members.myRole, { bookId })).toBe("coauthor");
    expect(await beta.t.query(api.members.myRole, { bookId })).toBeNull();
    expect(await stranger.t.query(api.members.myRole, { bookId })).toBeNull();
    expect(await t.query(api.members.myRole, { bookId })).toBeNull();
  });

  test("a deleted writing yields null even for its former owner", async () => {
    const { t, owner, bookId } = await setup();
    await t.run((ctx) => ctx.db.delete(bookId));
    expect(await owner.t.query(api.members.myRole, { bookId })).toBeNull();
  });
});

describe("members.sharedWithMe", () => {
  test("lists writings I co-write, not ones I own or merely read; signed-out gets nothing", async () => {
    const { t, owner, ada, beta, bookId, chapterId } = await setup();
    await join(owner, ada, bookId);
    const [shared] = await ada.t.query(api.members.sharedWithMe, {});
    expect(shared).toMatchObject({
      _id: bookId,
      title: "Kuzey",
      kind: "book",
      rootChapterId: chapterId,
      ownerName: "sahip",
      coverStorageId: null,
    });
    expect(shared).toMatchObject({ adult: false, smut: false });
    expect(await owner.t.query(api.members.sharedWithMe, {})).toEqual([]);
    expect(await beta.t.query(api.members.sharedWithMe, {})).toEqual([]);
    expect(await t.query(api.members.sharedWithMe, {})).toEqual([]);
  });

  test("a +18 writing is marked in the desk list and in the invitation that precedes it", async () => {
    const { owner, ada, bookId } = await setup();
    await owner.t.mutation(api.books.update, { bookId, smut: true });
    await owner.t.mutation(api.members.add, { bookId, username: "ada" });
    expect((await ada.t.query(api.members.invitations, {}))[0]).toMatchObject({ adult: true, smut: true });
    await ada.t.mutation(api.members.accept, { bookId });
    expect((await ada.t.query(api.members.sharedWithMe, {}))[0]).toMatchObject({ adult: true, smut: true });
  });

  test("trashed and vanished writings drop out of the list; restoring brings them back", async () => {
    const { t, owner, ada, bookId } = await setup();
    await join(owner, ada, bookId);
    const second = await owner.t.mutation(api.books.create, { title: "İkinci", visibility: "private", kind: "story" });
    await join(owner, ada, second);
    const titles = async () => (await ada.t.query(api.members.sharedWithMe, {})).map((b) => b.title).sort();
    expect(await titles()).toEqual(["Kuzey", "İkinci"]);
    expect((await ada.t.query(api.members.sharedWithMe, {})).find((b) => b._id === second)?.kind).toBe("story");
    await owner.t.mutation(api.books.remove, { bookId: second });
    expect(await titles()).toEqual(["Kuzey"]);
    await t.run((ctx) => ctx.db.delete(bookId));
    expect(await titles()).toEqual([]);
  });
});

describe("members.chapterAuthors", () => {
  test("maps each chapter author to a username (null when they have none)", async () => {
    const { t, owner, ada, bookId, chapterId } = await setup("public");
    await join(owner, ada, bookId);
    await ada.t.mutation(api.chapters.create, { bookId, parentChapterId: chapterId, title: "Liman", content: "{}", status: "published" });
    const nameless = await t.run((ctx) => ctx.db.insert("users", { xp: 0, level: 1 }));
    await t.run((ctx) =>
      ctx.db.insert("chapters", {
        bookId, parentChapterId: chapterId, authorId: nameless, title: "Y", content: "{}", order: 5,
        isCanonical: false, status: "published", likeCount: 0, shareCount: 0, createdAt: 1,
      }),
    );
    const authors = await t.query(api.members.chapterAuthors, { bookId });
    expect(authors).toEqual({ [owner.userId]: "sahip", [ada.userId]: "ada", [nameless]: null });
  });

  test("on a private writing only people who can see it get the names", async () => {
    const { t, owner, ada, beta, stranger, bookId } = await setup("private");
    await join(owner, ada, bookId);
    const expected = { [owner.userId]: "sahip" };
    expect(await owner.t.query(api.members.chapterAuthors, { bookId })).toEqual(expected);
    expect(await ada.t.query(api.members.chapterAuthors, { bookId })).toEqual(expected);
    expect(await beta.t.query(api.members.chapterAuthors, { bookId })).toEqual(expected);
    expect(await stranger.t.query(api.members.chapterAuthors, { bookId })).toEqual({});
    expect(await t.query(api.members.chapterAuthors, { bookId })).toEqual({});
  });

  test("a trashed writing shows names to its owner only", async () => {
    const { owner, ada, bookId } = await setup("public");
    await join(owner, ada, bookId);
    await owner.t.mutation(api.books.remove, { bookId });
    expect(await ada.t.query(api.members.chapterAuthors, { bookId })).toEqual({});
    expect(await owner.t.query(api.members.chapterAuthors, { bookId })).toEqual({ [owner.userId]: "sahip" });
  });
});

describe("invitations", () => {
  test("members.add stores a pending invitation, not a co-authorship", async () => {
    const { owner, ada, bookId, rows } = await setup();
    await owner.t.mutation(api.members.add, { bookId, username: "ada" });
    expect(await rows()).toMatchObject([{ userId: ada.userId, status: "pending" }]);
  });

  test("a pending invitee has no rights anywhere: book, chapters, plan cards, board, suggestions, people", async () => {
    const { owner, ada, bookId, chapterId } = await setup("private");
    const draft = await owner.t.mutation(api.chapters.create, { bookId, parentChapterId: chapterId, title: "Taslak", content: "{}", status: "draft" });
    const card = await owner.t.mutation(api.planCards.create, { bookId, title: "Açılış" });
    await owner.t.mutation(api.members.add, { bookId, username: "ada" });

    const matrix = async (who: Client) => ({
      book: await who.t.query(api.books.get, { bookId }),
      chapter: await who.t.query(api.chapters.get, { chapterId }),
      tree: await who.t.query(api.chapters.getTree, { bookId }),
      cards: await who.t.query(api.planCards.list, { bookId }),
      people: await who.t.query(api.members.list, { bookId }),
      role: await who.t.query(api.members.myRole, { bookId }),
      shared: await who.t.query(api.members.sharedWithMe, {}),
      authors: await who.t.query(api.members.chapterAuthors, { bookId }),
      board: await who.t.query(api.boards.list, { bookId }),
    });
    expect(await matrix(ada)).toEqual({
      book: null,
      chapter: null,
      tree: [],
      cards: null,
      people: null,
      role: null,
      shared: [],
      authors: {},
      board: [],
    });
    await expect(ada.t.mutation(api.chapters.create, { bookId, parentChapterId: chapterId, title: "x", content: "{}", status: "draft" })).rejects.toThrow();
    await expect(ada.t.mutation(api.planCards.create, { bookId, title: "x" })).rejects.toThrow();
    await expect(ada.t.mutation(api.planCards.update, { cardId: card, title: "y" })).rejects.toThrow();
    await expect(ada.t.mutation(api.boards.add, { bookId, side: "left", kind: "note" })).rejects.toThrow();
    await expect(ada.t.mutation(api.proposals.create, { chapterId, title: "x", content: "{}" })).rejects.toThrow();
    await expect(ada.t.mutation(api.chapters.update, { chapterId: draft, title: "z" })).rejects.toThrow();

    // The same questions, after accepting.
    await ada.t.mutation(api.members.accept, { bookId });
    const after = await matrix(ada);
    expect(after.book?._id).toBe(bookId);
    expect(after.chapter?._id).toBe(chapterId);
    expect(after.cards).toHaveLength(1);
    expect(after.people?.people.map((p) => p.pending)).toEqual([false, false]);
    expect(after.role).toBe("coauthor");
    expect(after.shared.map((b) => b._id)).toEqual([bookId]);
    await ada.t.mutation(api.planCards.create, { bookId, title: "x" });
    await ada.t.mutation(api.boards.add, { bookId, side: "left", kind: "note" });
    await ada.t.mutation(api.chapters.create, { bookId, parentChapterId: chapterId, title: "Liman", content: "{}", status: "published" });
  });

  test("the invitee sees the invitation until they answer; strangers see none", async () => {
    const { owner, ada, stranger, bookId } = await setup();
    await owner.t.mutation(api.members.add, { bookId, username: "ada" });
    const [invite] = await ada.t.query(api.members.invitations, {});
    expect(invite).toMatchObject({ bookId, title: "Kuzey", kind: "book", ownerName: "sahip" });
    expect(invite.expiresAt - invite.invitedAt).toBe(30 * 24 * 60 * 60 * 1000);
    expect(await stranger.t.query(api.members.invitations, {})).toEqual([]);
    await ada.t.mutation(api.members.accept, { bookId });
    expect(await ada.t.query(api.members.invitations, {})).toEqual([]);
  });

  test("accept turns it into a co-authorship and clears the bell entry", async () => {
    const { owner, ada, bookId, rows } = await setup();
    await owner.t.mutation(api.members.add, { bookId, username: "ada" });
    await ada.t.mutation(api.members.accept, { bookId });
    expect(await rows()).toMatchObject([{ userId: ada.userId, status: "accepted" }]);
    expect(await ada.t.query(api.notifications.list, {})).toEqual([]);
    expect((await ada.t.query(api.books.get, { bookId }))?._id).toBe(bookId);
    // Not twice.
    await expect(ada.t.mutation(api.members.accept, { bookId })).rejects.toThrow();
  });

  test("decline deletes the row, clears the bell entry and leaves no access", async () => {
    const { owner, ada, bookId, rows } = await setup();
    await owner.t.mutation(api.members.add, { bookId, username: "ada" });
    await ada.t.mutation(api.members.decline, { bookId });
    expect(await rows()).toHaveLength(0);
    expect(await ada.t.query(api.notifications.list, {})).toEqual([]);
    expect(await ada.t.query(api.books.get, { bookId })).toBeNull();
    await expect(ada.t.mutation(api.members.decline, { bookId })).rejects.toThrow();
  });

  test("only the invitee answers: the owner, others and signed-out callers cannot accept or decline", async () => {
    const { t, owner, ada, beta, stranger, bookId, rows } = await setup();
    await owner.t.mutation(api.members.add, { bookId, username: "ada" });
    for (const who of [owner, beta, stranger]) {
      await expect(who.t.mutation(api.members.accept, { bookId })).rejects.toThrow();
      await expect(who.t.mutation(api.members.decline, { bookId })).rejects.toThrow();
    }
    await expect(t.mutation(api.members.accept, { bookId })).rejects.toThrow();
    await expect(t.mutation(api.members.decline, { bookId })).rejects.toThrow();
    expect(await rows()).toMatchObject([{ userId: ada.userId, status: "pending" }]);
  });

  test("the owner cancels a pending invitation, shown as pending until then; nobody else can", async () => {
    const { owner, ada, stranger, bookId, rows } = await setup();
    await owner.t.mutation(api.members.add, { bookId, username: "ada" });
    expect((await owner.t.query(api.members.list, { bookId }))?.people).toEqual([
      { userId: owner.userId, username: "sahip", owner: true, pending: false },
      { userId: ada.userId, username: "ada", owner: false, pending: true },
    ]);
    await expect(stranger.t.mutation(api.members.remove, { bookId, userId: ada.userId })).rejects.toThrow();
    await owner.t.mutation(api.members.remove, { bookId, userId: ada.userId });
    expect(await rows()).toHaveLength(0);
    expect(await ada.t.query(api.notifications.list, {})).toEqual([]);
    expect(await ada.t.query(api.members.invitations, {})).toEqual([]);
    await expect(ada.t.mutation(api.members.accept, { bookId })).rejects.toThrow();
  });

  test("co-authors do not see who is merely invited", async () => {
    const { t, owner, ada, bookId } = await setup();
    await namedUser(t, "bob");
    await join(owner, ada, bookId);
    await owner.t.mutation(api.members.add, { bookId, username: "bob" });
    expect((await owner.t.query(api.members.list, { bookId }))?.people).toHaveLength(3);
    expect((await ada.t.query(api.members.list, { bookId }))?.people.map((p) => p.username)).toEqual(["sahip", "ada"]);
  });

  test("rows without a status are accepted co-authors, as before invitations", async () => {
    const { t, owner, ada, bookId } = await setup();
    await t.run((ctx) => ctx.db.insert("bookMembers", { bookId, userId: ada.userId, addedAt: Date.now() }));
    expect(await ada.t.query(api.members.myRole, { bookId })).toBe("coauthor");
    expect((await ada.t.query(api.books.get, { bookId }))?._id).toBe(bookId);
    expect(await ada.t.query(api.members.invitations, {})).toEqual([]);
    expect((await ada.t.query(api.members.sharedWithMe, {})).map((b) => b._id)).toEqual([bookId]);
    expect((await owner.t.query(api.members.list, { bookId }))?.people[1].pending).toBe(false);
    // Inviting an existing co-author changes nothing.
    await owner.t.mutation(api.members.add, { bookId, username: "ada" });
    expect(await ada.t.query(api.notifications.list, {})).toEqual([]);
  });

  test("an invitation lapses after 30 days: no rights, not listed, cannot be accepted, and a new one replaces it", async () => {
    const { owner, ada, bookId, rows } = await setup();
    await owner.t.mutation(api.members.add, { bookId, username: "ada" });
    vi.setSystemTime(Date.now() + 29 * 24 * 60 * 60 * 1000);
    expect(await ada.t.query(api.members.invitations, {})).toHaveLength(1);
    vi.setSystemTime(Date.now() + 2 * 24 * 60 * 60 * 1000);
    expect(await ada.t.query(api.members.invitations, {})).toEqual([]);
    expect((await owner.t.query(api.members.list, { bookId }))?.people).toHaveLength(1);
    await expect(ada.t.mutation(api.members.accept, { bookId })).rejects.toThrow();
    expect(await ada.t.query(api.books.get, { bookId })).toBeNull();

    await owner.t.mutation(api.members.add, { bookId, username: "ada" });
    const [row] = await rows();
    expect(row.status).toBe("pending");
    expect(row.addedAt).toBeGreaterThan(Date.now() - 1000);
    expect(await ada.t.query(api.members.invitations, {})).toHaveLength(1);
  });

  test("lapsed invitations do not take a place among the 20", async () => {
    const { t, owner, ada, bookId } = await setup();
    await t.run(async (ctx) => {
      for (let i = 0; i < 20; i++) {
        const userId = await ctx.db.insert("users", { xp: 0, level: 1 });
        await ctx.db.insert("bookMembers", { bookId, userId, addedAt: Date.now() - 31 * 24 * 60 * 60 * 1000, status: "pending" });
      }
    });
    await owner.t.mutation(api.members.add, { bookId, username: "ada" });
    expect((await ada.t.query(api.members.invitations, {})).map((i) => i.bookId)).toEqual([bookId]);
  });

  test("inviting the same person again and again after declines is rate limited (one retry, then a wait)", async () => {
    const { owner, ada, bookId, rows } = await setup();
    for (let i = 0; i < 2; i++) {
      await owner.t.mutation(api.members.add, { bookId, username: "ada" });
      await ada.t.mutation(api.members.decline, { bookId });
    }
    await expect(owner.t.mutation(api.members.add, { bookId, username: "ada" })).rejects.toThrow();
    expect(await rows()).toHaveLength(0);
  });

  test("a repeated invitation while unread rings once; after a decline a new one rings again", async () => {
    const { t, owner, ada, bookId } = await setup();
    await owner.t.mutation(api.members.add, { bookId, username: "ada" });
    await owner.t.mutation(api.members.add, { bookId, username: "ada" });
    await ada.t.mutation(api.members.decline, { bookId });
    await owner.t.mutation(api.members.add, { bookId, username: "ada" });
    const stored = await t.run((ctx) => ctx.db.query("notifications").collect());
    expect(stored.filter((n) => n.kind === "invite")).toHaveLength(1);
  });
});
