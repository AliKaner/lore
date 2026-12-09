/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

async function setup() {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const reader = await signInAsNewUser(t, authApi);
  const stranger = await signInAsNewUser(t, authApi);
  const bookId = await owner.t.mutation(api.books.create, { title: "Kitap", visibility: "public" });
  const chapterId = await owner.t.mutation(api.chapters.create, {
    bookId,
    title: "Bölüm",
    content: "{}",
    status: "published",
  });
  return { t, owner, reader, stranger, bookId, chapterId };
}

describe("private beta invitation secret", () => {
  test("no public payload carries the beta token; only the owner's panel does", async () => {
    const { t, owner, reader, stranger, bookId, chapterId } = await setup();
    await owner.t.mutation(api.bookTags.set, { bookId, tags: ["etiket"] });
    const everyone = async (who: typeof owner) =>
      JSON.stringify([
        await who.t.query(api.books.get, { bookId }),
        await who.t.query(api.books.listPublic, { paginationOpts: { numItems: 10, cursor: null } }),
        await who.t.query(api.books.listPublicByOwner, { userId: owner.userId }),
        await who.t.query(api.bookTags.searchPublic, { tag: "etiket" }),
        await who.t.query(api.reading.myLibrary, {}),
      ]);
    const token = await owner.t.mutation(api.beta.openLink, { bookId });
    expect(token).toMatch(/^[0-9a-f]{32}$/);
    await reader.t.mutation(api.reading.markChapterRead, { chapterId });
    await reader.t.mutation(api.beta.join, { token });

    for (const who of [owner, reader, stranger]) {
      expect(await everyone(who)).not.toContain(token);
    }
    expect(await t.query(api.books.get, { bookId })).not.toHaveProperty("betaToken");
    const own = await owner.t.query(api.books.listMine, {});
    expect(JSON.stringify(own)).not.toContain(token);
    expect(JSON.stringify(await owner.t.query(api.books.myDesk, {}))).not.toContain(token);

    expect((await owner.t.query(api.beta.panel, { bookId }))?.token).toBe(token);
    expect(await stranger.t.query(api.beta.panel, { bookId })).toBeNull();
    expect(await reader.t.query(api.beta.panel, { bookId })).toBeNull();
  });
});

describe("a reader who lost access", () => {
  test("a book that went private or to the trash leaves their library", async () => {
    const { reader, owner, bookId, chapterId } = await setup();
    await reader.t.mutation(api.reading.markChapterRead, { chapterId });
    expect(await reader.t.query(api.reading.myLibrary, {})).toHaveLength(1);

    await owner.t.mutation(api.books.update, { bookId, visibility: "private" });
    expect(await reader.t.query(api.reading.myLibrary, {})).toHaveLength(0);

    await owner.t.mutation(api.books.update, { bookId, visibility: "public" });
    expect(await reader.t.query(api.reading.myLibrary, {})).toHaveLength(1);
    await owner.t.mutation(api.books.remove, { bookId });
    expect(await reader.t.query(api.reading.myLibrary, {})).toHaveLength(0);
  });

  test("the library lists the most recently read book first", async () => {
    const { reader, owner, chapterId } = await setup();
    const second = await owner.t.mutation(api.books.create, { title: "İkinci", visibility: "public" });
    const secondChapter = await owner.t.mutation(api.chapters.create, {
      bookId: second,
      title: "B",
      content: "{}",
      status: "published",
    });
    await reader.t.mutation(api.reading.markChapterRead, { chapterId });
    await reader.t.mutation(api.reading.markChapterRead, { chapterId: secondChapter });
    const library = await reader.t.query(api.reading.myLibrary, {});
    expect(library[0]?.book._id).toBe(second);
  });
});

describe("social actions on something the viewer cannot see", () => {
  test("comment, like, share, favourite and report all fail alike on a private book", async () => {
    const { t, owner, stranger, bookId, chapterId } = await setup();
    await owner.t.mutation(api.books.update, { bookId, visibility: "private" });
    const ghost = await t.run(async (ctx) => {
      const id = await ctx.db.insert("books", {
        title: "x",
        ownerId: owner.userId,
        visibility: "public",
        likeCount: 0,
        shareCount: 0,
        createdAt: 1,
      });
      await ctx.db.delete(id);
      return id;
    });

    const messages = async (run: (id: string) => Promise<unknown>) => {
      const out: string[] = [];
      for (const id of [bookId as string, ghost as string, "not-an-id"]) {
        out.push(await run(id).then(() => "ok", (e: Error) => e.message));
      }
      return out;
    };

    const comment = await messages((targetId) =>
      stranger.t.mutation(api.social.addComment, { targetType: "book", targetId, content: "merhaba" }),
    );
    expect(new Set(comment).size).toBe(1);
    expect(comment[0]).not.toBe("ok");

    const like = await messages((targetId) => stranger.t.mutation(api.social.toggleLike, { targetType: "book", targetId }));
    expect(new Set(like).size).toBe(1);
    expect(like[0]).not.toBe("ok");

    const share = await messages((targetId) => stranger.t.mutation(api.social.recordShare, { targetType: "book", targetId }));
    expect(new Set(share).size).toBe(1);
    expect(share[0]).not.toBe("ok");

    const favorite = await messages((targetId) =>
      stranger.t.mutation(api.social.toggleFavorite, { targetType: "book", targetId }),
    );
    expect(new Set(favorite).size).toBe(1);
    expect(favorite[0]).not.toBe("ok");

    const report = await messages((targetId) =>
      stranger.t.mutation(api.reports.create, { targetType: "book", targetId, reason: "kötü" }),
    );
    expect(new Set(report).size).toBe(1);
    expect(report[0]).not.toBe("ok");

    const onChapter = await stranger.t
      .mutation(api.social.addComment, { targetType: "chapter", targetId: chapterId, content: "merhaba" })
      .then(() => "ok", (e: Error) => e.message);
    expect(onChapter).toBe(comment[0]);

    const stored = await t.run(async (ctx) => ({
      comments: await ctx.db.query("comments").collect(),
      likes: await ctx.db.query("likes").collect(),
      shares: await ctx.db.query("shares").collect(),
      favorites: await ctx.db.query("favorites").collect(),
      reports: await ctx.db.query("reports").collect(),
      book: await ctx.db.get(bookId),
    }));
    expect(stored.comments).toHaveLength(0);
    expect(stored.likes).toHaveLength(0);
    expect(stored.shares).toHaveLength(0);
    expect(stored.favorites).toHaveLength(0);
    expect(stored.reports).toHaveLength(0);
    expect(stored.book?.likeCount).toBe(0);
    expect(stored.book?.shareCount).toBe(0);
  });

  test("the same actions work on a public book; a share counts once per person", async () => {
    const { stranger, reader, t, bookId } = await setup();
    await stranger.t.mutation(api.social.addComment, { targetType: "book", targetId: bookId, content: "güzel" });
    expect((await stranger.t.mutation(api.social.toggleLike, { targetType: "book", targetId: bookId })).liked).toBe(true);
    expect((await stranger.t.mutation(api.social.toggleFavorite, { targetType: "book", targetId: bookId })).favorited).toBe(true);
    await stranger.t.mutation(api.social.recordShare, { targetType: "book", targetId: bookId });
    await stranger.t.mutation(api.social.recordShare, { targetType: "book", targetId: bookId });
    await reader.t.mutation(api.social.recordShare, { targetType: "book", targetId: bookId });
    const book = await t.run((ctx) => ctx.db.get(bookId));
    expect(book?.shareCount).toBe(2);
    expect(book?.likeCount).toBe(1);
  });

  test("comments and report reasons have a length cap", async () => {
    const { stranger, bookId } = await setup();
    await expect(
      stranger.t.mutation(api.social.addComment, { targetType: "book", targetId: bookId, content: "a".repeat(2001) }),
    ).rejects.toThrow();
    await stranger.t.mutation(api.social.addComment, { targetType: "book", targetId: bookId, content: "a".repeat(2000) });
    await expect(
      stranger.t.mutation(api.reports.create, { targetType: "book", targetId: bookId, reason: "a".repeat(1001) }),
    ).rejects.toThrow();
  });

  test("reporting is rate limited", async () => {
    const { t, stranger, owner } = await setup();
    const results: boolean[] = [];
    for (let i = 0; i < 8; i += 1) {
      const id = await t.run((ctx) =>
        ctx.db.insert("books", {
          title: `K${i}`,
          ownerId: owner.userId,
          visibility: "public",
          likeCount: 0,
          shareCount: 0,
          createdAt: 1,
        }),
      );
      results.push(
        await stranger.t.mutation(api.reports.create, { targetType: "book", targetId: id, reason: "kötü" }).then(
          () => true,
          () => false,
        ),
      );
    }
    expect(results.filter(Boolean).length).toBeLessThan(8);
    expect(results[0]).toBe(true);
  });
});

describe("reports", () => {
  test("admins see every open report; the owner sees theirs without the reporter", async () => {
    const { t, owner, stranger, reader, bookId } = await setup();
    const otherBook = await reader.t.mutation(api.books.create, { title: "Başka", visibility: "public" });
    const comment = await stranger.t.mutation(api.social.addComment, {
      targetType: "book",
      targetId: bookId,
      content: "kaba bir yorum",
    });
    await stranger.t.mutation(api.reports.create, { targetType: "book", targetId: bookId, reason: "telif" });
    await owner.t.mutation(api.reports.create, { targetType: "book", targetId: otherBook, reason: "spam" });
    const commentReport = await reader.t.mutation(api.reports.create, {
      targetType: "comment",
      targetId: comment,
      reason: "hakaret",
    });

    const mine = await owner.t.query(api.reports.listForMyBooks, {});
    expect(mine.map((r) => r.reason).sort()).toEqual(["hakaret", "telif"]);
    expect(JSON.stringify(mine)).not.toContain(stranger.userId);
    expect(JSON.stringify(mine)).not.toContain(reader.userId);
    expect(mine.find((r) => r.targetType === "comment")?.excerpt).toBe("kaba bir yorum");

    await expect(stranger.t.query(api.reports.listOpenForAdmin, {})).rejects.toThrow();
    await expect(owner.t.query(api.reports.listOpenForAdmin, {})).rejects.toThrow();

    await t.run((ctx) => ctx.db.patch(stranger.userId, { isAdmin: true }));
    const all = await stranger.t.query(api.reports.listOpenForAdmin, {});
    expect(all.map((r) => r.reason).sort()).toEqual(["hakaret", "spam", "telif"]);
    expect(all.find((r) => r.reason === "spam")?.reporterId).toBe(owner.userId);

    // Neither a stranger to the book nor a non-admin can close one; an admin can.
    await expect(reader.t.mutation(api.reports.resolve, { reportId: commentReport })).rejects.toThrow();
    await stranger.t.mutation(api.reports.resolve, { reportId: commentReport });
    expect(await stranger.t.query(api.reports.listOpenForAdmin, {})).toHaveLength(2);
  });

  test("reports made before the writing was recorded on them still reach the owner", async () => {
    const { t, owner, stranger, bookId } = await setup();
    await t.run((ctx) =>
      ctx.db.insert("reports", {
        reporterId: stranger.userId,
        targetType: "book",
        targetId: bookId,
        reason: "eski",
        status: "open",
        createdAt: 1,
      }),
    );
    const mine = await owner.t.query(api.reports.listForMyBooks, {});
    expect(mine.map((r) => r.reason)).toEqual(["eski"]);
    expect(await stranger.t.query(api.reports.listForMyBooks, {})).toHaveLength(0);
  });
});

describe("+18 writings", () => {
  test("quote text of a +18 writing is withheld from everyone but the one who saved it", async () => {
    const { t, owner, reader, stranger, bookId, chapterId } = await setup();
    await owner.t.mutation(api.books.update, { bookId, adult: true });
    await reader.t.mutation(api.quotes.add, { chapterId, quote: "çok özel satır", before: "" });

    const seenByOthers = await stranger.t.query(api.quotes.forUser, { userId: reader.userId });
    expect(seenByOthers).toHaveLength(1);
    expect(seenByOthers[0]).toMatchObject({ quote: null, adult: true });
    expect(JSON.stringify(seenByOthers)).not.toContain("çok özel satır");
    expect(JSON.stringify(await t.query(api.quotes.forUser, { userId: reader.userId }))).not.toContain("çok özel satır");

    const seenByMe = await reader.t.query(api.quotes.forUser, { userId: reader.userId });
    expect(seenByMe[0]).toMatchObject({ quote: "çok özel satır", adult: true });
  });

  test("the follow feed, shelf and tag search carry the +18 flag", async () => {
    const { owner, reader, bookId, chapterId } = await setup();
    await owner.t.mutation(api.books.update, { bookId, adult: true });
    await owner.t.mutation(api.bookTags.set, { bookId, tags: ["etiket"] });
    await reader.t.mutation(api.follows.toggle, { userId: owner.userId });

    const feed = await reader.t.query(api.follows.feed, {});
    expect(feed?.items.find((i) => i._id === chapterId)?.bookAdult).toBe(true);
    const shelf = await reader.t.query(api.books.listPublicByOwner, { userId: owner.userId });
    expect(shelf[0]?.adult).toBe(true);
    const tagged = await reader.t.query(api.bookTags.searchPublic, { tag: "etiket" });
    expect(tagged[0]?.adult).toBe(true);
    const notes = await owner.t.query(api.notifications.list, {});
    expect(notes.every((n) => typeof n.bookAdult === "boolean")).toBe(true);
  });
});

describe("visibility of a private writing's details", () => {
  test("tags, chapter authors and suggestions are hidden from outsiders", async () => {
    const { owner, stranger, bookId, chapterId } = await setup();
    await owner.t.mutation(api.bookTags.set, { bookId, tags: ["gizli"] });
    expect(await stranger.t.query(api.bookTags.forBook, { bookId })).toEqual(["gizli"]);
    expect(Object.keys(await stranger.t.query(api.members.chapterAuthors, { bookId }))).toHaveLength(1);

    await owner.t.mutation(api.books.update, { bookId, visibility: "private" });
    expect(await stranger.t.query(api.bookTags.forBook, { bookId })).toEqual([]);
    expect(await stranger.t.query(api.members.chapterAuthors, { bookId })).toEqual({});
    expect(await stranger.t.query(api.proposals.listForChapter, { chapterId })).toBeNull();

    expect(await owner.t.query(api.bookTags.forBook, { bookId })).toEqual(["gizli"]);
    expect(Object.keys(await owner.t.query(api.members.chapterAuthors, { bookId }))).toHaveLength(1);
  });
});

describe("public profile and length caps", () => {
  test("the public profile leaves out private settings; the bio is capped", async () => {
    const { t, reader, stranger } = await setup();
    await t.run((ctx) => ctx.db.patch(reader.userId, { tzOffset: 180, writingGoal: 500, isAdmin: true }));
    const profile = await stranger.t.query(api.users.publicProfile, { userId: reader.userId });
    expect(profile).not.toBeNull();
    for (const key of ["tzOffset", "writingGoal", "readingGoal", "isAdmin", "theme", "deletedAt"]) {
      expect(profile).not.toHaveProperty(key);
    }
    expect(profile).toMatchObject({ _id: reader.userId, level: 1, xp: 0 });

    await expect(reader.t.mutation(api.users.updateProfile, { bio: "a".repeat(1001) })).rejects.toThrow();
    await reader.t.mutation(api.users.updateProfile, { bio: "a".repeat(1000) });
  });

  test("book titles and descriptions have length caps", async () => {
    const { owner, bookId } = await setup();
    await expect(owner.t.mutation(api.books.create, { title: "a".repeat(161), visibility: "public" })).rejects.toThrow();
    await expect(
      owner.t.mutation(api.books.create, { title: "a", description: "a".repeat(4001), visibility: "public" }),
    ).rejects.toThrow();
    await expect(owner.t.mutation(api.books.update, { bookId, title: "a".repeat(161) })).rejects.toThrow();
    await expect(owner.t.mutation(api.books.update, { bookId, description: "a".repeat(4001) })).rejects.toThrow();
    await owner.t.mutation(api.books.update, { bookId, title: "a".repeat(160), description: "a".repeat(4000) });
  });
});

describe("trash list", () => {
  test("shows the newest trashed writings first", async () => {
    const { owner } = await setup();
    const ids = [];
    for (let i = 0; i < 3; i += 1) {
      const id = await owner.t.mutation(api.books.create, { title: `T${i}`, visibility: "private" });
      await owner.t.mutation(api.books.remove, { bookId: id });
      ids.push(id);
    }
    const trashed = await owner.t.query(api.books.trashed, {});
    expect(trashed).toHaveLength(3);
    expect(trashed.map((b) => b.title)).toEqual(["T2", "T1", "T0"]);
  });
});
