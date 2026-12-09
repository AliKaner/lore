/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

const doc = (...paragraphs: string[]) =>
  JSON.stringify({
    type: "doc",
    content: paragraphs.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
  });

const MINUTE = 60_000;
const DAY = 86_400_000;

// A frozen clock keeps the 30-day trash timer (out of Node's timer range) from firing at once.
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function world() {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const guest = await signInAsNewUser(t, authApi);
  const stranger = await signInAsNewUser(t, authApi);
  const bookId = await owner.t.mutation(api.books.create, { title: "Kuzey", visibility: "public", kind: "story" });
  await t.run((ctx) => ctx.db.insert("bookMembers", { bookId, userId: guest.userId, addedAt: Date.now() }));
  const make = (who: { t: typeof owner.t }, title: string, text: string, status: "draft" | "published", parentChapterId?: Id<"chapters">) =>
    who.t.mutation(api.chapters.create, { bookId, parentChapterId, title, content: doc(text), status });
  return { t, authApi, owner, guest, stranger, bookId, make };
}

describe("splitAt", () => {
  test("cuts a chapter in two; whatever continued from the old chapter now continues from the new one", async () => {
    const w = await world();
    const a = await w.make(w.owner, "A", "bir iki üç dört", "published");
    const b = await w.make(w.owner, "B", "sonraki", "published", a);

    const tailId = await w.owner.t.mutation(api.chapters.splitAt, {
      chapterId: a,
      head: doc("bir iki"),
      tail: doc("üç dört"),
      tailTitle: "A (devam)",
    });

    const rows = await w.t.run(async (ctx) => ({ a: await ctx.db.get(a), tail: await ctx.db.get(tailId), b: await ctx.db.get(b), book: await ctx.db.get(w.bookId) }));
    expect(rows.a?.words).toBe(2);
    expect(rows.tail?.words).toBe(2);
    expect(rows.tail?.parentChapterId).toBe(a);
    expect(rows.tail?.isCanonical).toBe(true);
    expect(rows.tail?.status).toBe("published");
    expect(rows.b?.parentChapterId).toBe(tailId);
    // Splitting moves words around, it creates none: the desk total is the same, one chapter more.
    expect(rows.book?.wordCount).toBe(4 + 1);
    expect(rows.book?.chapterCount).toBe(3);
  });

  test("a blank tail title falls back to the chapter's own title", async () => {
    const w = await world();
    const a = await w.make(w.owner, "Asıl", "bir iki üç dört", "published");
    const tailId = await w.owner.t.mutation(api.chapters.splitAt, { chapterId: a, head: doc("bir"), tail: doc("iki"), tailTitle: "   " });
    expect((await w.t.run((ctx) => ctx.db.get(tailId)))?.title).toBe("Asıl");
  });

  test.each([
    ["empty head", doc(), doc("var")],
    ["empty tail", doc("var"), doc()],
  ])("%s is refused and leaves the chapter alone", async (_name, head, tail) => {
    const w = await world();
    const a = await w.make(w.owner, "A", "bir iki", "published");
    await expect(w.owner.t.mutation(api.chapters.splitAt, { chapterId: a, head, tail, tailTitle: "x" })).rejects.toThrow();
    expect((await w.t.run((ctx) => ctx.db.get(a)))?.words).toBe(2);
    expect(await w.t.run((ctx) => ctx.db.query("chapters").collect())).toHaveLength(1);
  });

  test("only the chapter's own author may split it", async () => {
    const w = await world();
    const a = await w.make(w.owner, "A", "bir iki", "published");
    const args = { chapterId: a, head: doc("bir"), tail: doc("iki"), tailTitle: "x" };
    await expect(w.guest.t.mutation(api.chapters.splitAt, args)).rejects.toThrow();
    await expect(w.stranger.t.mutation(api.chapters.splitAt, args)).rejects.toThrow();
    await expect(w.t.mutation(api.chapters.splitAt, args)).rejects.toThrow();
    expect(await w.t.run((ctx) => ctx.db.query("chapters").collect())).toHaveLength(1);
  });

  test("the pieces obey the same size limits as any chapter", async () => {
    const w = await world();
    const a = await w.make(w.owner, "A", "bir iki", "published");
    // Just over MAX_CONTENT, still under the database's own document limit.
    const huge = doc("x".repeat(901_000));
    await expect(
      w.owner.t.mutation(api.chapters.splitAt, { chapterId: a, head: doc("bir"), tail: huge, tailTitle: "x" }),
    ).rejects.toThrow();
    await expect(
      w.owner.t.mutation(api.chapters.splitAt, { chapterId: a, head: doc("bir"), tail: doc("iki"), tailTitle: "t".repeat(201) }),
    ).rejects.toThrow();
  });
});

describe("deleting a chapter", () => {
  test("the author, and the owner, may delete a leaf; a co-author or stranger may not delete someone else's", async () => {
    const w = await world();
    const root = await w.make(w.owner, "Kök", "kök", "published");
    const byStranger = await w.make(w.stranger, "Dal", "dal", "published", root);
    const byOwner = await w.make(w.owner, "Benim", "benim", "published", root);

    await expect(w.guest.t.mutation(api.chapters.remove, { chapterId: byStranger })).rejects.toThrow();
    await expect(w.guest.t.mutation(api.chapters.remove, { chapterId: byOwner })).rejects.toThrow();
    await expect(w.stranger.t.mutation(api.chapters.remove, { chapterId: byOwner })).rejects.toThrow();
    await expect(w.t.mutation(api.chapters.remove, { chapterId: byOwner })).rejects.toThrow();

    await expect(w.stranger.t.mutation(api.chapters.remove, { chapterId: byStranger })).resolves.toEqual({ parentChapterId: root });
    await expect(w.owner.t.mutation(api.chapters.remove, { chapterId: byOwner })).resolves.toEqual({ parentChapterId: root });
  });

  test("the owner may take down a stranger's branch without touching their own desk numbers", async () => {
    const w = await world();
    const root = await w.make(w.owner, "Kök", "bir iki üç", "published");
    const branch = await w.make(w.stranger, "Dal", "dört beş altı yedi", "published", root);
    const before = await w.t.run((ctx) => ctx.db.get(w.bookId));
    expect(before?.wordCount).toBe(3);
    expect(before?.chapterCount).toBe(1);
    await w.owner.t.mutation(api.chapters.remove, { chapterId: branch });
    const after = await w.t.run((ctx) => ctx.db.get(w.bookId));
    expect(after?.wordCount).toBe(3);
    expect(after?.chapterCount).toBe(1);
  });

  test("removing the root clears the book's pointer and its desk numbers", async () => {
    const w = await world();
    const root = await w.make(w.owner, "Kök", "bir iki üç", "published");
    expect((await w.t.run((ctx) => ctx.db.get(w.bookId)))?.rootChapterId).toBe(root);
    await w.owner.t.mutation(api.chapters.remove, { chapterId: root });
    const book = await w.t.run((ctx) => ctx.db.get(w.bookId));
    expect(book?.rootChapterId).toBeUndefined();
    expect(book?.wordCount).toBe(0);
    expect(book?.chapterCount).toBe(0);
    expect(book?.lastEditedChapterId).toBeUndefined();
  });

  test("a chapter with a continuation cannot be deleted by either; the owner can take the whole branch, counted first", async () => {
    const w = await world();
    const a = await w.make(w.owner, "A", "bir", "published");
    const b = await w.make(w.owner, "B", "iki", "published", a);
    const c = await w.make(w.stranger, "C", "üç", "published", b);
    const d = await w.make(w.owner, "D", "dört", "published", b);
    await expect(w.owner.t.mutation(api.chapters.remove, { chapterId: a })).rejects.toThrow();

    expect(await w.owner.t.query(api.chapters.continuationCount, { chapterId: a })).toBe(3);
    expect(await w.owner.t.query(api.chapters.continuationCount, { chapterId: c })).toBe(0);
    // Only the owner learns it — not co-authors, branch authors, strangers or visitors.
    expect(await w.guest.t.query(api.chapters.continuationCount, { chapterId: a })).toBeNull();
    expect(await w.stranger.t.query(api.chapters.continuationCount, { chapterId: a })).toBeNull();
    expect(await w.t.query(api.chapters.continuationCount, { chapterId: a })).toBeNull();

    for (const who of [w.guest, w.stranger]) {
      await expect(who.t.mutation(api.chapters.removeWithContinuations, { chapterId: b })).rejects.toThrow();
    }
    await expect(w.t.mutation(api.chapters.removeWithContinuations, { chapterId: b })).rejects.toThrow();

    const result = await w.owner.t.mutation(api.chapters.removeWithContinuations, { chapterId: b });
    expect(result).toEqual({ parentChapterId: a, deleted: 3 });
    const left = await w.t.run(async (ctx) => (await ctx.db.query("chapters").collect()).map((r) => r._id));
    expect(left).toEqual([a]);
    expect(left).not.toContain(c);
    expect(left).not.toContain(d);
    // The only remaining chapter belongs to the owner: 1 word, 1 chapter.
    const book = await w.t.run((ctx) => ctx.db.get(w.bookId));
    expect(book?.wordCount).toBe(1);
    expect(book?.chapterCount).toBe(1);
  });

  test("deleting the canonical line hands the main line to a sibling, also with continuations", async () => {
    const w = await world();
    const root = await w.make(w.owner, "Kök", "kök", "published");
    const first = await w.make(w.owner, "Bir", "bir", "published", root);
    const second = await w.make(w.stranger, "İki", "iki", "published", root);
    expect((await w.t.run((ctx) => ctx.db.get(first)))?.isCanonical).toBe(true);
    await w.owner.t.mutation(api.chapters.removeWithContinuations, { chapterId: first });
    expect((await w.t.run((ctx) => ctx.db.get(second)))?.isCanonical).toBe(true);
  });

  test("a branch too large to delete at once is refused and nothing is removed", async () => {
    const w = await world();
    const root = await w.make(w.owner, "Kök", "kök", "published");
    // A chain of 201 chapters straight under the root.
    await w.t.run(async (ctx) => {
      let parent = root;
      for (let i = 0; i < 201; i++) {
        parent = await ctx.db.insert("chapters", {
          bookId: w.bookId,
          parentChapterId: parent,
          authorId: (await ctx.db.get(root))!.authorId,
          title: `z${i}`,
          content: "{}",
          order: 0,
          isCanonical: true,
          status: "published",
          words: 1,
          likeCount: 0,
          shareCount: 0,
          createdAt: Date.now(),
        });
      }
    });
    await expect(w.owner.t.mutation(api.chapters.removeWithContinuations, { chapterId: root })).rejects.toThrow();
    expect(await w.t.run((ctx) => ctx.db.query("chapters").collect())).toHaveLength(202);
  });
});

describe("publishing a draft", () => {
  test("only the author publishes, and opening the writing is the owner's call alone", async () => {
    const w = await world();
    await w.owner.t.mutation(api.books.update, { bookId: w.bookId, visibility: "private" });
    const root = await w.make(w.owner, "Kök", "kök", "published");
    const mine = await w.make(w.owner, "Taslak", "taslak", "draft", root);
    await expect(w.stranger.t.mutation(api.chapters.publishDraft, { chapterId: mine, openBook: false })).rejects.toThrow();
    await expect(w.guest.t.mutation(api.chapters.publishDraft, { chapterId: mine, openBook: false })).rejects.toThrow();
    await expect(w.t.mutation(api.chapters.publishDraft, { chapterId: mine, openBook: false })).rejects.toThrow();

    await w.owner.t.mutation(api.chapters.publishDraft, { chapterId: mine, openBook: false });
    const state = await w.t.run(async (ctx) => ({ c: await ctx.db.get(mine), b: await ctx.db.get(w.bookId) }));
    expect(state.c?.status).toBe("published");
    expect(state.b?.visibility).toBe("private");
  });

  test("a co-author cannot flip the writing public by publishing their own draft", async () => {
    const w = await world();
    await w.owner.t.mutation(api.books.update, { bookId: w.bookId, visibility: "private" });
    const root = await w.make(w.owner, "Kök", "kök", "published");
    const guestDraft = await w.make(w.guest, "Taslak", "taslak", "draft", root);
    await expect(w.guest.t.mutation(api.chapters.publishDraft, { chapterId: guestDraft, openBook: true })).rejects.toThrow();
    const state = await w.t.run(async (ctx) => ({ c: await ctx.db.get(guestDraft), b: await ctx.db.get(w.bookId) }));
    expect(state.c?.status).toBe("draft");
    expect(state.b?.visibility).toBe("private");
  });

  test("publishing again does nothing more: no second announcement", async () => {
    const w = await world();
    const follower = await signInAsNewUser(w.t, w.authApi);
    await follower.t.mutation(api.follows.toggle, { userId: w.owner.userId });
    const root = await w.make(w.owner, "Kök", "kök", "draft");
    await w.owner.t.mutation(api.chapters.publishDraft, { chapterId: root, openBook: false });
    const rings = async () => {
      await w.t.finishAllScheduledFunctions(vi.runAllTimers);
      return (await w.t.run((ctx) => ctx.db.query("notifications").collect())).filter((n) => n.userId === follower.userId).length;
    };
    expect(await rings()).toBe(1);
    await w.owner.t.mutation(api.chapters.publishDraft, { chapterId: root, openBook: false });
    expect(await rings()).toBe(1);
  });

  test("a branch the owner hid cannot be published, scheduled or updated to published by its author", async () => {
    const w = await world();
    const root = await w.make(w.owner, "Kök", "kök", "published");
    const branch = await w.make(w.stranger, "Dal", "dal", "published", root);
    await w.owner.t.mutation(api.chapters.hideBranch, { chapterId: branch });
    await expect(w.stranger.t.mutation(api.chapters.publishDraft, { chapterId: branch, openBook: false })).rejects.toThrow();
    await expect(
      w.stranger.t.mutation(api.chapters.schedulePublish, { chapterId: branch, at: Date.now() + DAY, openBook: false }),
    ).rejects.toThrow();
    await expect(w.stranger.t.mutation(api.chapters.update, { chapterId: branch, status: "published" })).rejects.toThrow();
    // Saving the text of the hidden draft is still fine.
    await w.stranger.t.mutation(api.chapters.update, { chapterId: branch, content: doc("yeni") });
    expect((await w.t.run((ctx) => ctx.db.get(branch)))?.status).toBe("draft");
  });
});

describe("scheduling", () => {
  test("the time must be between one minute and one year ahead, to the edge", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2031-03-01T10:00:00Z"));
    const w = await world();
    const root = await w.make(w.owner, "Kök", "kök", "draft");
    const now = Date.now();
    const schedule = (at: number) => w.owner.t.mutation(api.chapters.schedulePublish, { chapterId: root, at, openBook: false });

    // The mutation reads its own clock, a few milliseconds after ours: keep a margin around each edge.
    await expect(schedule(now + MINUTE - 5_000)).rejects.toThrow();
    await expect(schedule(now + 366 * DAY + 5_000)).rejects.toThrow();
    await schedule(now + MINUTE + 5_000);
    expect((await w.t.run((ctx) => ctx.db.get(root)))?.publishAt).toBe(now + MINUTE + 5_000);
    await schedule(now + 366 * DAY - 5_000);
    expect((await w.t.run((ctx) => ctx.db.get(root)))?.publishAt).toBe(now + 366 * DAY - 5_000);
  });

  test("only the author schedules; a published chapter cannot be scheduled; a co-author cannot open the writing by schedule", async () => {
    vi.useFakeTimers();
    const w = await world();
    const root = await w.make(w.owner, "Kök", "kök", "published");
    const draft = await w.make(w.guest, "Taslak", "taslak", "draft", root);
    const at = Date.now() + DAY;
    await expect(w.stranger.t.mutation(api.chapters.schedulePublish, { chapterId: draft, at, openBook: false })).rejects.toThrow();
    await expect(w.owner.t.mutation(api.chapters.schedulePublish, { chapterId: draft, at, openBook: false })).rejects.toThrow();
    await expect(w.t.mutation(api.chapters.schedulePublish, { chapterId: draft, at, openBook: false })).rejects.toThrow();
    await expect(w.guest.t.mutation(api.chapters.schedulePublish, { chapterId: draft, at, openBook: true })).rejects.toThrow();
    await expect(w.owner.t.mutation(api.chapters.schedulePublish, { chapterId: root, at, openBook: false })).rejects.toThrow();
    expect((await w.t.run((ctx) => ctx.db.get(draft)))?.publishAt).toBeUndefined();
  });

  test("rescheduling: only the latest time publishes; the old timer is a no-op", async () => {
    vi.useFakeTimers();
    const w = await world();
    const root = await w.make(w.owner, "Kök", "kök", "draft");
    const first = Date.now() + 10 * MINUTE;
    const second = Date.now() + 60 * MINUTE;
    await w.owner.t.mutation(api.chapters.schedulePublish, { chapterId: root, at: first, openBook: false });
    await w.owner.t.mutation(api.chapters.schedulePublish, { chapterId: root, at: second, openBook: false });

    vi.advanceTimersByTime(11 * MINUTE);
    await w.t.finishInProgressScheduledFunctions();
    expect((await w.t.run((ctx) => ctx.db.get(root)))?.status).toBe("draft");

    vi.advanceTimersByTime(50 * MINUTE);
    await w.t.finishInProgressScheduledFunctions();
    expect((await w.t.run((ctx) => ctx.db.get(root)))?.status).toBe("published");
  });

  test("a draft scheduled in a writing that went to the trash does not go out", async () => {
    vi.useFakeTimers();
    const w = await world();
    const root = await w.make(w.owner, "Kök", "kök", "draft");
    const at = Date.now() + 10 * MINUTE;
    await w.owner.t.mutation(api.chapters.schedulePublish, { chapterId: root, at, openBook: false });
    await w.owner.t.mutation(api.books.remove, { bookId: w.bookId });
    await w.t.mutation(internal.chapters.publishOnTime, { chapterId: root, at });
    expect((await w.t.run((ctx) => ctx.db.get(root)))?.status).toBe("draft");
  });

  test("a branch the owner hides after scheduling does not go out at its time", async () => {
    vi.useFakeTimers();
    const w = await world();
    const root = await w.make(w.owner, "Kök", "kök", "published");
    const branch = await w.make(w.stranger, "Dal", "dal", "draft", root);
    await w.stranger.t.mutation(api.chapters.schedulePublish, { chapterId: branch, at: Date.now() + 10 * MINUTE, openBook: false });
    await w.owner.t.mutation(api.chapters.hideBranch, { chapterId: branch });
    // Hiding takes the schedule off too.
    expect((await w.t.run((ctx) => ctx.db.get(branch)))?.publishAt).toBeUndefined();
    vi.advanceTimersByTime(11 * MINUTE);
    await w.t.finishInProgressScheduledFunctions();
    expect((await w.t.run((ctx) => ctx.db.get(branch)))?.status).toBe("draft");
  });

  test("a stranger's scheduled chapter never opens the owner's private writing", async () => {
    vi.useFakeTimers();
    const w = await world();
    const root = await w.make(w.owner, "Kök", "kök", "published");
    const branch = await w.make(w.stranger, "Dal", "dal", "draft", root);
    // A tampered schedule row claims it opens the book; the owner isn't the author, so it must not.
    await w.owner.t.mutation(api.books.update, { bookId: w.bookId, visibility: "private" });
    const at = Date.now() + 10 * MINUTE;
    await w.t.run((ctx) => ctx.db.patch(branch, { publishAt: at, publishOpensBook: true }));
    await w.t.mutation(internal.chapters.publishOnTime, { chapterId: branch, at });
    const state = await w.t.run(async (ctx) => ({ c: await ctx.db.get(branch), b: await ctx.db.get(w.bookId) }));
    expect(state.c?.status).toBe("published");
    expect(state.b?.visibility).toBe("private");
  });

  test("cancelling is the author's alone", async () => {
    vi.useFakeTimers();
    const w = await world();
    const root = await w.make(w.owner, "Kök", "kök", "draft");
    await w.owner.t.mutation(api.chapters.schedulePublish, { chapterId: root, at: Date.now() + DAY, openBook: true });
    await expect(w.stranger.t.mutation(api.chapters.cancelSchedule, { chapterId: root })).rejects.toThrow();
    await expect(w.t.mutation(api.chapters.cancelSchedule, { chapterId: root })).rejects.toThrow();
    expect((await w.t.run((ctx) => ctx.db.get(root)))?.publishOpensBook).toBe(true);
    await w.owner.t.mutation(api.chapters.cancelSchedule, { chapterId: root });
    const row = await w.t.run((ctx) => ctx.db.get(root));
    expect(row?.publishAt).toBeUndefined();
    expect(row?.publishOpensBook).toBeUndefined();
  });
});

describe("drafts and lists", () => {
  test("myDrafts: own drafts only, newest edit first, at most 12, none from trashed writings, signed-out is empty", async () => {
    vi.useFakeTimers();
    const w = await world();
    const other = await w.owner.t.mutation(api.books.create, { title: "Öteki", visibility: "private" });
    const root = await w.make(w.owner, "Kök", "kök", "published");
    const ids: Id<"chapters">[] = [];
    for (let i = 0; i < 13; i++) {
      vi.advanceTimersByTime(1000);
      ids.push(await w.make(w.owner, `T${i}`, `taslak ${i}`, "draft", root));
    }
    const strangerDraft = await w.make(w.stranger, "Onun", "onun", "draft", root);
    const drafts = await w.owner.t.query(api.chapters.myDrafts, {});
    expect(drafts).toHaveLength(12);
    expect(drafts[0]._id).toBe(ids[12]);
    expect(drafts.map((d) => d._id)).not.toContain(strangerDraft);
    expect(drafts.every((d) => d.ownsBook)).toBe(true);
    expect(await w.t.query(api.chapters.myDrafts, {})).toEqual([]);

    const trashedDraft = await w.owner.t.mutation(api.chapters.create, { bookId: other, title: "Çöp", content: doc("çöp"), status: "draft" });
    await w.owner.t.mutation(api.books.remove, { bookId: other });
    expect((await w.owner.t.query(api.chapters.myDrafts, {})).map((d) => d._id)).not.toContain(trashedDraft);
  });

  test("myDrafts tells whether a draft already has a continuation and the first words of it", async () => {
    const w = await world();
    const root = await w.make(w.owner, "Kök", "kök", "draft");
    const [before] = await w.owner.t.query(api.chapters.myDrafts, {});
    expect(before.hasContinuations).toBe(false);
    expect(before.excerpt).toBe("kök");
    await w.make(w.owner, "Devam", "devam", "draft", root);
    const rows = await w.owner.t.query(api.chapters.myDrafts, {});
    expect(rows.find((r) => r._id === root)?.hasContinuations).toBe(true);
  });

  test("the excerpt is cut at 140 characters with an ellipsis", async () => {
    const w = await world();
    await w.make(w.owner, "Uzun", "a".repeat(300), "draft");
    const [row] = await w.owner.t.query(api.chapters.myDrafts, {});
    expect(row.excerpt).toHaveLength(140);
    expect(row.excerpt.endsWith("…")).toBe(true);
  });

  test("listMine requires sign-in and carries only the caller's chapters, without text", async () => {
    const w = await world();
    const root = await w.make(w.owner, "Kök", "kök", "published");
    await w.make(w.stranger, "Dal", "dal", "published", root);
    await expect(w.t.query(api.chapters.listMine, {})).rejects.toThrow();
    const mine = await w.owner.t.query(api.chapters.listMine, {});
    expect(mine.map((c) => c._id)).toEqual([root]);
    expect(mine[0]).not.toHaveProperty("content");
    expect(mine[0]).not.toHaveProperty("searchText");
  });

  test("hiddenBranches is the owner's moderation list: other writers' hidden branches, not from trashed writings, not for others", async () => {
    const w = await world();
    const root = await w.make(w.owner, "Kök", "kök", "published");
    const branch = await w.make(w.stranger, "Dal", "dal", "published", root);
    await w.owner.t.mutation(api.chapters.hideBranch, { chapterId: branch });
    // Hiding one's own chapter only drafts it; it is not a moderation case.
    await w.owner.t.mutation(api.chapters.hideBranch, { chapterId: root });

    const rows = await w.owner.t.query(api.chapters.hiddenBranches, {});
    expect(rows.map((r) => r._id)).toEqual([branch]);
    expect(rows[0].bookTitle).toBe("Kuzey");
    expect(await w.stranger.t.query(api.chapters.hiddenBranches, {})).toEqual([]);
    expect(await w.guest.t.query(api.chapters.hiddenBranches, {})).toEqual([]);
    expect(await w.t.query(api.chapters.hiddenBranches, {})).toEqual([]);

    await w.owner.t.mutation(api.books.remove, { bookId: w.bookId });
    expect(await w.owner.t.query(api.chapters.hiddenBranches, {})).toEqual([]);
  });

  test("unhiding lets the author publish again; a non-owner cannot unhide", async () => {
    const w = await world();
    const root = await w.make(w.owner, "Kök", "kök", "published");
    const branch = await w.make(w.stranger, "Dal", "dal", "published", root);
    await w.owner.t.mutation(api.chapters.hideBranch, { chapterId: branch });
    await expect(w.stranger.t.mutation(api.chapters.unhideBranch, { chapterId: branch })).rejects.toThrow();
    await expect(w.guest.t.mutation(api.chapters.unhideBranch, { chapterId: branch })).rejects.toThrow();
    await w.owner.t.mutation(api.chapters.unhideBranch, { chapterId: branch });
    await w.stranger.t.mutation(api.chapters.publishDraft, { chapterId: branch, openBook: false });
    expect((await w.t.run((ctx) => ctx.db.get(branch)))?.status).toBe("published");
  });
});

describe("write limits", () => {
  test("opening chapters is rate-limited per writer without blocking others", async () => {
    const w = await world();
    const root = await w.make(w.owner, "Kök", "kök", "published");
    let accepted = 1;
    for (let i = 0; i < 12; i++) {
      try {
        await w.owner.t.mutation(api.chapters.create, { bookId: w.bookId, parentChapterId: root, title: `D${i}`, content: doc("x"), status: "draft" });
        accepted++;
      } catch {
        break;
      }
    }
    // Capacity is 10; the root consumed one token.
    expect(accepted).toBeLessThanOrEqual(10);
    expect(accepted).toBeGreaterThanOrEqual(9);
    await expect(
      w.owner.t.mutation(api.chapters.create, { bookId: w.bookId, parentChapterId: root, title: "Fazla", content: doc("x"), status: "draft" }),
    ).rejects.toThrow();
    // Another writer has a bucket of their own.
    await expect(w.make(w.stranger, "Dal", "dal", "published", root)).resolves.toBeTruthy();
  });

  test("autosave tolerates a long writing session but a runaway client is stopped", async () => {
    const w = await world();
    const root = await w.make(w.owner, "Kök", "kök", "draft");
    let saves = 0;
    for (let i = 0; i < 40; i++) {
      try {
        await w.owner.t.mutation(api.chapters.update, { chapterId: root, content: doc(`sürüm ${i}`) });
        saves++;
      } catch {
        break;
      }
    }
    expect(saves).toBeGreaterThanOrEqual(25);
    expect(saves).toBeLessThan(40);
  });

  test("creating the first chapter of a missing book or under a missing parent fails cleanly", async () => {
    const w = await world();
    const gone = await w.owner.t.mutation(api.books.create, { title: "Silinecek", visibility: "private" });
    await w.owner.t.mutation(api.books.remove, { bookId: gone });
    await w.owner.t.mutation(api.books.deleteForever, { bookId: gone });
    await expect(w.owner.t.mutation(api.chapters.create, { bookId: gone, title: "x", content: doc("x"), status: "draft" })).rejects.toThrow();
  });
});
