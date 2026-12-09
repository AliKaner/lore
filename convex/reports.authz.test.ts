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
  const reporter = await signInAsNewUser(t, authApi);
  const second = await signInAsNewUser(t, authApi);
  const admin = await signInAsNewUser(t, authApi);
  await t.run((ctx) => ctx.db.patch(admin.userId, { isAdmin: true }));

  const make = (visibility: "public" | "private" = "public", ownerId: Id<"users"> = owner.userId) =>
    t.run(async (ctx) => {
      const stamp = Date.now();
      const bookId = await ctx.db.insert("books", { title: "Kitap", ownerId, visibility, likeCount: 0, shareCount: 0, createdAt: stamp });
      const chapterId = await ctx.db.insert("chapters", { bookId, authorId: ownerId, title: "B", content: "{}", order: 0, isCanonical: true, status: "published", likeCount: 0, shareCount: 0, createdAt: stamp });
      const draftId = await ctx.db.insert("chapters", { bookId, authorId: ownerId, title: "T", content: "{}", order: 1, isCanonical: false, status: "draft", likeCount: 0, shareCount: 0, createdAt: stamp });
      await ctx.db.insert("bookMembers", { bookId, userId: coauthor.userId, addedAt: stamp });
      const commentId = await ctx.db.insert("comments", { userId: second.userId, targetType: "chapter", targetId: chapterId, content: "x".repeat(300), createdAt: stamp });
      return { bookId, chapterId, draftId, commentId };
    });
  const reports = () => t.run((ctx) => ctx.db.query("reports").collect());
  return { t, owner, coauthor, reporter, second, admin, make, reports };
}

describe("reports.create", () => {
  test("a signed-out visitor cannot report", async () => {
    const w = await world();
    const open = await w.make();
    await expect(w.t.mutation(api.reports.create, { targetType: "book", targetId: open.bookId, reason: "x" })).rejects.toThrow();
    expect(await w.reports()).toEqual([]);
  });

  test("books, chapters and comments of an open writing can be reported; each report records the writing", async () => {
    const w = await world();
    const open = await w.make();
    await w.reporter.t.mutation(api.reports.create, { targetType: "book", targetId: open.bookId, reason: "a" });
    await w.reporter.t.mutation(api.reports.create, { targetType: "chapter", targetId: open.chapterId, reason: "b" });
    await w.reporter.t.mutation(api.reports.create, { targetType: "comment", targetId: open.commentId, reason: "c" });
    const rows = await w.reports();
    expect(rows.map((r) => [r.targetType, r.status, r.bookId])).toEqual([
      ["book", "open", open.bookId],
      ["chapter", "open", open.bookId],
      ["comment", "open", open.bookId],
    ]);
    expect(new Set(rows.map((r) => r.reporterId))).toEqual(new Set([w.reporter.userId]));
  });

  test("what the reporter cannot see cannot be reported, and looks the same as what does not exist", async () => {
    const w = await world();
    const priv = await w.make("private");
    const open = await w.make();
    const attempt = async (targetType: "book" | "chapter" | "comment", targetId: string) => {
      try {
        await w.reporter.t.mutation(api.reports.create, { targetType, targetId, reason: "r" });
      } catch (error) {
        return (error as Error).message;
      }
      return null;
    };
    const missing = await attempt("book", "nope");
    expect(missing).toBeTypeOf("string");
    expect(await attempt("book", priv.bookId)).toBe(missing);
    expect(await attempt("chapter", priv.chapterId)).toBe(missing);
    expect(await attempt("comment", priv.commentId)).toBe(missing);
    expect(await attempt("chapter", open.draftId)).toBe(missing);
    // A comment id passed as a book id is not a book.
    expect(await attempt("book", open.commentId)).toBe(missing);
    expect(await w.reports()).toEqual([]);

    // Trash hides it from reporters too.
    await w.owner.t.mutation(api.books.remove, { bookId: open.bookId });
    expect(await attempt("book", open.bookId)).toBe(missing);
  });

  test("the reason is trimmed and bounded at 1000 characters", async () => {
    const w = await world();
    const open = await w.make();
    const book = { targetType: "book", targetId: open.bookId } as const;
    await expect(w.reporter.t.mutation(api.reports.create, { ...book, reason: "   " })).rejects.toThrow();
    await expect(w.reporter.t.mutation(api.reports.create, { ...book, reason: "a".repeat(1001) })).rejects.toThrow();
    expect(await w.reports()).toEqual([]);
    await w.reporter.t.mutation(api.reports.create, { ...book, reason: `  ${"a".repeat(1000)}  ` });
    expect((await w.reports())[0].reason).toHaveLength(1000);
  });

  test("reporting the same thing again while open changes nothing; after it is resolved, or from someone else, it counts anew", async () => {
    const w = await world();
    const open = await w.make();
    const book = { targetType: "book", targetId: open.bookId } as const;
    const first = await w.reporter.t.mutation(api.reports.create, { ...book, reason: "bir" });
    expect(await w.reporter.t.mutation(api.reports.create, { ...book, reason: "iki" })).toBe(first);
    expect(await w.reports()).toHaveLength(1);
    expect((await w.reports())[0].reason).toBe("bir");

    const fromSecond = await w.second.t.mutation(api.reports.create, { ...book, reason: "bir" });
    expect(fromSecond).not.toBe(first);

    await w.admin.t.mutation(api.reports.resolve, { reportId: first });
    const again = await w.reporter.t.mutation(api.reports.create, { ...book, reason: "yine" });
    expect(again).not.toBe(first);
    expect(await w.reports()).toHaveLength(3);
  });

  test("reportCreate is limited to 5 in a burst per person, others are not slowed, and the allowance refills", async () => {
    const w = await world();
    const books = [];
    for (let i = 0; i < 7; i++) books.push((await w.make()).bookId);
    for (const bookId of books.slice(0, 5)) await w.reporter.t.mutation(api.reports.create, { targetType: "book", targetId: bookId, reason: "r" });
    await expect(w.reporter.t.mutation(api.reports.create, { targetType: "book", targetId: books[5], reason: "r" })).rejects.toThrow();
    expect(await w.reports()).toHaveLength(5);
    await w.second.t.mutation(api.reports.create, { targetType: "book", targetId: books[5], reason: "r" });

    // 10 an hour: after 6 minutes there is room for one more.
    vi.setSystemTime(Date.now() + 6 * 60_000 + 1000);
    await w.reporter.t.mutation(api.reports.create, { targetType: "book", targetId: books[5], reason: "r" });
    await expect(w.reporter.t.mutation(api.reports.create, { targetType: "book", targetId: books[6], reason: "r" })).rejects.toThrow();
  });
});

describe("reports.listForMyBooks and resolve", () => {
  test("a writer sees open reports on their own writings only — never the reporter — newest first, with a short excerpt of a reported comment", async () => {
    const w = await world();
    const mine = await w.make();
    const others = await w.make("public", w.second.userId);
    await w.reporter.t.mutation(api.reports.create, { targetType: "book", targetId: mine.bookId, reason: "ilk" });
    vi.setSystemTime(Date.now() + 10);
    await w.reporter.t.mutation(api.reports.create, { targetType: "comment", targetId: mine.commentId, reason: "ikinci" });
    await w.reporter.t.mutation(api.reports.create, { targetType: "book", targetId: others.bookId, reason: "başkasının" });

    const list = await w.owner.t.query(api.reports.listForMyBooks, {});
    expect(list.map((r) => r.reason)).toEqual(["ikinci", "ilk"]);
    expect(list[0].excerpt).toHaveLength(200);
    expect(list[1].excerpt).toBeNull();
    expect(list[0]).toMatchObject({ bookId: mine.bookId, bookTitle: "Kitap", targetType: "comment" });
    for (const report of list) expect(report).not.toHaveProperty("reporterId");

    // Neither the reporter, a co-author, nor another writer sees them.
    expect(await w.reporter.t.query(api.reports.listForMyBooks, {})).toEqual([]);
    expect(await w.coauthor.t.query(api.reports.listForMyBooks, {})).toEqual([]);
    expect((await w.second.t.query(api.reports.listForMyBooks, {})).map((r) => r.reason)).toEqual(["başkasının"]);
    await expect(w.t.query(api.reports.listForMyBooks, {})).rejects.toThrow();
  });

  test("a report made before reports carried their writing is still found by its target", async () => {
    const w = await world();
    const mine = await w.make();
    const others = await w.make("public", w.second.userId);
    await w.t.run(async (ctx) => {
      await ctx.db.insert("reports", { reporterId: w.reporter.userId, targetType: "chapter", targetId: mine.chapterId, reason: "eski", status: "open", createdAt: 1 });
      await ctx.db.insert("reports", { reporterId: w.reporter.userId, targetType: "book", targetId: others.bookId, reason: "eski başkası", status: "open", createdAt: 2 });
    });
    expect((await w.owner.t.query(api.reports.listForMyBooks, {})).map((r) => r.reason)).toEqual(["eski"]);
    const legacy = (await w.t.run((ctx) => ctx.db.query("reports").first()))!;
    await w.owner.t.mutation(api.reports.resolve, { reportId: legacy._id });
    expect(await w.owner.t.query(api.reports.listForMyBooks, {})).toEqual([]);
    // Resolving a legacy report about someone else's writing is refused.
    const foreign = (await w.reports()).find((r) => r.reason === "eski başkası")!;
    await expect(w.owner.t.mutation(api.reports.resolve, { reportId: foreign._id })).rejects.toThrow();
  });

  test("a reported comment that was deleted shows no excerpt", async () => {
    const w = await world();
    const mine = await w.make();
    await w.reporter.t.mutation(api.reports.create, { targetType: "comment", targetId: mine.commentId, reason: "r" });
    await w.t.run((ctx) => ctx.db.delete(mine.commentId));
    expect((await w.owner.t.query(api.reports.listForMyBooks, {})).map((r) => r.excerpt)).toEqual([null]);
  });

  test("only the writing's owner or an admin resolves; the reporter, co-author, others and signed-out visitors cannot", async () => {
    const w = await world();
    const mine = await w.make();
    const reportId = await w.reporter.t.mutation(api.reports.create, { targetType: "book", targetId: mine.bookId, reason: "r" });
    for (const who of [w.reporter, w.coauthor, w.second, { t: w.t }]) {
      await expect(who.t.mutation(api.reports.resolve, { reportId })).rejects.toThrow();
    }
    expect((await w.reports())[0].status).toBe("open");

    await w.owner.t.mutation(api.reports.resolve, { reportId });
    expect((await w.reports())[0].status).toBe("resolved");
    // Idempotent, and a vanished report is an error rather than a silent no-op.
    await w.owner.t.mutation(api.reports.resolve, { reportId });
    await w.t.run((ctx) => ctx.db.delete(reportId));
    await expect(w.owner.t.mutation(api.reports.resolve, { reportId })).rejects.toThrow();
  });

  test("an admin may resolve a report on anyone's writing", async () => {
    const w = await world();
    const others = await w.make("public", w.second.userId);
    const reportId = await w.reporter.t.mutation(api.reports.create, { targetType: "book", targetId: others.bookId, reason: "r" });
    await w.admin.t.mutation(api.reports.resolve, { reportId });
    expect((await w.reports())[0].status).toBe("resolved");
  });
});

describe("reports.listOpenForAdmin", () => {
  test("admins see every open report with who sent it; nobody else may ask", async () => {
    const w = await world();
    const mine = await w.make();
    const others = await w.make("public", w.second.userId);
    const a = await w.reporter.t.mutation(api.reports.create, { targetType: "book", targetId: mine.bookId, reason: "bir" });
    vi.setSystemTime(Date.now() + 10);
    await w.reporter.t.mutation(api.reports.create, { targetType: "book", targetId: others.bookId, reason: "iki" });
    await w.admin.t.mutation(api.reports.resolve, { reportId: a });

    const list = await w.admin.t.query(api.reports.listOpenForAdmin, {});
    expect(list.map((r) => [r.reason, r.reporterId])).toEqual([["iki", w.reporter.userId]]);
    for (const who of [w.owner, w.coauthor, w.reporter, w.second, { t: w.t }]) {
      await expect(who.t.query(api.reports.listOpenForAdmin, {})).rejects.toThrow();
    }
  });

  test("a deleted admin account is no admin", async () => {
    const w = await world();
    await w.t.run((ctx) => ctx.db.patch(w.admin.userId, { deletedAt: Date.now() }));
    await expect(w.admin.t.query(api.reports.listOpenForAdmin, {})).rejects.toThrow();
  });
});
