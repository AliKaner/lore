/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import type { Doc, Id } from "./_generated/dataModel";
import { canViewBook, canViewChapter, canWriteBook, isBetaReader, isGroupReader, isMember, publicBook, viewableBook } from "./access";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

type Who = "owner" | "member" | "beta" | "stranger" | "anon";
const WHO: Who[] = ["owner", "member", "beta", "stranger", "anon"];

async function world() {
  const { t, authApi } = setupTest(modules);
  const ids = {} as Record<Exclude<Who, "anon">, Id<"users">>;
  for (const w of ["owner", "member", "beta", "stranger"] as const) ids[w] = (await signInAsNewUser(t, authApi)).userId;
  const idOf = (w: Who) => (w === "anon" ? null : ids[w]);

  const seedBook = (state: { visibility: "public" | "private"; trashed?: boolean }) =>
    t.run(async (ctx) => {
      const bookId = await ctx.db.insert("books", {
        title: "K",
        ownerId: ids.owner,
        visibility: state.visibility,
        likeCount: 0,
        shareCount: 0,
        createdAt: 1,
        betaToken: "secret",
        trashedVisibility: "public",
        ...(state.trashed ? { trashedAt: 5 } : {}),
      });
      await ctx.db.insert("bookMembers", { bookId, userId: ids.member, addedAt: 1 });
      await ctx.db.insert("betaReaders", { bookId, userId: ids.beta, addedAt: 1 });
      return bookId;
    });
  const seedChapter = (bookId: Id<"books">, status: "draft" | "published", authorId = ids.owner) =>
    t.run((ctx) =>
      ctx.db.insert("chapters", {
        bookId, authorId, title: "c", content: "{}", order: 0, isCanonical: true, status, likeCount: 0, shareCount: 0, createdAt: 1,
      }),
    );
  return { t, ids, idOf, seedBook, seedChapter };
}

type Case = { visibility: "public" | "private"; trashed: boolean };
const CASES: Case[] = [
  { visibility: "public", trashed: false },
  { visibility: "private", trashed: false },
  { visibility: "public", trashed: true },
  { visibility: "private", trashed: true },
];

describe("book access truth table", () => {
  test.each(CASES)("%j", async (c) => {
    const w = await world();
    const bookId = await w.seedBook(c);
    const got = await w.t.run(async (ctx) => {
      const book = (await ctx.db.get(bookId)) as Doc<"books">;
      const out: Record<string, boolean[]> = {};
      for (const who of WHO) {
        const id = w.idOf(who);
        out[who] = [
          canViewBook(book, id),
          await canWriteBook(ctx, book, id),
          (await viewableBook(ctx, bookId, id)) !== null,
          await isMember(ctx, bookId, id),
          await isBetaReader(ctx, bookId, id),
        ];
      }
      return out;
    });
    const live = !c.trashed;
    const pub = c.visibility === "public";
    // [canView, canWrite, viewable, isMember, isBeta]
    expect(got).toEqual({
      owner: [true, true, true, false, false],
      member: [live && pub, live, live, true, false],
      beta: [live && pub, false, live, false, true],
      stranger: [live && pub, false, live && pub, false, false],
      anon: [live && pub, false, live && pub, false, false],
    });
  });

  test("viewableBook is null for a book that no longer exists", async () => {
    const w = await world();
    const bookId = await w.seedBook({ visibility: "public" });
    await w.t.run((ctx) => ctx.db.delete(bookId));
    expect(await w.t.run((ctx) => viewableBook(ctx, bookId, w.ids.owner))).toBeNull();
  });

  test("membership is per book: a member of one book is a stranger to another", async () => {
    const w = await world();
    const a = await w.seedBook({ visibility: "private" });
    const b = await w.t.run((ctx) =>
      ctx.db.insert("books", { title: "B", ownerId: w.ids.owner, visibility: "private", likeCount: 0, shareCount: 0, createdAt: 1 }),
    );
    expect(await w.t.run((ctx) => isMember(ctx, a, w.ids.member))).toBe(true);
    expect(await w.t.run((ctx) => isMember(ctx, b, w.ids.member))).toBe(false);
    expect(await w.t.run((ctx) => isBetaReader(ctx, b, w.ids.beta))).toBe(false);
    expect(await w.t.run((ctx) => viewableBook(ctx, b, w.ids.member))).toBeNull();
  });

  test("a pending invitation is not membership; accepted and status-less rows are", async () => {
    const w = await world();
    const bookId = await w.seedBook({ visibility: "private" });
    const row = await w.t.run(async (ctx) => (await ctx.db.query("bookMembers").first())!._id);
    const probe = () =>
      w.t.run(async (ctx) => {
        const book = (await ctx.db.get(bookId))!;
        return [await isMember(ctx, bookId, w.ids.member), await canWriteBook(ctx, book, w.ids.member), (await viewableBook(ctx, bookId, w.ids.member)) !== null];
      });
    expect(await probe()).toEqual([true, true, true]);
    await w.t.run((ctx) => ctx.db.patch(row, { status: "pending" }));
    expect(await probe()).toEqual([false, false, false]);
    await w.t.run((ctx) => ctx.db.patch(row, { status: "accepted" }));
    expect(await probe()).toEqual([true, true, true]);
  });
});

describe("publicBook", () => {
  test("strips the beta secret and trash bookkeeping, keeps everything else", async () => {
    const w = await world();
    const bookId = await w.seedBook({ visibility: "private", trashed: true });
    const book = (await w.t.run((ctx) => ctx.db.get(bookId))) as Doc<"books">;
    const out = publicBook(book) as Record<string, unknown>;
    expect("betaToken" in out).toBe(false);
    expect("trashedVisibility" in out).toBe(false);
    const { betaToken, trashedVisibility, ...rest } = book;
    void betaToken; void trashedVisibility;
    expect(out).toEqual(rest);
    expect(out.trashedAt).toBe(5);
    // The source document is not mutated.
    expect(book.betaToken).toBe("secret");
  });

  test("a book without the secret passes through unchanged", async () => {
    const w = await world();
    const bookId = await w.t.run((ctx) =>
      ctx.db.insert("books", { title: "B", ownerId: w.ids.owner, visibility: "public", likeCount: 0, shareCount: 0, createdAt: 1 }),
    );
    const book = (await w.t.run((ctx) => ctx.db.get(bookId))) as Doc<"books">;
    expect(publicBook(book)).toEqual(book);
  });
});

describe("canViewChapter", () => {
  test.each(CASES)("published and draft chapters in %j", async (c) => {
    const w = await world();
    const bookId = await w.seedBook(c);
    const published = await w.seedChapter(bookId, "published");
    const draft = await w.seedChapter(bookId, "draft");
    const got = await w.t.run(async (ctx) => {
      const out: Record<string, boolean[]> = {};
      for (const who of WHO) {
        const id = w.idOf(who);
        out[who] = [
          await canViewChapter(ctx, (await ctx.db.get(published))!, id),
          await canViewChapter(ctx, (await ctx.db.get(draft))!, id),
        ];
      }
      return out;
    });
    const live = !c.trashed;
    const pub = c.visibility === "public";
    // The author (owner) always sees their own text; drafts are nobody else's.
    expect(got).toEqual({
      owner: [true, true],
      member: [live, false],
      beta: [live, false],
      stranger: [live && pub, false],
      anon: [live && pub, false],
    });
  });

  test("a branch author keeps their text after the book turns private or is trashed; a stranger's draft is theirs alone", async () => {
    const w = await world();
    const bookId = await w.seedBook({ visibility: "private", trashed: true });
    const mine = await w.seedChapter(bookId, "published", w.ids.stranger);
    const myDraft = await w.seedChapter(bookId, "draft", w.ids.stranger);
    const got = await w.t.run(async (ctx) => {
      const a = (await ctx.db.get(mine))!;
      const d = (await ctx.db.get(myDraft))!;
      return [
        await canViewChapter(ctx, a, w.ids.stranger),
        await canViewChapter(ctx, d, w.ids.stranger),
        await canViewChapter(ctx, d, w.ids.owner),
        await canViewChapter(ctx, a, null),
      ];
    });
    expect(got).toEqual([true, true, false, false]);
  });
});

describe("group readers", () => {
  // The stranger of the world sits in the group; the co-author is merely invited.
  test.each(CASES)("a seat in a group the writing is shared with, in %j", async (c) => {
    const w = await world();
    const bookId = await w.seedBook(c);
    const published = await w.seedChapter(bookId, "published");
    const draft = await w.seedChapter(bookId, "draft");
    await w.t.run(async (ctx) => {
      const groupId = await ctx.db.insert("readingGroups", { ownerId: w.ids.owner, name: "G", createdAt: 1 });
      await ctx.db.insert("groupMembers", { groupId, userId: w.ids.owner, addedAt: 1, status: "accepted" });
      await ctx.db.insert("groupMembers", { groupId, userId: w.ids.stranger, addedAt: 1, status: "accepted" });
      await ctx.db.insert("groupMembers", { groupId, userId: w.ids.member, addedAt: 1, status: "pending" });
      await ctx.db.insert("groupBooks", { groupId, bookId, sharedBy: w.ids.owner, sharedAt: 1 });
    });
    const got = await w.t.run(async (ctx) => {
      const out: Record<string, boolean[]> = {};
      for (const who of WHO) {
        const id = w.idOf(who);
        const book = (await ctx.db.get(bookId))!;
        out[who] = [
          await isGroupReader(ctx, bookId, id),
          await canWriteBook(ctx, book, id),
          (await viewableBook(ctx, bookId, id)) !== null,
          await canViewChapter(ctx, (await ctx.db.get(published))!, id),
          await canViewChapter(ctx, (await ctx.db.get(draft))!, id),
        ];
      }
      return out;
    });
    const live = !c.trashed;
    const pub = c.visibility === "public";
    // [groupReader, canWrite, viewable, publishedChapter, draftChapter]
    expect(got).toEqual({
      owner: [true, true, true, true, true],
      // Invited, not seated: nothing from the group (a co-author still has the writing).
      member: [false, live, live, live, false],
      beta: [false, false, live, live, false],
      stranger: [true, false, live, live, false],
      anon: [false, false, live && pub, live && pub, false],
    });
  });

  test("a seat in the group counts only for the writings shared with it", async () => {
    const w = await world();
    const shared = await w.seedBook({ visibility: "private" });
    const other = await w.seedBook({ visibility: "private" });
    await w.t.run(async (ctx) => {
      const groupId = await ctx.db.insert("readingGroups", { ownerId: w.ids.owner, name: "G", createdAt: 1 });
      await ctx.db.insert("groupMembers", { groupId, userId: w.ids.stranger, addedAt: 1, status: "accepted" });
      await ctx.db.insert("groupBooks", { groupId, bookId: shared, sharedBy: w.ids.owner, sharedAt: 1 });
    });
    const got = await w.t.run(async (ctx) => [
      await isGroupReader(ctx, shared, w.ids.stranger),
      await isGroupReader(ctx, other, w.ids.stranger),
      (await viewableBook(ctx, other, w.ids.stranger)) !== null,
    ]);
    expect(got).toEqual([true, false, false]);
  });
});
