/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, components } from "./_generated/api";
import { canViewChapter, canWriteBook, isBetaReader, isGroupReader, isMember, viewableBook } from "./access";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const doc = (text: string) => JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

// A private writing of `owner`, shared into the reading group `host` runs.
// Around it: everybody who might ask to read it.
async function world() {
  const { t, authApi } = setupTest(modules);
  const person = async (username: string) => {
    const user = await signInAsNewUser(t, authApi);
    await t.run((ctx) => ctx.runMutation(components.authUsername.public.setUsername, { userId: user.userId, username }));
    return user;
  };
  const owner = await person("yazar");
  const host = await person("kurucu");
  const ada = await person("ada");
  const pending = await person("bekleyen");
  const declined = await person("reddeden");
  const removed = await person("cikarilan");
  const left = await person("ayrilan");
  const stranger = await person("yabanci");
  const coauthor = await person("ortak");

  const groupId = await host.t.mutation(api.groups.create, { name: "Okuma" });
  for (const who of [owner, ada, pending, declined, removed, left]) {
    await host.t.mutation(api.groups.invite, { groupId, username: (await t.run((ctx) => ctx.runQuery(components.authUsername.public.getUsername, { userId: who.userId }))) as string });
  }
  for (const who of [owner, ada, removed, left]) await who.t.mutation(api.groups.accept, { groupId });
  await declined.t.mutation(api.groups.decline, { groupId });
  await host.t.mutation(api.groups.removeMember, { groupId, userId: removed.userId });
  await left.t.mutation(api.groups.removeMember, { groupId, userId: left.userId });

  const bookId = await owner.t.mutation(api.books.create, { title: "Gizli", visibility: "private" });
  await t.run((ctx) => ctx.db.insert("bookMembers", { bookId, userId: coauthor.userId, addedAt: 1, status: "accepted" }));
  const published = await owner.t.mutation(api.chapters.create, { bookId, title: "Açık", content: doc("kandil yandı"), status: "published" });
  const draft = await owner.t.mutation(api.chapters.create, { bookId, title: "Taslak", content: doc("gizlitaslak kelimesi"), status: "draft" });
  await owner.t.mutation(api.groups.share, { groupId, bookId });
  await owner.t.mutation(api.social.addComment, { targetType: "chapter", targetId: published, content: "yazarın yorumu" });

  const shares = () => t.run((ctx) => ctx.db.query("groupBooks").withIndex("by_book", (q) => q.eq("bookId", bookId)).collect());
  return { t, authApi, person, owner, host, ada, pending, declined, removed, left, stranger, coauthor, anon: { t }, groupId, bookId, published, draft, shares };
}

type World = Awaited<ReturnType<typeof world>>;
type Reader = Pick<World["ada"], "t"> | World["anon"];

// What a viewer gets from every read path that follows a writing's visibility.
async function probe(w: World, who: Reader) {
  const comments = await who.t.query(api.social.listComments, {
    targetType: "chapter",
    targetId: w.published,
    paginationOpts: { numItems: 10, cursor: null },
  });
  return {
    book: (await who.t.query(api.books.get, { bookId: w.bookId })) !== null,
    chapter: (await who.t.query(api.chapters.get, { chapterId: w.published })) !== null,
    draft: (await who.t.query(api.chapters.get, { chapterId: w.draft })) !== null,
    tree: (await who.t.query(api.chapters.getTree, { bookId: w.bookId })).map((c) => c.title),
    children: (await who.t.query(api.chapters.listChildren, { bookId: w.bookId })).map((c) => c.title),
    found: (await who.t.query(api.search.texts, { text: "kandil", bookId: w.bookId })).length,
    foundDraft: (await who.t.query(api.search.texts, { text: "gizlitaslak", bookId: w.bookId })).length,
    comments: comments.page.length,
  };
}

const NOTHING = { book: false, chapter: false, draft: false, tree: [], children: [], found: 0, foundDraft: 0, comments: 0 };
// Published chapters, their comments and search — never drafts.
const READS = { book: true, chapter: true, draft: false, tree: ["Açık"], children: ["Açık"], found: 1, foundDraft: 0, comments: 1 };
// The writer of the draft sees it too.
const WRITES = { ...READS, draft: true, tree: ["Açık", "Taslak"], children: ["Açık", "Taslak"], foundDraft: 1 };

describe("who reads a private writing shared into a reading group", () => {
  test("the whole matrix over the public API", async () => {
    const w = await world();
    expect(await probe(w, w.owner)).toEqual(WRITES);
    // A co-author reads it as the owner does, except that the draft is the owner's.
    expect(await probe(w, w.coauthor)).toEqual({ ...READS, tree: ["Açık"], children: ["Açık"] });
    // The group's owner sits in their own group: an accepted seat is all it takes, whoever owns the writing.
    expect(await probe(w, w.host)).toEqual(READS);
    expect(await probe(w, w.ada)).toEqual(READS);

    for (const [name, who] of [
      ["invited, not yet accepted", w.pending],
      ["declined", w.declined],
      ["removed by the owner", w.removed],
      ["left", w.left],
      ["stranger", w.stranger],
      ["signed out", w.anon],
    ] as const) {
      expect(await probe(w, who), name).toEqual(NOTHING);
    }
  });

  test("the same matrix through the access helpers", async () => {
    const w = await world();
    const got = await w.t.run(async (ctx) => {
      const chapter = (await ctx.db.get(w.published))!;
      const draft = (await ctx.db.get(w.draft))!;
      const book = (await ctx.db.get(w.bookId))!;
      const out: Record<string, boolean[]> = {};
      const people = { owner: w.owner, coauthor: w.coauthor, host: w.host, ada: w.ada, pending: w.pending, declined: w.declined, removed: w.removed, left: w.left, stranger: w.stranger, anon: null };
      for (const [name, who] of Object.entries(people)) {
        const id = who === null ? null : who.userId;
        out[name] = [
          await isGroupReader(ctx, w.bookId, id),
          (await viewableBook(ctx, w.bookId, id)) !== null,
          await canViewChapter(ctx, chapter, id),
          await canViewChapter(ctx, draft, id),
          await canWriteBook(ctx, book, id),
          await isMember(ctx, w.bookId, id),
          await isBetaReader(ctx, w.bookId, id),
        ];
      }
      return out;
    });
    // [groupReader, viewable, publishedChapter, draftChapter, canWrite, coAuthor, beta]
    expect(got).toEqual({
      owner: [true, true, true, true, true, false, false],
      coauthor: [false, true, true, false, true, true, false],
      host: [true, true, true, false, false, false, false],
      ada: [true, true, true, false, false, false, false],
      pending: [false, false, false, false, false, false, false],
      declined: [false, false, false, false, false, false, false],
      removed: [false, false, false, false, false, false, false],
      left: [false, false, false, false, false, false, false],
      stranger: [false, false, false, false, false, false, false],
      anon: [false, false, false, false, false, false, false],
    });
  });

  test("a group reader gets what a beta reader gets: to comment and like, but never to write", async () => {
    const w = await world();
    for (const who of [w.ada, w.host]) {
      await who.t.mutation(api.social.addComment, { targetType: "chapter", targetId: w.published, content: "güzel" });
      expect((await who.t.mutation(api.social.toggleLike, { targetType: "chapter", targetId: w.published })).liked).toBe(true);
      expect((await who.t.mutation(api.social.toggleLike, { targetType: "book", targetId: w.bookId })).liked).toBe(true);
    }
    for (const who of [w.pending, w.declined, w.removed, w.left, w.stranger]) {
      await expect(who.t.mutation(api.social.addComment, { targetType: "chapter", targetId: w.published, content: "içeri" })).rejects.toThrow();
      await expect(who.t.mutation(api.social.toggleLike, { targetType: "chapter", targetId: w.published })).rejects.toThrow();
      await expect(who.t.mutation(api.social.toggleLike, { targetType: "book", targetId: w.bookId })).rejects.toThrow();
    }
    await expect(w.t.mutation(api.social.addComment, { targetType: "chapter", targetId: w.published, content: "x" })).rejects.toThrow();
    const stored = await w.t.run(async (ctx) => ({
      comments: (await ctx.db.query("comments").collect()).map((c) => c.userId),
      book: await ctx.db.get(w.bookId),
    }));
    expect(stored.comments.sort()).toEqual([w.owner.userId, w.ada.userId, w.host.userId].sort());
    expect(stored.book?.likeCount).toBe(2);

    // Reading is all they get.
    await expect(w.ada.t.mutation(api.chapters.create, { bookId: w.bookId, title: "Sızma", content: doc("x"), status: "published" })).rejects.toThrow();
    await expect(w.ada.t.mutation(api.books.update, { bookId: w.bookId, title: "Ele geçirildi" })).rejects.toThrow();
    await expect(w.ada.t.mutation(api.chapters.update, { chapterId: w.published, title: "Başka" })).rejects.toThrow();
    expect((await w.t.run((ctx) => ctx.db.get(w.bookId)))?.title).toBe("Gizli");
    // They are not beta readers: no beta notes, no panel.
    expect(await w.ada.t.query(api.beta.forChapter, { chapterId: w.published })).toBeNull();
    await expect(w.ada.t.mutation(api.beta.addNote, { chapterId: w.published, quote: "kandil", before: "", body: "not" })).rejects.toThrow();
    expect(await w.ada.t.query(api.beta.panel, { bookId: w.bookId })).toBeNull();
  });

  test("a group reader gets the writing without its beta invitation secret", async () => {
    const w = await world();
    const book = await w.ada.t.query(api.books.get, { bookId: w.bookId });
    expect(book).not.toBeNull();
    expect(book).not.toHaveProperty("betaToken");
  });

  test("a draft stays hidden from group readers until its writer publishes it", async () => {
    const w = await world();
    expect((await probe(w, w.ada)).draft).toBe(false);
    await w.owner.t.mutation(api.chapters.update, { chapterId: w.draft, status: "published" });
    const after = await probe(w, w.ada);
    expect(after.draft).toBe(true);
    expect(after.tree).toEqual(["Açık", "Taslak"]);
    expect(after.foundDraft).toBe(1);
    // Back to a draft, and it closes again at once.
    await w.owner.t.mutation(api.chapters.update, { chapterId: w.draft, status: "draft" });
    expect((await probe(w, w.ada)).draft).toBe(false);
  });

  test("a chapter by another author stays hidden as a draft, and a published one is read like the rest", async () => {
    const w = await world();
    const branch = await w.t.run((ctx) =>
      ctx.db.insert("chapters", { bookId: w.bookId, authorId: w.coauthor.userId, title: "Ortağın", content: doc("x"), order: 1, isCanonical: false, status: "draft", likeCount: 0, shareCount: 0, createdAt: 1 }),
    );
    expect(await w.ada.t.query(api.chapters.get, { chapterId: branch })).toBeNull();
    expect(await w.coauthor.t.query(api.chapters.get, { chapterId: branch })).not.toBeNull();
    await w.t.run((ctx) => ctx.db.patch(branch, { status: "published" }));
    expect(await w.ada.t.query(api.chapters.get, { chapterId: branch })).not.toBeNull();
  });

  test("a seat in the group is not a seat in the writing: only the shared writing opens, not the owner's others", async () => {
    const w = await world();
    const other = await w.owner.t.mutation(api.books.create, { title: "Paylaşılmayan", visibility: "private" });
    const otherChapter = await w.owner.t.mutation(api.chapters.create, { bookId: other, title: "X", content: doc("x"), status: "published" });
    expect(await w.ada.t.query(api.books.get, { bookId: other })).toBeNull();
    expect(await w.ada.t.query(api.chapters.get, { chapterId: otherChapter })).toBeNull();
    expect(await w.ada.t.query(api.books.get, { bookId: w.bookId })).not.toBeNull();
  });

  test("a writing shared in a group the viewer is not in stays closed, even if they sit in another group", async () => {
    const w = await world();
    const elsewhere = await w.stranger.t.mutation(api.groups.create, { name: "Başka" });
    await w.stranger.t.mutation(api.groups.invite, { groupId: elsewhere, username: "ada" });
    await w.ada.t.mutation(api.groups.accept, { groupId: elsewhere });
    const unrelated = await w.stranger.t.mutation(api.books.create, { title: "Onun", visibility: "private" });
    await w.stranger.t.mutation(api.groups.share, { groupId: elsewhere, bookId: unrelated });
    expect(await w.ada.t.query(api.books.get, { bookId: unrelated })).not.toBeNull();
    expect(await w.pending.t.query(api.books.get, { bookId: unrelated })).toBeNull();
    expect(await w.stranger.t.query(api.books.get, { bookId: w.bookId })).toBeNull();
  });
});

describe("access follows the rows it rests on", () => {
  test("an invitation grants nothing; accepting opens the writing at once", async () => {
    const w = await world();
    expect((await probe(w, w.pending)).book).toBe(false);
    await w.pending.t.mutation(api.groups.accept, { groupId: w.groupId });
    expect(await probe(w, w.pending)).toEqual(READS);
  });

  test("unsharing closes it at once for every member, and sharing again reopens it", async () => {
    const w = await world();
    expect((await probe(w, w.ada)).book).toBe(true);
    await w.owner.t.mutation(api.groups.unshare, { groupId: w.groupId, bookId: w.bookId });
    for (const who of [w.ada, w.host]) expect(await probe(w, who)).toEqual(NOTHING);
    expect(await probe(w, w.owner)).toEqual(WRITES);
    await w.owner.t.mutation(api.groups.share, { groupId: w.groupId, bookId: w.bookId });
    expect(await probe(w, w.ada)).toEqual(READS);
  });

  test("the group's owner can unshare it too", async () => {
    const w = await world();
    await w.host.t.mutation(api.groups.unshare, { groupId: w.groupId, bookId: w.bookId });
    expect((await probe(w, w.ada)).book).toBe(false);
  });

  test("leaving closes it for the one who left, not for the others", async () => {
    const w = await world();
    await w.ada.t.mutation(api.groups.removeMember, { groupId: w.groupId, userId: w.ada.userId });
    expect(await probe(w, w.ada)).toEqual(NOTHING);
    expect((await probe(w, w.host)).book).toBe(true);
  });

  test("being removed closes it; being invited again does not bring it back until accepted", async () => {
    const w = await world();
    await w.host.t.mutation(api.groups.removeMember, { groupId: w.groupId, userId: w.ada.userId });
    expect(await probe(w, w.ada)).toEqual(NOTHING);
    await w.host.t.mutation(api.groups.invite, { groupId: w.groupId, username: "ada" });
    expect((await probe(w, w.ada)).book).toBe(false);
    await w.ada.t.mutation(api.groups.accept, { groupId: w.groupId });
    expect((await probe(w, w.ada)).book).toBe(true);
  });

  test("a member who leaves takes their own shares along: what they shared stops being readable by the rest", async () => {
    const w = await world();
    await w.owner.t.mutation(api.groups.removeMember, { groupId: w.groupId, userId: w.owner.userId });
    expect(await w.shares()).toEqual([]);
    expect(await probe(w, w.ada)).toEqual(NOTHING);
    expect(await probe(w, w.host)).toEqual(NOTHING);
    expect(await probe(w, w.owner)).toEqual(WRITES);
  });

  test("deleting the group closes it for everybody", async () => {
    const w = await world();
    await w.host.t.mutation(api.groups.remove, { groupId: w.groupId });
    for (const who of [w.ada, w.host]) expect(await probe(w, who)).toEqual(NOTHING);
    expect(await probe(w, w.owner)).toEqual(WRITES);
  });

  test("a writing in the trash is closed to the group, and opens again when restored", async () => {
    const w = await world();
    await w.owner.t.mutation(api.books.remove, { bookId: w.bookId });
    for (const who of [w.ada, w.host]) {
      expect(await probe(w, who)).toEqual(NOTHING);
      expect(await who.t.query(api.chapters.get, { chapterId: w.published })).toBeNull();
    }
    expect((await probe(w, w.owner)).book).toBe(true);
    await w.owner.t.mutation(api.books.restore, { bookId: w.bookId });
    expect(await probe(w, w.ada)).toEqual(READS);
  });

  test("a shared +18 or smut writing stays in the group's list, marked", async () => {
    const w = await world();
    const explicit = await w.owner.t.mutation(api.books.create, { title: "Kızıl", visibility: "private", smut: true });
    await w.owner.t.mutation(api.groups.share, { groupId: w.groupId, bookId: explicit });
    const group = await w.ada.t.query(api.groups.get, { groupId: w.groupId });
    expect(group?.books.find((b) => b.title === "Kızıl")).toMatchObject({ adult: true, smut: true });
    expect(group?.books.find((b) => b.bookId === w.bookId)).toMatchObject({ adult: false, smut: false });
  });

  test("a writing deleted for good leaves its group, closes for everybody and takes no one else's access with it", async () => {
    const w = await world();
    const rest = await w.owner.t.mutation(api.books.create, { title: "Kalan", visibility: "private" });
    await w.owner.t.mutation(api.groups.share, { groupId: w.groupId, bookId: rest });
    await w.owner.t.mutation(api.books.remove, { bookId: w.bookId });
    await w.owner.t.mutation(api.books.deleteForever, { bookId: w.bookId });
    await w.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await w.shares()).toEqual([]);
    expect(await w.ada.t.query(api.books.get, { bookId: w.bookId })).toBeNull();
    expect(await w.ada.t.query(api.chapters.get, { chapterId: w.published })).toBeNull();
    expect(await w.ada.t.query(api.groups.get, { groupId: w.groupId })).toMatchObject({ books: [{ title: "Kalan" }] });
    expect(await w.ada.t.query(api.books.get, { bookId: rest })).not.toBeNull();
  });

  test("shared into two groups: revoking one keeps the access through the other, revoking both closes it", async () => {
    const w = await world();
    // ada also sits in a second group of the host's, where the writing is shared too.
    const second = await w.host.t.mutation(api.groups.create, { name: "İkinci" });
    await w.host.t.mutation(api.groups.invite, { groupId: second, username: "ada" });
    await w.host.t.mutation(api.groups.invite, { groupId: second, username: "yazar" });
    await w.ada.t.mutation(api.groups.accept, { groupId: second });
    await w.owner.t.mutation(api.groups.accept, { groupId: second });
    await w.owner.t.mutation(api.groups.share, { groupId: second, bookId: w.bookId });
    expect(await w.shares()).toHaveLength(2);

    await w.owner.t.mutation(api.groups.unshare, { groupId: w.groupId, bookId: w.bookId });
    expect(await probe(w, w.ada)).toEqual(READS);
    // The host sits in both groups, so the other share still serves them as well.
    expect((await probe(w, w.host)).book).toBe(true);
    await w.ada.t.mutation(api.groups.removeMember, { groupId: w.groupId, userId: w.ada.userId });
    expect(await probe(w, w.ada)).toEqual(READS);

    await w.host.t.mutation(api.groups.remove, { groupId: second });
    expect(await probe(w, w.ada)).toEqual(NOTHING);
    expect(await probe(w, w.host)).toEqual(NOTHING);
  });

  test("losing a seat in one group while another still shares the writing leaves the other's members untouched", async () => {
    const w = await world();
    const second = await w.ada.t.mutation(api.groups.create, { name: "Adanın" });
    await w.ada.t.mutation(api.groups.invite, { groupId: second, username: "yazar" });
    await w.owner.t.mutation(api.groups.accept, { groupId: second });
    await w.owner.t.mutation(api.groups.share, { groupId: second, bookId: w.bookId });
    await w.host.t.mutation(api.groups.removeMember, { groupId: w.groupId, userId: w.ada.userId });
    // ada is still in her own group, where the writing is shared: the seat she holds there is enough.
    expect((await probe(w, w.ada)).book).toBe(true);
    expect((await probe(w, w.host)).book).toBe(true);
    await w.ada.t.mutation(api.groups.remove, { groupId: second });
    expect((await probe(w, w.ada)).book).toBe(false);
    expect((await probe(w, w.host)).book).toBe(true);
  });
});

describe("the group's owner is not special to a writing they do not own", () => {
  test("a group owner whose own seat is accepted reads the shared writing; a person only invited to it does not", async () => {
    const w = await world();
    // The owner holds an accepted seat in their own group, so they read.
    const seat = await w.t.run((ctx) =>
      ctx.db.query("groupMembers").withIndex("by_group_and_user", (q) => q.eq("groupId", w.groupId).eq("userId", w.host.userId)).unique(),
    );
    expect(seat?.status).toBe("accepted");
    expect((await probe(w, w.host)).book).toBe(true);
    // ...and a group of someone else's, with a writing the host has no part in, stays closed to them.
    const theirs = await w.stranger.t.mutation(api.groups.create, { name: "Onun" });
    await w.stranger.t.mutation(api.groups.invite, { groupId: theirs, username: "ortak" });
    await w.coauthor.t.mutation(api.groups.accept, { groupId: theirs });
    const book = await w.stranger.t.mutation(api.books.create, { title: "Onun yazısı", visibility: "private" });
    await w.stranger.t.mutation(api.groups.share, { groupId: theirs, bookId: book });
    expect(await w.host.t.query(api.books.get, { bookId: book })).toBeNull();
    expect(await w.pending.t.query(api.books.get, { bookId: book })).toBeNull();
    expect(await w.coauthor.t.query(api.books.get, { bookId: book })).not.toBeNull();
  });

  test("a group owner may unshare a member's writing but gains no write access to it", async () => {
    const w = await world();
    await expect(w.host.t.mutation(api.chapters.update, { chapterId: w.published, title: "Müdahale" })).rejects.toThrow();
    await expect(w.host.t.mutation(api.books.update, { bookId: w.bookId, title: "Müdahale" })).rejects.toThrow();
    expect((await w.t.run((ctx) => ctx.db.get(w.published)))?.title).toBe("Açık");
  });
});

describe("what a group reader may look at beyond the text", () => {
  test("a writing shared with someone does not join their own library list", async () => {
    const w = await world();
    expect((await w.ada.t.query(api.books.listMine, {})).map((b) => b._id)).not.toContain(w.bookId);
    expect((await w.owner.t.query(api.books.listMine, {})).map((b) => b._id)).toContain(w.bookId);
  });
});
