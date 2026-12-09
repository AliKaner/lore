/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import type { TestConvex } from "convex-test";
import type { Id } from "./_generated/dataModel";
import type schema from "./schema";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

const DAY = 86_400_000;

// books.remove schedules a purge 30 days out; fake timers keep that timer from
// firing while a test runs. Move the clock only with vi.setSystemTime.
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function world() {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const coauthor = await signInAsNewUser(t, authApi);
  const beta = await signInAsNewUser(t, authApi);
  const stranger = await signInAsNewUser(t, authApi);
  const signedOut = t;
  const make = async (visibility: "public" | "private") => {
    const bookId = await owner.t.mutation(api.books.create, { title: `K-${visibility}`, visibility });
    const chapterId = await owner.t.mutation(api.chapters.create, { bookId, title: "Bir", content: "{}", status: "published" });
    await t.run(async (ctx) => {
      await ctx.db.insert("bookMembers", { bookId, userId: coauthor.userId, addedAt: Date.now() });
      await ctx.db.insert("betaReaders", { bookId, userId: beta.userId, addedAt: Date.now() });
    });
    return { bookId, chapterId };
  };
  return { t, owner, coauthor, beta, stranger, signedOut, make };
}

const bookOf = (t: TestConvex<typeof schema>, bookId: Id<"books">) => t.run((ctx) => ctx.db.get(bookId));

describe("moving a writing to the trash", () => {
  test.each(["public", "private"] as const)("a %s writing is hidden from everyone but its owner and restored as it was", async (visibility) => {
    const w = await world();
    const { bookId, chapterId } = await w.make(visibility);
    await w.owner.t.mutation(api.books.remove, { bookId });

    const row = await bookOf(w.t, bookId);
    expect(row?.trashedAt).toBeTypeOf("number");
    expect(row?.trashedVisibility).toBe(visibility);
    expect(row?.visibility).toBe("private");

    // Owner opens it (to restore it), nobody else does — co-author and beta reader included.
    expect((await w.owner.t.query(api.books.get, { bookId }))?.trashedAt).toBeTypeOf("number");
    for (const who of [w.coauthor, w.beta, w.stranger, { t: w.signedOut }]) {
      expect(await who.t.query(api.books.get, { bookId })).toBeNull();
      expect(await who.t.query(api.chapters.get, { chapterId })).toBeNull();
    }
    // The raw trash bookkeeping never leaves the server.
    expect(await w.owner.t.query(api.books.get, { bookId })).not.toHaveProperty("trashedVisibility");

    await w.owner.t.mutation(api.books.restore, { bookId });
    const back = await bookOf(w.t, bookId);
    expect(back?.visibility).toBe(visibility);
    expect(back?.trashedAt).toBeUndefined();
    expect(back?.trashedVisibility).toBeUndefined();
    // Co-author and beta reader get their access back.
    expect((await w.coauthor.t.query(api.books.get, { bookId }))?._id).toBe(bookId);
    expect((await w.beta.t.query(api.books.get, { bookId }))?._id).toBe(bookId);
    expect((await w.stranger.t.query(api.books.get, { bookId })) !== null).toBe(visibility === "public");
  });

  test("a trashed writing leaves every public list, the shelf and the desk, and shows only in its owner's trash", async () => {
    const w = await world();
    const { bookId } = await w.make("public");
    expect((await w.stranger.t.query(api.books.listPublic, { paginationOpts: { numItems: 10, cursor: null } })).page.map((b) => b._id)).toEqual([bookId]);

    await w.owner.t.mutation(api.books.remove, { bookId });
    expect((await w.stranger.t.query(api.books.listPublic, { paginationOpts: { numItems: 10, cursor: null } })).page).toEqual([]);
    expect(await w.stranger.t.query(api.books.listPublicByOwner, { userId: w.owner.userId })).toEqual([]);
    expect(await w.owner.t.query(api.books.listMine, {})).toEqual([]);
    expect(await w.owner.t.query(api.books.myDesk, {})).toEqual([]);
    expect(await w.coauthor.t.query(api.members.sharedWithMe, {})).toEqual([]);

    const trash = await w.owner.t.query(api.books.trashed, {});
    expect(trash.map((b) => b._id)).toEqual([bookId]);
    expect(trash[0].deletesAt - trash[0].trashedAt).toBe(30 * DAY);
    expect(await w.stranger.t.query(api.books.trashed, {})).toEqual([]);
    expect(await w.coauthor.t.query(api.books.trashed, {})).toEqual([]);
    expect(await w.signedOut.query(api.books.trashed, {})).toEqual([]);
  });

  test("the trash lists newest first", async () => {
    const w = await world();
    const a = await w.make("public");
    const b = await w.make("private");
    await w.owner.t.mutation(api.books.remove, { bookId: a.bookId });
    vi.setSystemTime(Date.now() + 1000);
    await w.owner.t.mutation(api.books.remove, { bookId: b.bookId });
    expect((await w.owner.t.query(api.books.trashed, {})).map((x) => x._id)).toEqual([b.bookId, a.bookId]);
  });

  test("only the owner may trash, restore or delete; a co-author, beta reader, stranger or signed-out visitor may not", async () => {
    const w = await world();
    const { bookId } = await w.make("public");
    for (const who of [w.coauthor, w.beta, w.stranger, { t: w.signedOut }]) {
      await expect(who.t.mutation(api.books.remove, { bookId })).rejects.toThrow();
    }
    expect((await bookOf(w.t, bookId))?.trashedAt).toBeUndefined();

    await w.owner.t.mutation(api.books.remove, { bookId });
    for (const who of [w.coauthor, w.beta, w.stranger, { t: w.signedOut }]) {
      await expect(who.t.mutation(api.books.restore, { bookId })).rejects.toThrow();
      await expect(who.t.mutation(api.books.deleteForever, { bookId })).rejects.toThrow();
    }
    const row = await bookOf(w.t, bookId);
    expect(row?.trashedAt).toBeTypeOf("number");
    expect(row?.visibility).toBe("private");
  });

  test("trashing twice keeps the first moment; restoring what is not in the trash changes nothing", async () => {
    const w = await world();
    const { bookId } = await w.make("public");
    await w.owner.t.mutation(api.books.restore, { bookId });
    expect((await bookOf(w.t, bookId))?.visibility).toBe("public");

    await w.owner.t.mutation(api.books.remove, { bookId });
    const first = (await bookOf(w.t, bookId))?.trashedAt;
    vi.setSystemTime(Date.now() + DAY);
    await w.owner.t.mutation(api.books.remove, { bookId });
    const again = await bookOf(w.t, bookId);
    expect(again?.trashedAt).toBe(first);
    // A second trashing must not overwrite what to restore to with "private".
    expect(again?.trashedVisibility).toBe("public");
    await w.owner.t.mutation(api.books.restore, { bookId });
    expect((await bookOf(w.t, bookId))?.visibility).toBe("public");
  });

  test("a writing without a remembered visibility comes back private", async () => {
    const w = await world();
    const { bookId } = await w.make("public");
    await w.owner.t.mutation(api.books.remove, { bookId });
    await w.t.run((ctx) => ctx.db.patch(bookId, { trashedVisibility: undefined }));
    await w.owner.t.mutation(api.books.restore, { bookId });
    expect((await bookOf(w.t, bookId))?.visibility).toBe("private");
  });
});

describe("what stops while a writing is in the trash", () => {
  test("a co-author cannot write in it; the owner still can", async () => {
    const w = await world();
    const { bookId, chapterId } = await w.make("public");
    await w.owner.t.mutation(api.books.remove, { bookId });
    await expect(
      w.coauthor.t.mutation(api.chapters.create, { bookId, parentChapterId: chapterId, title: "Yeni", content: "{}", status: "draft" }),
    ).rejects.toThrow();
    // The owner can still work on it before restoring.
    await w.owner.t.mutation(api.chapters.create, { bookId, parentChapterId: chapterId, title: "Yeni", content: "{}", status: "draft" });
    await expect(w.owner.t.mutation(api.books.update, { bookId, visibility: "public" })).rejects.toThrow();
  });

  test("nobody but the owner can like, comment, share or favourite it; likes cannot revive its visibility", async () => {
    const w = await world();
    const { bookId, chapterId } = await w.make("public");
    await w.owner.t.mutation(api.books.remove, { bookId });
    for (const who of [w.coauthor, w.beta, w.stranger]) {
      await expect(who.t.mutation(api.social.toggleLike, { targetType: "book", targetId: bookId })).rejects.toThrow();
      await expect(who.t.mutation(api.social.toggleLike, { targetType: "chapter", targetId: chapterId })).rejects.toThrow();
      await expect(who.t.mutation(api.social.addComment, { targetType: "book", targetId: bookId, content: "x" })).rejects.toThrow();
      await expect(who.t.mutation(api.social.recordShare, { targetType: "book", targetId: bookId })).rejects.toThrow();
      await expect(who.t.mutation(api.social.toggleFavorite, { targetType: "book", targetId: bookId })).rejects.toThrow();
    }
    expect(await w.t.run(async (ctx) => (await ctx.db.query("likes").collect()).length + (await ctx.db.query("comments").collect()).length)).toBe(0);
  });

  test("the beta invitation of a trashed writing no longer works, and its owner cannot manage readers until it is back", async () => {
    const w = await world();
    const { bookId } = await w.make("private");
    const token = await w.owner.t.mutation(api.beta.openLink, { bookId });
    await w.owner.t.mutation(api.books.remove, { bookId });
    expect(await w.stranger.t.query(api.beta.invitation, { token })).toBeNull();
    await expect(w.stranger.t.mutation(api.beta.join, { token })).rejects.toThrow();
    await expect(w.owner.t.mutation(api.beta.openLink, { bookId })).rejects.toThrow();

    await w.owner.t.mutation(api.books.restore, { bookId });
    expect((await w.stranger.t.query(api.beta.invitation, { token }))?.bookId).toBe(bookId);
  });
});

describe("deleting for good", () => {
  test("only from the trash; it takes the chapters and what hangs off them with it, and nothing of another writing", async () => {
    const w = await world();
    const gone = await w.make("public");
    const kept = await w.make("public");
    await w.stranger.t.mutation(api.social.toggleLike, { targetType: "chapter", targetId: gone.chapterId });
    await w.stranger.t.mutation(api.social.addComment, { targetType: "book", targetId: gone.bookId, content: "x" });
    await w.stranger.t.mutation(api.social.toggleLike, { targetType: "chapter", targetId: kept.chapterId });

    await expect(w.owner.t.mutation(api.books.deleteForever, { bookId: gone.bookId })).rejects.toThrow();
    expect(await bookOf(w.t, gone.bookId)).not.toBeNull();

    await w.owner.t.mutation(api.books.remove, { bookId: gone.bookId });
    await w.owner.t.mutation(api.books.deleteForever, { bookId: gone.bookId });
    await w.t.finishAllScheduledFunctions(vi.runAllTimers);

    await w.t.run(async (ctx) => {
      expect(await ctx.db.get(gone.bookId)).toBeNull();
      expect(await ctx.db.get(gone.chapterId)).toBeNull();
      expect(await ctx.db.query("comments").collect()).toEqual([]);
      const likes = await ctx.db.query("likes").collect();
      expect(likes.map((l) => l.targetId)).toEqual([kept.chapterId]);
      expect(await ctx.db.get(kept.bookId)).not.toBeNull();
      expect(await ctx.db.get(kept.chapterId)).not.toBeNull();
    });
    // The id no longer resolves for anyone — the owner gets nothing back either.
    expect(await w.owner.t.query(api.books.get, { bookId: gone.bookId })).toBeNull();
    await expect(w.owner.t.mutation(api.books.restore, { bookId: gone.bookId })).rejects.toThrow();
    expect(await w.owner.t.query(api.books.trashed, {})).toEqual([]);
  });
});

describe("deleting a chapter", () => {
  test("its author or the writing's owner may; nobody else; one with a continuation is refused", async () => {
    const w = await world();
    const { bookId, chapterId } = await w.make("public");
    // A branch by the stranger from the published chapter.
    const branch = await w.stranger.t.mutation(api.chapters.create, { bookId, parentChapterId: chapterId, title: "Dal", content: "{}", status: "published" });
    await expect(w.coauthor.t.mutation(api.chapters.remove, { chapterId: branch })).rejects.toThrow();
    await expect(w.beta.t.mutation(api.chapters.remove, { chapterId: branch })).rejects.toThrow();
    await expect(w.signedOut.mutation(api.chapters.remove, { chapterId: branch })).rejects.toThrow();
    // The root has a continuation: neither its author nor anyone else may drop it.
    await expect(w.owner.t.mutation(api.chapters.remove, { chapterId })).rejects.toThrow();
    expect(await w.t.run((ctx) => ctx.db.get(chapterId))).not.toBeNull();

    // The stranger removes their own branch; the writing's owner could have too.
    await w.stranger.t.mutation(api.chapters.remove, { chapterId: branch });
    expect(await w.t.run((ctx) => ctx.db.get(branch))).toBeNull();
    const second = await w.stranger.t.mutation(api.chapters.create, { bookId, parentChapterId: chapterId, title: "Dal2", content: "{}", status: "published" });
    await w.owner.t.mutation(api.chapters.remove, { chapterId: second });
    expect(await w.t.run((ctx) => ctx.db.get(second))).toBeNull();
  });

  test("removing the root clears the writing's root pointer; the canonical flag moves to a sibling; its likes and notes go", async () => {
    const w = await world();
    const { bookId } = await w.make("public");
    // Pick the freshly made root, then replace it with a childless one.
    const rootRow = await bookOf(w.t, bookId);
    const root = rootRow!.rootChapterId!;
    const a = await w.owner.t.mutation(api.chapters.create, { bookId, parentChapterId: root, title: "A", content: "{}", status: "published" });
    const b = await w.owner.t.mutation(api.chapters.create, { bookId, parentChapterId: root, title: "B", content: "{}", status: "published" });
    await w.owner.t.mutation(api.chapters.markCanonical, { chapterId: a });
    await w.stranger.t.mutation(api.social.toggleLike, { targetType: "chapter", targetId: a });

    await w.owner.t.mutation(api.chapters.remove, { chapterId: a });
    await w.t.finishAllScheduledFunctions(vi.runAllTimers);
    await w.t.run(async (ctx) => {
      expect((await ctx.db.get(b))?.isCanonical).toBe(true);
      expect(await ctx.db.query("likes").collect()).toEqual([]);
    });

    await w.owner.t.mutation(api.chapters.remove, { chapterId: b });
    await w.owner.t.mutation(api.chapters.remove, { chapterId: root });
    expect((await bookOf(w.t, bookId))?.rootChapterId).toBeUndefined();
  });
});
