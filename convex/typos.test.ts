/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, components } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";
import { wordsIn } from "./versions";

const modules = import.meta.glob("./**/*.ts");

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const tick = (ms = 1000) => vi.setSystemTime(Date.now() + ms);
const doc = (...paragraphs: string[]) =>
  JSON.stringify({ type: "doc", content: paragraphs.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })) });
type Paragraphs = { content: { content: { text: string }[] }[] };
const textOf = (content: string) => {
  const parsed: Paragraphs = JSON.parse(content); // our own fixtures: always paragraphs of text runs
  return parsed.content.map((p) => p.content.map((r) => r.text).join("")).join("\n");
};

const TEXT = "Selin kapıyı açtı. Yanliş yazılmış bir cümle burada.";

// A private writing of `owner`, shared into a reading group with `ada` and
// `bora`; `coauthor` writes it too, `beta` reads it as a beta reader.
async function world() {
  const { t, authApi } = setupTest(modules);
  const person = async (username: string) => {
    const user = await signInAsNewUser(t, authApi);
    await t.run((ctx) => ctx.runMutation(components.authUsername.public.setUsername, { userId: user.userId, username }));
    return user;
  };
  const owner = await person("yazar");
  const ada = await person("ada");
  const bora = await person("bora");
  const pending = await person("bekleyen");
  const beta = await person("beta");
  const coauthor = await person("ortak");
  const stranger = await person("yabanci");

  const groupId = await owner.t.mutation(api.groups.create, { name: "Okuma" });
  for (const [who, name] of [[ada, "ada"], [bora, "bora"], [pending, "bekleyen"]] as const) {
    await owner.t.mutation(api.groups.invite, { groupId, username: name });
    if (who !== pending) await who.t.mutation(api.groups.accept, { groupId });
  }
  const bookId = await owner.t.mutation(api.books.create, { title: "Gizli", visibility: "private" });
  await t.run(async (ctx) => {
    await ctx.db.insert("bookMembers", { bookId, userId: coauthor.userId, addedAt: 1, status: "accepted" });
    await ctx.db.insert("betaReaders", { bookId, userId: beta.userId, addedAt: 1 });
  });
  const chapter = (authorId: Id<"users">, status: "draft" | "published", content: string, title = "Bölüm") =>
    t.run((ctx) =>
      ctx.db.insert("chapters", {
        bookId, authorId, title, content, searchText: textOf(content), words: wordsIn(content), order: 0, isCanonical: true, status, likeCount: 0, shareCount: 0, createdAt: Date.now(),
      }),
    );
  const mine = await chapter(owner.userId, "published", doc(TEXT), "Sahibin");
  const theirs = await chapter(coauthor.userId, "published", doc(TEXT), "Ortağın");
  const draft = await chapter(owner.userId, "draft", doc(TEXT), "Taslak");
  await owner.t.mutation(api.groups.share, { groupId, bookId });

  const notes = () => t.run((ctx) => ctx.db.query("notes").collect());
  const note = (id: Id<"notes">) => t.run((ctx) => ctx.db.get(id)) as Promise<Doc<"notes">>;
  const content = async (id: Id<"chapters">) => textOf(((await t.run((ctx) => ctx.db.get(id))) as Doc<"chapters">).content);
  const versions = (id: Id<"chapters">) => t.run((ctx) => ctx.db.query("chapterVersions").withIndex("by_chapter_and_time", (q) => q.eq("chapterId", id)).collect());
  const bells = (userId: Id<"users">) => t.run((ctx) => ctx.db.query("notifications").withIndex("by_user", (q) => q.eq("userId", userId)).collect());
  const typo = { quote: "Yanliş", before: "kapıyı açtı. ", suggestion: "Yanlış" };
  return { t, person, owner, ada, bora, pending, beta, coauthor, stranger, groupId, bookId, mine, theirs, draft, chapter, notes, note, content, versions, bells, typo };
}

type World = Awaited<ReturnType<typeof world>>;

const suggest = (w: World, who: { t: World["ada"]["t"] }, chapterId: Id<"chapters">, extra: Partial<World["typo"]> & { comment?: string } = {}) =>
  who.t.mutation(api.typos.add, { chapterId, ...w.typo, ...extra });

describe("typos.canSuggest", () => {
  test("true only for a group reader of a published chapter of a writing they do not write", async () => {
    const w = await world();
    for (const who of [w.ada, w.bora]) expect(await who.t.query(api.typos.canSuggest, { chapterId: w.mine })).toBe(true);
    for (const [name, who] of [
      ["owner", w.owner],
      ["co-author", w.coauthor],
      ["beta reader", w.beta],
      ["invited only", w.pending],
      ["stranger", w.stranger],
      ["signed out", { t: w.t }],
    ] as const) {
      expect(await who.t.query(api.typos.canSuggest, { chapterId: w.mine }), name).toBe(false);
    }
  });

  test("not on a draft, not in the trash, not after unsharing, not on a chapter that is gone", async () => {
    const w = await world();
    expect(await w.ada.t.query(api.typos.canSuggest, { chapterId: w.draft })).toBe(false);
    const gone = await w.chapter(w.owner.userId, "published", doc("x"));
    await w.t.run((ctx) => ctx.db.delete(gone));
    expect(await w.ada.t.query(api.typos.canSuggest, { chapterId: gone })).toBe(false);

    await w.owner.t.mutation(api.books.remove, { bookId: w.bookId });
    expect(await w.ada.t.query(api.typos.canSuggest, { chapterId: w.mine })).toBe(false);
    await w.owner.t.mutation(api.books.restore, { bookId: w.bookId });
    expect(await w.ada.t.query(api.typos.canSuggest, { chapterId: w.mine })).toBe(true);
    await w.owner.t.mutation(api.groups.unshare, { groupId: w.groupId, bookId: w.bookId });
    expect(await w.ada.t.query(api.typos.canSuggest, { chapterId: w.mine })).toBe(false);
  });

  test("a group reader does not suggest on a chapter they wrote themselves", async () => {
    const w = await world();
    const own = await w.chapter(w.ada.userId, "published", doc(TEXT), "Adanın dalı");
    expect(await w.ada.t.query(api.typos.canSuggest, { chapterId: own })).toBe(false);
    await expect(suggest(w, w.ada, own)).rejects.toThrow("Bu bölüme öneri bırakamazsın.");
    expect(await w.bora.t.query(api.typos.canSuggest, { chapterId: own })).toBe(true);
  });
});

describe("typos.add: who may", () => {
  test("a group reader leaves a suggestion; the note carries it with the context and comment", async () => {
    const w = await world();
    const noteId = await suggest(w, w.ada, w.mine, { comment: "  Harf hatası  " });
    expect(await w.note(noteId)).toMatchObject({
      bookId: w.bookId,
      chapterId: w.mine,
      userId: w.ada.userId,
      quote: "Yanliş",
      before: "kapıyı açtı. ",
      suggestion: "Yanlış",
      body: "Harf hatası",
      resolved: false,
    });
    expect((await w.note(noteId)).outcome).toBeUndefined();
    // The comment is optional.
    const second = await suggest(w, w.bora, w.mine);
    expect((await w.note(second)).body).toBe("");
  });

  test("refused for writers, beta readers, invited people, strangers and visitors, and nothing is stored", async () => {
    const w = await world();
    for (const who of [w.owner, w.coauthor, w.beta, w.pending, w.stranger, { t: w.t }]) {
      await expect(suggest(w, who, w.mine)).rejects.toThrow(/Bu bölüme öneri bırakamazsın\.|Giriş yapmalısın\./);
    }
    expect(await w.notes()).toEqual([]);
  });

  test("refused on drafts, in a trashed writing, after unshare, after leaving or being removed", async () => {
    const w = await world();
    await expect(suggest(w, w.ada, w.draft)).rejects.toThrow("Bu bölüme öneri bırakamazsın.");
    await w.bora.t.mutation(api.groups.removeMember, { groupId: w.groupId, userId: w.bora.userId });
    await expect(suggest(w, w.bora, w.mine)).rejects.toThrow("Bu bölüme öneri bırakamazsın.");

    await w.owner.t.mutation(api.books.remove, { bookId: w.bookId });
    await expect(suggest(w, w.ada, w.mine)).rejects.toThrow("Bu bölüme öneri bırakamazsın.");
    await w.owner.t.mutation(api.books.restore, { bookId: w.bookId });
    await w.owner.t.mutation(api.groups.unshare, { groupId: w.groupId, bookId: w.bookId });
    await expect(suggest(w, w.ada, w.mine)).rejects.toThrow("Bu bölüme öneri bırakamazsın.");
    expect(await w.notes()).toEqual([]);
  });

  test("a suggestion already left stays for the writers after its reader loses access", async () => {
    const w = await world();
    await suggest(w, w.ada, w.mine);
    await w.owner.t.mutation(api.groups.removeMember, { groupId: w.groupId, userId: w.ada.userId });
    expect(await w.owner.t.query(api.typos.forBook, { bookId: w.bookId })).toHaveLength(1);
  });
});

describe("typos.add: validation", () => {
  test("an empty quote or suggestion, and a suggestion equal to the quote, are refused", async () => {
    const w = await world();
    await expect(suggest(w, w.ada, w.mine, { quote: "   " })).rejects.toThrow("Önce metinden bir yer seç.");
    await expect(suggest(w, w.ada, w.mine, { suggestion: "  " })).rejects.toThrow("Doğru yazımı yaz.");
    await expect(suggest(w, w.ada, w.mine, { suggestion: "Yanliş" })).rejects.toThrow("Öneri seçilen metinle aynı.");
    await expect(suggest(w, w.ada, w.mine, { suggestion: " Yanliş  " })).rejects.toThrow("Öneri seçilen metinle aynı.");
    expect(await w.notes()).toEqual([]);
  });

  test("the quote is capped at 400, the suggestion at 400, the comment at 500, after trimming", async () => {
    const w = await world();
    await expect(suggest(w, w.ada, w.mine, { quote: "q".repeat(401) })).rejects.toThrow("Seçim en fazla 400 karakter olabilir.");
    await expect(suggest(w, w.ada, w.mine, { suggestion: "s".repeat(401) })).rejects.toThrow("Öneri en fazla 400 karakter olabilir.");
    await expect(suggest(w, w.ada, w.mine, { comment: "c".repeat(501) })).rejects.toThrow("Not çok uzun.");
    expect(await w.notes()).toEqual([]);

    await suggest(w, w.ada, w.mine, { quote: ` ${"q".repeat(400)} `, suggestion: ` ${"s".repeat(400)} `, comment: ` ${"c".repeat(500)} ` });
    const [saved] = await w.notes();
    expect([saved.quote.length, saved.suggestion?.length, saved.body.length]).toEqual([400, 400, 500]);
  });

  test("the context kept is the last 60 characters", async () => {
    const w = await world();
    const id = await suggest(w, w.ada, w.mine, { before: `${"x".repeat(100)}SON` });
    const saved = await w.note(id);
    expect(saved.before).toHaveLength(60);
    expect(saved.before.endsWith("SON")).toBe(true);
  });

  test("a chapter that does not exist is refused like one that is closed", async () => {
    const w = await world();
    const gone = await w.chapter(w.owner.userId, "published", doc("x"));
    await w.t.run((ctx) => ctx.db.delete(gone));
    await expect(suggest(w, w.ada, gone)).rejects.toThrow("Bu bölüme öneri bırakamazsın.");
  });
});

describe("typos.add: limits", () => {
  test("a reader has at most 200 suggestions waiting on one writing; others and other writings are unaffected", async () => {
    const w = await world();
    await w.t.run(async (ctx) => {
      for (let i = 0; i < 200; i++) {
        await ctx.db.insert("notes", { bookId: w.bookId, chapterId: w.mine, userId: w.ada.userId, quote: `q${i}`, before: "", body: "", suggestion: "s", resolved: false, createdAt: i });
      }
    });
    await expect(suggest(w, w.ada, w.mine)).rejects.toThrow("Bu yazıda yanıt bekleyen çok fazla önerin var.");
    await expect(suggest(w, w.ada, w.theirs)).rejects.toThrow("Bu yazıda yanıt bekleyen çok fazla önerin var.");
    await suggest(w, w.bora, w.mine);

    // Another writing of the same group is counted on its own.
    const other = await w.owner.t.mutation(api.books.create, { title: "İkinci", visibility: "private" });
    const otherChapter = await w.t.run((ctx) =>
      ctx.db.insert("chapters", { bookId: other, authorId: w.owner.userId, title: "B", content: doc(TEXT), order: 0, isCanonical: true, status: "published", likeCount: 0, shareCount: 0, createdAt: 1 }),
    );
    await w.owner.t.mutation(api.groups.share, { groupId: w.groupId, bookId: other });
    await suggest(w, w.ada, otherChapter);
  });

  test("suggestions that were answered no longer count against the 200", async () => {
    const w = await world();
    await w.t.run(async (ctx) => {
      for (let i = 0; i < 399; i++) {
        const open = i < 199;
        await ctx.db.insert("notes", { bookId: w.bookId, chapterId: w.mine, userId: w.ada.userId, quote: `q${i}`, before: "", body: "", suggestion: "s", resolved: !open, outcome: open ? undefined : "declined", createdAt: i });
      }
    });
    await suggest(w, w.ada, w.mine);
    await expect(suggest(w, w.ada, w.mine)).rejects.toThrow("çok fazla önerin var");
  });

  test("typoSuggest: 30 in a burst, the 31st is refused, and the limit is per reader", async () => {
    const w = await world();
    for (let i = 0; i < 30; i++) await suggest(w, w.ada, w.mine, { quote: `Yanliş${i}`, suggestion: `Doğru${i}` });
    await expect(suggest(w, w.ada, w.mine)).rejects.toThrow("Çok fazla öneri bıraktın");
    expect((await w.notes()).filter((n) => n.userId === w.ada.userId)).toHaveLength(30);
    await suggest(w, w.bora, w.mine);
  });
});

describe("typos.add: who is told", () => {
  test("the chapter's author and the writing's owner each hear of it once, the reader never", async () => {
    const w = await world();
    await suggest(w, w.ada, w.theirs);
    for (const who of [w.owner, w.coauthor]) {
      const rung = (await w.bells(who.userId)).filter((b) => b.kind === "note");
      expect(rung).toHaveLength(1);
      expect(rung[0]).toMatchObject({ actorId: w.ada.userId, bookId: w.bookId, chapterId: w.theirs, read: false });
    }
    expect((await w.bells(w.ada.userId)).filter((b) => b.kind === "note")).toEqual([]);

    // When the owner wrote the chapter they are one person: one entry, however many suggestions.
    await suggest(w, w.ada, w.mine);
    await suggest(w, w.ada, w.mine, { quote: "açtı", suggestion: "açtı!" });
    expect((await w.bells(w.owner.userId)).filter((b) => b.chapterId === w.mine)).toHaveLength(1);
    expect((await w.bells(w.bora.userId)).filter((b) => b.kind === "note")).toEqual([]);
    expect((await w.owner.t.query(api.notifications.list, {})).find((n) => n.chapterId === w.mine)).toMatchObject({ kind: "note", actorName: "ada", chapterTitle: "Sahibin" });
  });
});

describe("typos.forBook", () => {
  test("only the owner and co-authors see the inbox; readers, beta readers, strangers and visitors get null", async () => {
    const w = await world();
    await suggest(w, w.ada, w.mine);
    for (const who of [w.owner, w.coauthor]) expect(await who.t.query(api.typos.forBook, { bookId: w.bookId })).toHaveLength(1);
    for (const who of [w.ada, w.bora, w.pending, w.beta, w.stranger, { t: w.t }]) {
      expect(await who.t.query(api.typos.forBook, { bookId: w.bookId })).toBeNull();
    }
    await w.t.run((ctx) => ctx.db.delete(w.bookId));
    expect(await w.owner.t.query(api.typos.forBook, { bookId: w.bookId })).toBeNull();
  });

  test("shows the suggestion with its chapter and who left it; newest first; answered ones and plain notes are not in it", async () => {
    const w = await world();
    const first = await suggest(w, w.ada, w.mine, { comment: "ilk" });
    tick();
    const second = await suggest(w, w.bora, w.theirs, { quote: "açtı", suggestion: "açtı," });
    tick();
    const third = await suggest(w, w.ada, w.mine, { quote: "cümle", suggestion: "cümlesi" });
    await w.t.run((ctx) => ctx.db.insert("notes", { bookId: w.bookId, chapterId: w.mine, userId: w.beta.userId, quote: "x", before: "", body: "düz not", resolved: false, createdAt: 1 }));
    await w.owner.t.mutation(api.typos.decline, { noteId: first });

    const rows = await w.owner.t.query(api.typos.forBook, { bookId: w.bookId });
    expect(rows?.map((r) => r._id)).toEqual([third, second]);
    expect(rows?.[0]).toEqual({
      _id: third,
      chapterId: w.mine,
      chapterTitle: "Sahibin",
      quote: "cümle",
      suggestion: "cümlesi",
      comment: null,
      readerName: "ada",
      createdAt: expect.any(Number),
      canApply: true,
    });
    expect(rows?.[1]).toMatchObject({ chapterTitle: "Ortağın", readerName: "bora" });
  });

  test("canApply is true only on chapters the viewer wrote", async () => {
    const w = await world();
    await suggest(w, w.ada, w.mine);
    await suggest(w, w.ada, w.theirs);
    const flags = async (who: { t: World["owner"]["t"] }) =>
      Object.fromEntries((await who.t.query(api.typos.forBook, { bookId: w.bookId }))!.map((r) => [r.chapterTitle, r.canApply]));
    expect(await flags(w.owner)).toEqual({ Sahibin: true, Ortağın: false });
    expect(await flags(w.coauthor)).toEqual({ Sahibin: false, Ortağın: true });
  });

  test("a note whose chapter was deleted is left out", async () => {
    const w = await world();
    await suggest(w, w.ada, w.theirs);
    await w.t.run((ctx) => ctx.db.delete(w.theirs));
    expect(await w.owner.t.query(api.typos.forBook, { bookId: w.bookId })).toEqual([]);
  });

  test("the chapter's notes list shows a reader's suggestion to writers; group readers get nothing from it", async () => {
    const w = await world();
    const id = await suggest(w, w.ada, w.mine, { comment: "bak" });
    const seen = await w.owner.t.query(api.beta.forChapter, { chapterId: w.mine });
    expect(seen?.writer).toBe(true);
    expect(seen?.notes).toMatchObject([{ _id: id, suggestion: "Yanlış", body: "bak", name: "ada", mine: false, resolved: false }]);
    expect((await w.coauthor.t.query(api.beta.forChapter, { chapterId: w.mine }))?.notes).toHaveLength(1);
    // Group readers are not beta readers: neither their own nor another reader's suggestion comes back to them.
    expect(await w.ada.t.query(api.beta.forChapter, { chapterId: w.mine })).toBeNull();
    expect(await w.bora.t.query(api.beta.forChapter, { chapterId: w.mine })).toBeNull();
    // A beta reader sees their own notes only: not the suggestion of somebody else.
    expect((await w.beta.t.query(api.beta.forChapter, { chapterId: w.mine }))?.notes).toEqual([]);
  });

  test("the group page counts waiting suggestions on the sharer's own writing and drops them once answered", async () => {
    const w = await world();
    const id = await suggest(w, w.ada, w.mine);
    const count = async () => (await w.owner.t.query(api.groups.get, { groupId: w.groupId }))?.books[0].openSuggestions;
    expect(await count()).toBe(1);
    expect((await w.ada.t.query(api.groups.get, { groupId: w.groupId }))?.books[0].openSuggestions).toBeNull();
    await w.owner.t.mutation(api.typos.accept, { noteId: id });
    expect(await count()).toBe(0);
  });
});

describe("typos.accept", () => {
  test("replaces the quote in the stored chapter, keeps the old text in the history and marks the note accepted", async () => {
    const w = await world();
    const id = await suggest(w, w.ada, w.mine, { suggestion: "Yanlış yazım" });
    const before = await w.t.run((ctx) => ctx.db.get(w.mine));
    expect(await w.versions(w.mine)).toEqual([]);
    tick();
    expect(await w.owner.t.mutation(api.typos.accept, { noteId: id })).toBeNull();

    const after = (await w.t.run((ctx) => ctx.db.get(w.mine)))!;
    expect(textOf(after.content)).toBe("Selin kapıyı açtı. Yanlış yazım yazılmış bir cümle burada.");
    expect(after.words).toBe(wordsIn(after.content));
    expect(after.words).toBe((before?.words ?? 0) + 1);
    expect(after.searchText).toContain("Yanlış yazım");
    expect(after.updatedAt).toBeGreaterThan(before!.updatedAt ?? 0);
    const history = await w.versions(w.mine);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ content: before?.content, authorId: w.owner.userId, title: "Sahibin" });
    expect(await w.note(id)).toMatchObject({ resolved: true, outcome: "accepted" });
    // The other chapters of the writing are as they were.
    expect(await w.content(w.theirs)).toBe(TEXT);
  });

  test("replaces exactly one occurrence, and nothing else changes in the document", async () => {
    const w = await world();
    const content = doc("Bir hata var.", "Başka satır, aynı kalmalı.", "Son hata değil.");
    const chapterId = await w.chapter(w.owner.userId, "published", content, "Üç satır");
    const id = await suggest(w, w.ada, chapterId, { quote: "hata var", before: "Bir ", suggestion: "hata vardı" });
    await w.owner.t.mutation(api.typos.accept, { noteId: id });
    expect(await w.content(chapterId)).toBe("Bir hata vardı.\nBaşka satır, aynı kalmalı.\nSon hata değil.");
  });

  test("when the quote stands twice and the words before do not settle it, it is refused as ambiguous and nothing changes", async () => {
    const w = await world();
    const chapterId = await w.chapter(w.owner.userId, "published", doc("Gece kapı açıldı. Sonra kapı kapandı."));
    const id = await suggest(w, w.ada, chapterId, { quote: "kapı", before: "", suggestion: "kapıyı" });
    await expect(w.owner.t.mutation(api.typos.accept, { noteId: id })).rejects.toThrow("birden fazla yerde geçiyor");
    const stuck = await suggest(w, w.ada, chapterId, { quote: "kapı", before: "bambaşka sözler", suggestion: "kapıyı" });
    await expect(w.owner.t.mutation(api.typos.accept, { noteId: stuck })).rejects.toThrow("birden fazla yerde geçiyor");
    expect(await w.content(chapterId)).toBe("Gece kapı açıldı. Sonra kapı kapandı.");
    expect(await w.versions(chapterId)).toEqual([]);
    expect((await w.note(id)).resolved).toBe(false);
    // The writer can still turn it down.
    await w.owner.t.mutation(api.typos.decline, { noteId: id });
    expect(await w.note(id)).toMatchObject({ resolved: true, outcome: "declined" });
  });

  test("the words before pick the right place among several", async () => {
    const w = await world();
    const chapterId = await w.chapter(w.owner.userId, "published", doc("Gece kapı açıldı. Sonra kapı kapandı."));
    const id = await suggest(w, w.ada, chapterId, { quote: "kapı", before: "açıldı. Sonra ", suggestion: "kapıyı" });
    await w.owner.t.mutation(api.typos.accept, { noteId: id });
    expect(await w.content(chapterId)).toBe("Gece kapı açıldı. Sonra kapıyı kapandı.");
  });

  test("when the text changed and the quote is gone it is refused as missing, and the note stays open", async () => {
    const w = await world();
    const id = await suggest(w, w.ada, w.mine);
    await w.owner.t.mutation(api.chapters.update, { chapterId: w.mine, content: doc("Tamamen yeni bir metin.") });
    await expect(w.owner.t.mutation(api.typos.accept, { noteId: id })).rejects.toThrow("artık bulunamadı");
    expect(await w.content(w.mine)).toBe("Tamamen yeni bir metin.");
    expect((await w.note(id)).resolved).toBe(false);
  });

  test("only the chapter's author applies it: not the owner of a co-author's chapter, not a co-author on the owner's, not readers", async () => {
    const w = await world();
    const onTheirs = await suggest(w, w.ada, w.theirs);
    const onMine = await suggest(w, w.ada, w.mine);
    await expect(w.owner.t.mutation(api.typos.accept, { noteId: onTheirs })).rejects.toThrow("Bu bölümün metnini yalnızca yazarı değiştirebilir.");
    await expect(w.coauthor.t.mutation(api.typos.accept, { noteId: onMine })).rejects.toThrow("Bu bölümün metnini yalnızca yazarı değiştirebilir.");
    for (const who of [w.ada, w.bora, w.pending, w.beta, w.stranger]) {
      await expect(who.t.mutation(api.typos.accept, { noteId: onMine })).rejects.toThrow("Önerileri yalnızca yazarlar yanıtlar.");
    }
    await expect(w.t.mutation(api.typos.accept, { noteId: onMine })).rejects.toThrow("Giriş yapmalısın.");
    expect(await w.content(w.mine)).toBe(TEXT);
    expect(await w.content(w.theirs)).toBe(TEXT);
    expect((await w.notes()).every((n) => !n.resolved && n.outcome === undefined)).toBe(true);
    // The author of the chapter may, though they are not the owner.
    await w.coauthor.t.mutation(api.typos.accept, { noteId: onTheirs });
    expect(await w.content(w.theirs)).toContain("Yanlış yazılmış");
  });

  test("an answered suggestion, a plain note and a note that is gone cannot be accepted", async () => {
    const w = await world();
    const id = await suggest(w, w.ada, w.mine);
    await w.owner.t.mutation(api.typos.accept, { noteId: id });
    await expect(w.owner.t.mutation(api.typos.accept, { noteId: id })).rejects.toThrow("Bu öneri zaten yanıtlandı.");

    const plain = await w.t.run((ctx) => ctx.db.insert("notes", { bookId: w.bookId, chapterId: w.mine, userId: w.beta.userId, quote: "kapıyı", before: "", body: "düz", resolved: false, createdAt: 1 }));
    await expect(w.owner.t.mutation(api.typos.accept, { noteId: plain })).rejects.toThrow("Bu öneri bulunamadı.");
    await expect(w.owner.t.mutation(api.typos.decline, { noteId: plain })).rejects.toThrow("Bu öneri bulunamadı.");
    await w.t.run((ctx) => ctx.db.delete(plain));
    await expect(w.owner.t.mutation(api.typos.accept, { noteId: plain })).rejects.toThrow("Bu öneri bulunamadı.");
    expect(await w.versions(w.mine)).toHaveLength(1);
  });
});

describe("typos.decline, mark seen, withdraw", () => {
  test("any writer of the chapter turns a suggestion down; the text stays and the outcome is recorded", async () => {
    const w = await world();
    const a = await suggest(w, w.ada, w.mine);
    const b = await suggest(w, w.ada, w.theirs);
    await w.owner.t.mutation(api.typos.decline, { noteId: a });
    // A co-author may decline too, and the owner may on a chapter that is not theirs.
    await w.coauthor.t.mutation(api.typos.decline, { noteId: b });
    expect(await w.note(a)).toMatchObject({ resolved: true, outcome: "declined" });
    expect(await w.note(b)).toMatchObject({ resolved: true, outcome: "declined" });
    expect(await w.content(w.mine)).toBe(TEXT);
    expect(await w.content(w.theirs)).toBe(TEXT);
    expect(await w.versions(w.mine)).toEqual([]);
    expect(await w.owner.t.query(api.typos.forBook, { bookId: w.bookId })).toEqual([]);
    await expect(w.owner.t.mutation(api.typos.decline, { noteId: a })).rejects.toThrow("Bu öneri zaten yanıtlandı.");
  });

  test("a reader, a beta reader and a stranger cannot decline", async () => {
    const w = await world();
    const id = await suggest(w, w.ada, w.mine);
    for (const who of [w.ada, w.bora, w.beta, w.stranger]) {
      await expect(who.t.mutation(api.typos.decline, { noteId: id })).rejects.toThrow("Önerileri yalnızca yazarlar yanıtlar.");
    }
    await expect(w.t.mutation(api.typos.decline, { noteId: id })).rejects.toThrow("Giriş yapmalısın.");
    expect((await w.note(id)).resolved).toBe(false);
  });

  test("'mark seen' answers without an outcome; reopening clears whatever outcome there was", async () => {
    const w = await world();
    const id = await suggest(w, w.ada, w.mine);
    await w.owner.t.mutation(api.beta.resolveNote, { noteId: id, resolved: true });
    expect(await w.note(id)).toMatchObject({ resolved: true });
    expect((await w.note(id)).outcome).toBeUndefined();
    expect(await w.owner.t.query(api.typos.forBook, { bookId: w.bookId })).toEqual([]);
    await expect(w.owner.t.mutation(api.typos.accept, { noteId: id })).rejects.toThrow("Bu öneri zaten yanıtlandı.");

    await w.owner.t.mutation(api.beta.resolveNote, { noteId: id, resolved: false });
    expect(await w.owner.t.query(api.typos.forBook, { bookId: w.bookId })).toHaveLength(1);
    await w.owner.t.mutation(api.typos.decline, { noteId: id });
    expect((await w.note(id)).outcome).toBe("declined");
    await w.owner.t.mutation(api.beta.resolveNote, { noteId: id, resolved: false });
    expect(await w.note(id)).toMatchObject({ resolved: false });
    expect((await w.note(id)).outcome).toBeUndefined();
    // Open again, it can be taken after all.
    await w.owner.t.mutation(api.typos.accept, { noteId: id });
    expect(await w.note(id)).toMatchObject({ resolved: true, outcome: "accepted" });
    expect(await w.content(w.mine)).toContain("Yanlış yazılmış");
  });

  test("a reader withdraws their own suggestion; another reader cannot, the writers can", async () => {
    const w = await world();
    const mine = await suggest(w, w.ada, w.mine);
    await expect(w.bora.t.mutation(api.beta.removeNote, { noteId: mine })).rejects.toThrow("Bu notu silemezsin.");
    await expect(w.stranger.t.mutation(api.beta.removeNote, { noteId: mine })).rejects.toThrow("Bu notu silemezsin.");
    expect(await w.notes()).toHaveLength(1);
    await w.ada.t.mutation(api.beta.removeNote, { noteId: mine });
    expect(await w.notes()).toEqual([]);
    expect(await w.owner.t.query(api.typos.forBook, { bookId: w.bookId })).toEqual([]);

    const again = await suggest(w, w.ada, w.mine);
    await w.owner.t.mutation(api.beta.removeNote, { noteId: again });
    expect(await w.notes()).toEqual([]);
  });

  test("a withdrawn suggestion can no longer be accepted", async () => {
    const w = await world();
    const id = await suggest(w, w.ada, w.mine);
    await w.ada.t.mutation(api.beta.removeNote, { noteId: id });
    await expect(w.owner.t.mutation(api.typos.accept, { noteId: id })).rejects.toThrow("Bu öneri bulunamadı.");
  });
});
