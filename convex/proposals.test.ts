/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { MAX_CONTENT } from "./chapters";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

// books.remove schedules a 30-day purge that convex-test would fire at once.
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const doc = (text: string) =>
  JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

async function setup(visibility: "public" | "private" = "private") {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const ada = await signInAsNewUser(t, authApi);
  const cem = await signInAsNewUser(t, authApi);
  const beta = await signInAsNewUser(t, authApi);
  const stranger = await signInAsNewUser(t, authApi);
  await t.run(async (ctx) => {
    await ctx.runMutation(components.authUsername.public.setUsername, { userId: ada.userId, username: "ada" });
    await ctx.runMutation(components.authUsername.public.setUsername, { userId: cem.userId, username: "cem" });
  });
  const bookId = await owner.t.mutation(api.books.create, { title: "Kuzey", visibility });
  await owner.t.mutation(api.members.add, { bookId, username: "ada" });
  await owner.t.mutation(api.members.add, { bookId, username: "cem" });
  await ada.t.mutation(api.members.accept, { bookId });
  await cem.t.mutation(api.members.accept, { bookId });
  await t.run((ctx) => ctx.db.insert("betaReaders", { bookId, userId: beta.userId, addedAt: Date.now() }));
  const chapter = (authorId: Id<"users">, title: string, content = doc("eski metin"), status: "draft" | "published" = "published") =>
    t.run((ctx) =>
      ctx.db.insert("chapters", {
        bookId, authorId, title, content, order: 0, isCanonical: true, status,
        words: 2, likeCount: 0, shareCount: 0, createdAt: 1,
      }),
    );
  const rootId = await chapter(owner.userId, "Sis");
  const all = () => t.run((ctx) => ctx.db.query("proposals").collect());
  const notes = (userId: Id<"users">) =>
    t.run(async (ctx) => (await ctx.db.query("notifications").collect()).filter((n) => n.userId === userId && n.kind !== "member"));
  return { t, owner, ada, cem, beta, stranger, bookId, rootId, chapter, all, notes };
}
type World = Awaited<ReturnType<typeof setup>>;

const propose = (w: World, who: { t: World["owner"]["t"] }, extra: { title?: string; content?: string; note?: string; chapterId?: Id<"chapters"> } = {}) =>
  who.t.mutation(api.proposals.create, {
    chapterId: extra.chapterId ?? w.rootId,
    title: extra.title ?? "Sis",
    content: extra.content ?? doc("yeni metin"),
    note: extra.note,
  });

describe("proposals.create", () => {
  test("stores the suggestion against the chapter's current text and tells the chapter's author", async () => {
    const w = await setup();
    const id = await propose(w, w.ada, { title: "  Yeni Sis  ", note: "  daha iyi  " });
    const [row] = await w.all();
    expect(row).toMatchObject({
      _id: id, bookId: w.bookId, chapterId: w.rootId, proposerId: w.ada.userId,
      title: "Yeni Sis", note: "daha iyi", content: doc("yeni metin"), baseContent: doc("eski metin"), status: "open",
    });
    expect(row.decidedAt).toBeUndefined();
    const told = await w.notes(w.owner.userId);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ kind: "proposal", actorId: w.ada.userId, bookId: w.bookId, chapterId: w.rootId, read: false });
  });

  test("a blank title falls back to the chapter's title; a blank note is dropped; a long note is capped", async () => {
    const w = await setup();
    await propose(w, w.ada, { title: "   ", note: "   " });
    await propose(w, w.cem, { note: "n".repeat(1500) });
    const [a, c] = await w.all();
    expect(a.title).toBe("Sis");
    expect(a.note).toBeUndefined();
    expect(c.note).toHaveLength(1000);
  });

  test("the author's private notes never end up in the stored base text", async () => {
    const w = await setup();
    const noted = JSON.stringify({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "açık", marks: [{ type: "authorNote", attrs: { note: "gizli" } }] }] }],
    });
    const ch = await w.chapter(w.owner.userId, "Notlu", noted);
    await propose(w, w.ada, { chapterId: ch });
    const [row] = await w.all();
    expect(row.baseContent).not.toContain("authorNote");
    expect(row.baseContent).not.toContain("gizli");
  });

  test("owner may suggest on a co-author's published chapter, and that co-author hears of it", async () => {
    const w = await setup();
    const hers = await w.chapter(w.ada.userId, "Adanın");
    await propose(w, w.owner, { chapterId: hers });
    expect((await w.all())[0].proposerId).toBe(w.owner.userId);
    expect((await w.notes(w.ada.userId)).map((n) => n.kind)).toEqual(["proposal"]);
  });

  test("co-authors may also suggest on each other's chapters", async () => {
    const w = await setup();
    const hers = await w.chapter(w.ada.userId, "Adanın");
    await propose(w, w.cem, { chapterId: hers });
    expect(await w.all()).toHaveLength(1);
  });

  test("two unread suggestions on one chapter by one person ring once", async () => {
    const w = await setup();
    await propose(w, w.ada);
    await propose(w, w.ada, { content: doc("ikinci") });
    expect(await w.all()).toHaveLength(2);
    expect(await w.notes(w.owner.userId)).toHaveLength(1);
  });

  test("not allowed: own chapter, beta readers, strangers (public or private), signed-out", async () => {
    for (const visibility of ["private", "public"] as const) {
      const w = await setup(visibility);
      await expect(propose(w, w.owner)).rejects.toThrow();
      for (const who of [w.beta, w.stranger, { t: w.t }]) await expect(propose(w, who)).rejects.toThrow();
      expect(await w.all()).toHaveLength(0);
      expect(await w.notes(w.owner.userId)).toHaveLength(0);
    }
  });

  test("not allowed on a draft or a missing chapter", async () => {
    const w = await setup();
    const draft = await w.chapter(w.owner.userId, "Taslak", doc("x"), "draft");
    await expect(propose(w, w.ada, { chapterId: draft })).rejects.toThrow();
    // A co-author can see a draft only if it is theirs; a draft of their own can't take suggestions either.
    const mine = await w.chapter(w.ada.userId, "Benim taslak", doc("x"), "draft");
    await expect(propose(w, w.ada, { chapterId: mine })).rejects.toThrow();
    await w.t.run((ctx) => ctx.db.delete(w.rootId));
    await expect(propose(w, w.ada)).rejects.toThrow();
    expect(await w.all()).toHaveLength(0);
  });

  test("a removed co-author or a trashed writing can no longer receive suggestions", async () => {
    const w = await setup();
    await w.owner.t.mutation(api.members.remove, { bookId: w.bookId, userId: w.cem.userId });
    await expect(propose(w, w.cem)).rejects.toThrow();
    await w.owner.t.mutation(api.books.remove, { bookId: w.bookId });
    await expect(propose(w, w.ada)).rejects.toThrow();
    expect(await w.all()).toHaveLength(0);
  });

  test("content may be exactly MAX_CONTENT long, one more is refused", async () => {
    const w = await setup();
    await expect(propose(w, w.ada, { content: "x".repeat(MAX_CONTENT + 1) })).rejects.toThrow();
    expect(await w.all()).toHaveLength(0);
    await propose(w, w.ada, { content: "x".repeat(MAX_CONTENT) });
    expect(await w.all()).toHaveLength(1);
  });

  test("a title over 200 characters is refused; 200 is fine", async () => {
    const w = await setup();
    await expect(propose(w, w.ada, { title: "t".repeat(201) })).rejects.toThrow();
    await propose(w, w.ada, { title: "t".repeat(200) });
    expect((await w.all())[0].title).toHaveLength(200);
  });

  test("a chapter holds at most 50 open suggestions; closed ones free a place", async () => {
    const w = await setup();
    await w.t.run(async (ctx) => {
      for (let i = 0; i < 50; i++) {
        await ctx.db.insert("proposals", {
          bookId: w.bookId, chapterId: w.rootId, proposerId: w.cem.userId, title: "Sis",
          content: doc(`${i}`), baseContent: doc("eski metin"), status: "open", createdAt: i,
        });
      }
    });
    await expect(propose(w, w.ada)).rejects.toThrow();
    expect(await w.all()).toHaveLength(50);
    const [first] = await w.all();
    await w.owner.t.mutation(api.proposals.close, { proposalId: first._id });
    await propose(w, w.ada);
    expect(await w.all()).toHaveLength(51);
  });
});

describe("proposals.listForChapter", () => {
  test("signed-out callers, strangers on private writings and missing chapters get null", async () => {
    const w = await setup("private");
    await propose(w, w.ada);
    expect(await w.t.query(api.proposals.listForChapter, { chapterId: w.rootId })).toBeNull();
    expect(await w.stranger.t.query(api.proposals.listForChapter, { chapterId: w.rootId })).toBeNull();
    await w.t.run((ctx) => ctx.db.delete(w.rootId));
    expect(await w.owner.t.query(api.proposals.listForChapter, { chapterId: w.rootId })).toBeNull();
  });

  test("on a public writing a stranger or beta reader sees the chapter's panel but no suggestions and no rights", async () => {
    const w = await setup("public");
    await propose(w, w.ada);
    for (const who of [w.stranger, w.beta]) {
      expect(await who.t.query(api.proposals.listForChapter, { chapterId: w.rootId })).toEqual({
        canDecide: false, canPropose: false, proposals: [],
      });
    }
  });

  test("beta readers of a private writing see no suggestions either", async () => {
    const w = await setup("private");
    await propose(w, w.ada);
    const seen = await w.beta.t.query(api.proposals.listForChapter, { chapterId: w.rootId });
    expect(seen).toEqual({ canDecide: false, canPropose: false, proposals: [] });
  });

  test("the owner decides on the owner's chapter and sees every open suggestion with proposer names", async () => {
    const w = await setup();
    await propose(w, w.ada, { note: "bir" });
    await propose(w, w.cem, { note: "iki" });
    const seen = await w.owner.t.query(api.proposals.listForChapter, { chapterId: w.rootId });
    expect(seen).toMatchObject({ canDecide: true, canPropose: false });
    expect(seen?.proposals.map((p) => [p.proposerName, p.note, p.mine]).sort()).toEqual([["ada", "bir", false], ["cem", "iki", false]]);
    expect(seen?.proposals[0]).toMatchObject({ content: doc("yeni metin"), baseContent: doc("eski metin"), stale: false });
  });

  test("a co-author may propose but sees only their own suggestions", async () => {
    const w = await setup();
    const mine = await propose(w, w.ada);
    await propose(w, w.cem);
    const seen = await w.ada.t.query(api.proposals.listForChapter, { chapterId: w.rootId });
    expect(seen).toMatchObject({ canDecide: false, canPropose: true });
    expect(seen?.proposals.map((p) => [p._id, p.mine])).toEqual([[mine, true]]);
  });

  test("on a co-author's chapter both she and the owner decide; the owner can also propose, she cannot", async () => {
    const w = await setup();
    const hers = await w.chapter(w.ada.userId, "Adanın");
    await propose(w, w.cem, { chapterId: hers });
    expect(await w.ada.t.query(api.proposals.listForChapter, { chapterId: hers })).toMatchObject({ canDecide: true, canPropose: false });
    const forOwner = await w.owner.t.query(api.proposals.listForChapter, { chapterId: hers });
    expect(forOwner).toMatchObject({ canDecide: true, canPropose: true });
    expect(forOwner?.proposals).toHaveLength(1);
    expect(await w.cem.t.query(api.proposals.listForChapter, { chapterId: hers })).toMatchObject({ canDecide: false, canPropose: true });
  });

  test("drafts: only their author gets a panel, and cannot propose", async () => {
    const w = await setup();
    const draft = await w.chapter(w.ada.userId, "Taslak", doc("x"), "draft");
    expect(await w.ada.t.query(api.proposals.listForChapter, { chapterId: draft })).toMatchObject({ canDecide: true, canPropose: false });
    expect(await w.cem.t.query(api.proposals.listForChapter, { chapterId: draft })).toBeNull();
    expect(await w.owner.t.query(api.proposals.listForChapter, { chapterId: draft })).toBeNull();
  });

  test("a suggestion goes stale once the chapter text changes, and notes in the chapter do not count as changes", async () => {
    const w = await setup();
    await propose(w, w.ada);
    const staleOf = async () => (await w.owner.t.query(api.proposals.listForChapter, { chapterId: w.rootId }))?.proposals[0].stale;
    expect(await staleOf()).toBe(false);
    await w.t.run((ctx) => ctx.db.patch(w.rootId, { content: doc("başka bir metin") }));
    expect(await staleOf()).toBe(true);
  });

  test("a chapter with author notes is not stale against its own stripped base text", async () => {
    const w = await setup();
    const noted = JSON.stringify({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "açık", marks: [{ type: "authorNote", attrs: { note: "gizli" } }] }] }],
    });
    const ch = await w.chapter(w.owner.userId, "Notlu", noted);
    await propose(w, w.ada, { chapterId: ch });
    const seen = await w.owner.t.query(api.proposals.listForChapter, { chapterId: ch });
    expect(seen?.proposals[0].stale).toBe(false);
    expect(seen?.proposals[0].baseContent).not.toContain("gizli");
  });

  test("merged and closed suggestions are no longer listed", async () => {
    const w = await setup();
    const a = await propose(w, w.ada);
    const b = await propose(w, w.cem);
    await w.owner.t.mutation(api.proposals.close, { proposalId: a });
    await w.owner.t.mutation(api.proposals.merge, { proposalId: b });
    expect((await w.owner.t.query(api.proposals.listForChapter, { chapterId: w.rootId }))?.proposals).toEqual([]);
  });

  test("a trashed writing's panel is gone for co-authors", async () => {
    const w = await setup();
    await propose(w, w.ada);
    await w.owner.t.mutation(api.books.remove, { bookId: w.bookId });
    expect(await w.ada.t.query(api.proposals.listForChapter, { chapterId: w.rootId })).toBeNull();
  });
});

describe("proposals.openCount", () => {
  test("counts open suggestions across the writing's chapters, for its owner only", async () => {
    const w = await setup();
    const second = await w.chapter(w.owner.userId, "İki");
    const a = await propose(w, w.ada);
    await propose(w, w.cem);
    await propose(w, w.ada, { chapterId: second });
    expect(await w.owner.t.query(api.proposals.openCount, { bookId: w.bookId })).toBe(3);
    await w.owner.t.mutation(api.proposals.close, { proposalId: a });
    expect(await w.owner.t.query(api.proposals.openCount, { bookId: w.bookId })).toBe(2);
    for (const who of [w.ada, w.cem, w.beta, w.stranger, { t: w.t }]) {
      expect(await who.t.query(api.proposals.openCount, { bookId: w.bookId })).toBe(0);
    }
  });

  test("a chapter author who isn't the owner doesn't get the count; a deleted writing is 0", async () => {
    const w = await setup();
    const hers = await w.chapter(w.ada.userId, "Adanın");
    await propose(w, w.cem, { chapterId: hers });
    expect(await w.ada.t.query(api.proposals.openCount, { bookId: w.bookId })).toBe(0);
    await w.t.run((ctx) => ctx.db.delete(w.bookId));
    expect(await w.owner.t.query(api.proposals.openCount, { bookId: w.bookId })).toBe(0);
  });

  test("is capped at 50", async () => {
    const w = await setup();
    await w.t.run(async (ctx) => {
      for (let i = 0; i < 60; i++) {
        await ctx.db.insert("proposals", {
          bookId: w.bookId, chapterId: w.rootId, proposerId: w.ada.userId, title: "Sis",
          content: "{}", baseContent: "{}", status: "open", createdAt: i,
        });
      }
    });
    expect(await w.owner.t.query(api.proposals.openCount, { bookId: w.bookId })).toBe(50);
  });
});

describe("proposals.merge", () => {
  test("the owner merges: the chapter takes the new text, the old text is kept, the proposer is told", async () => {
    const w = await setup();
    const id = await propose(w, w.ada, { title: "Yeni Sis", content: doc("bir iki üç dört") });
    await w.t.run((ctx) => ctx.db.patch(w.bookId, { wordCount: 10 }));
    await w.owner.t.mutation(api.proposals.merge, { proposalId: id });

    const chapter = await w.t.run((ctx) => ctx.db.get(w.rootId));
    expect(chapter).toMatchObject({ title: "Yeni Sis", content: doc("bir iki üç dört"), words: 4, status: "published", authorId: w.owner.userId });
    expect(chapter?.searchText).toContain("üç");
    const versions = await w.t.run((ctx) => ctx.db.query("chapterVersions").collect());
    expect(versions).toHaveLength(1);
    expect(versions[0]).toMatchObject({ chapterId: w.rootId, title: "Sis", content: doc("eski metin"), reason: "publish", authorId: w.owner.userId });
    const [row] = await w.all();
    expect(row.status).toBe("merged");
    expect(row.decidedAt).toBeTypeOf("number");
    const told = await w.notes(w.ada.userId);
    expect(told.map((n) => [n.kind, n.actorId, n.chapterId])).toEqual([["proposalMerged", w.owner.userId, w.rootId]]);
    // The owner's desk follows the word change (2 -> 4).
    expect((await w.t.run((ctx) => ctx.db.get(w.bookId)))?.wordCount).toBe(12);
    expect(await w.owner.t.query(api.proposals.openCount, { bookId: w.bookId })).toBe(0);
  });

  test("the chapter's own author may merge a suggestion made by the owner; the owner's desk stays put", async () => {
    const w = await setup();
    const hers = await w.chapter(w.ada.userId, "Adanın");
    await w.t.run((ctx) => ctx.db.patch(w.bookId, { wordCount: 10 }));
    const id = await propose(w, w.owner, { chapterId: hers, content: doc("a b c") });
    await w.ada.t.mutation(api.proposals.merge, { proposalId: id });
    expect((await w.t.run((ctx) => ctx.db.get(hers)))?.content).toBe(doc("a b c"));
    expect((await w.notes(w.owner.userId)).map((n) => n.kind)).toEqual(["proposalMerged"]);
    expect((await w.t.run((ctx) => ctx.db.get(w.bookId)))?.wordCount).toBe(10);
  });

  test("a co-author's suggestion on another's chapter can be merged by the owner too", async () => {
    const w = await setup();
    const hers = await w.chapter(w.ada.userId, "Adanın");
    const id = await propose(w, w.cem, { chapterId: hers });
    await w.owner.t.mutation(api.proposals.merge, { proposalId: id });
    expect((await w.all())[0].status).toBe("merged");
  });

  test("nobody else may merge: the proposer, other co-authors, beta readers, strangers, signed-out", async () => {
    const w = await setup();
    const id = await propose(w, w.ada);
    for (const who of [w.ada, w.cem, w.beta, w.stranger, { t: w.t }]) {
      await expect(who.t.mutation(api.proposals.merge, { proposalId: id })).rejects.toThrow();
    }
    expect((await w.all())[0].status).toBe("open");
    expect((await w.t.run((ctx) => ctx.db.get(w.rootId)))?.content).toBe(doc("eski metin"));
    expect(await w.t.run((ctx) => ctx.db.query("chapterVersions").collect())).toEqual([]);
  });

  test("merging twice, or merging a closed suggestion, is refused and changes nothing", async () => {
    const w = await setup();
    const a = await propose(w, w.ada, { content: doc("bir") });
    const b = await propose(w, w.cem, { content: doc("iki") });
    await w.owner.t.mutation(api.proposals.merge, { proposalId: a });
    await expect(w.owner.t.mutation(api.proposals.merge, { proposalId: a })).rejects.toThrow();
    await w.owner.t.mutation(api.proposals.close, { proposalId: b });
    await expect(w.owner.t.mutation(api.proposals.merge, { proposalId: b })).rejects.toThrow();
    expect((await w.t.run((ctx) => ctx.db.get(w.rootId)))?.content).toBe(doc("bir"));
    expect(await w.t.run((ctx) => ctx.db.query("chapterVersions").collect())).toHaveLength(1);
  });

  test("a merge leaves other open suggestions open but now stale", async () => {
    const w = await setup();
    const a = await propose(w, w.ada, { content: doc("bir") });
    await propose(w, w.cem, { content: doc("iki") });
    await w.owner.t.mutation(api.proposals.merge, { proposalId: a });
    const seen = await w.owner.t.query(api.proposals.listForChapter, { chapterId: w.rootId });
    expect(seen?.proposals).toHaveLength(1);
    expect(seen?.proposals[0].stale).toBe(true);
  });

  test("a vanished chapter makes the suggestion unmergeable", async () => {
    const w = await setup();
    const id = await propose(w, w.ada);
    await w.t.run((ctx) => ctx.db.delete(w.rootId));
    await expect(w.owner.t.mutation(api.proposals.merge, { proposalId: id })).rejects.toThrow();
    expect((await w.all())[0].status).toBe("open");
  });

  test("merging in a stale state overwrites the newer chapter text and keeps that newer text as the version", async () => {
    const w = await setup();
    const id = await propose(w, w.ada, { content: doc("öneri") });
    await w.t.run((ctx) => ctx.db.patch(w.rootId, { content: doc("sonradan değişti") }));
    await w.owner.t.mutation(api.proposals.merge, { proposalId: id });
    expect((await w.t.run((ctx) => ctx.db.get(w.rootId)))?.content).toBe(doc("öneri"));
    const [version] = await w.t.run((ctx) => ctx.db.query("chapterVersions").collect());
    expect(version.content).toBe(doc("sonradan değişti"));
  });
});

describe("proposals.close", () => {
  test("the owner closes a co-author's suggestion and the proposer is told", async () => {
    const w = await setup();
    const id = await propose(w, w.ada);
    await w.owner.t.mutation(api.proposals.close, { proposalId: id });
    const [row] = await w.all();
    expect(row.status).toBe("closed");
    expect(row.decidedAt).toBeTypeOf("number");
    expect((await w.notes(w.ada.userId)).map((n) => [n.kind, n.actorId])).toEqual([["proposalClosed", w.owner.userId]]);
    // Closing never touches the chapter.
    expect((await w.t.run((ctx) => ctx.db.get(w.rootId)))?.content).toBe(doc("eski metin"));
  });

  test("the proposer withdraws their own suggestion without telling anyone, even after losing co-author rights", async () => {
    const w = await setup();
    const id = await propose(w, w.ada);
    await w.owner.t.mutation(api.members.remove, { bookId: w.bookId, userId: w.ada.userId });
    await w.ada.t.mutation(api.proposals.close, { proposalId: id });
    expect((await w.all())[0].status).toBe("closed");
    expect(await w.notes(w.ada.userId)).toEqual([]);
  });

  test("the chapter's author closes a suggestion on their chapter", async () => {
    const w = await setup();
    const hers = await w.chapter(w.ada.userId, "Adanın");
    const id = await propose(w, w.cem, { chapterId: hers });
    await w.ada.t.mutation(api.proposals.close, { proposalId: id });
    expect((await w.all())[0].status).toBe("closed");
    expect((await w.notes(w.cem.userId)).map((n) => n.kind)).toContain("proposalClosed");
  });

  test("others cannot close it: another co-author, beta readers, strangers, signed-out", async () => {
    const w = await setup();
    const id = await propose(w, w.ada);
    for (const who of [w.cem, w.beta, w.stranger, { t: w.t }]) {
      await expect(who.t.mutation(api.proposals.close, { proposalId: id })).rejects.toThrow();
    }
    expect((await w.all())[0].status).toBe("open");
  });

  test("closing a closed, merged or vanished suggestion is a quiet no-op that keeps the status", async () => {
    const w = await setup();
    const a = await propose(w, w.ada, { content: doc("bir") });
    const b = await propose(w, w.cem, { content: doc("iki") });
    await w.owner.t.mutation(api.proposals.merge, { proposalId: a });
    await w.owner.t.mutation(api.proposals.close, { proposalId: a });
    await w.owner.t.mutation(api.proposals.close, { proposalId: b });
    await w.owner.t.mutation(api.proposals.close, { proposalId: b });
    const byId = Object.fromEntries((await w.all()).map((p) => [p._id, p.status]));
    expect(byId).toEqual({ [a]: "merged", [b]: "closed" });
    await w.t.run((ctx) => ctx.db.delete(b));
    await expect(w.stranger.t.mutation(api.proposals.close, { proposalId: b })).resolves.toBeNull();
    // Only one "closed" notification for the one real close.
    expect((await w.notes(w.cem.userId)).filter((n) => n.kind === "proposalClosed")).toHaveLength(1);
  });

  test("a proposer can still close their suggestion after the chapter vanished", async () => {
    const w = await setup();
    const id = await propose(w, w.ada);
    await w.t.run((ctx) => ctx.db.delete(w.rootId));
    await w.ada.t.mutation(api.proposals.close, { proposalId: id });
    expect((await w.all())[0].status).toBe("closed");
    await expect(w.owner.t.mutation(api.proposals.close, { proposalId: id })).resolves.toBeNull();
  });
});
