/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

type Run = string | { text: string; marks?: { type: string }[] };
const para = (...runs: Run[]) => ({
  type: "paragraph",
  content: runs.map((r) => (typeof r === "string" ? { type: "text", text: r } : { type: "text", ...r })),
});
const docOf = (...blocks: object[]) => JSON.stringify({ type: "doc", content: blocks });
const doc = (...paras: string[]) => docOf(...paras.map((p) => para(p)));

const opts = (find: string, extra: Partial<{ replace: string; matchCase: boolean; wholeWord: boolean }> = {}) => ({
  find,
  replace: extra.replace ?? "X",
  matchCase: extra.matchCase ?? false,
  wholeWord: extra.wholeWord ?? false,
});

const view = (find: string, extra: Partial<{ matchCase: boolean; wholeWord: boolean }> = {}) => ({
  find,
  matchCase: extra.matchCase ?? false,
  wholeWord: extra.wholeWord ?? false,
});

async function setup() {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const coauthor = await signInAsNewUser(t, authApi);
  const beta = await signInAsNewUser(t, authApi);
  const stranger = await signInAsNewUser(t, authApi);
  const bookId = await t.run((ctx) =>
    ctx.db.insert("books", { title: "Kuzey", ownerId: owner.userId, visibility: "public", likeCount: 0, shareCount: 0, createdAt: 1, wordCount: 0, chapterCount: 0 }),
  );
  await t.run(async (ctx) => {
    await ctx.db.insert("bookMembers", { bookId, userId: coauthor.userId, addedAt: 1 });
    await ctx.db.insert("betaReaders", { bookId, userId: beta.userId, addedAt: 1 });
  });
  const add = (content: string, extra: Partial<{ by: Id<"users">; status: "draft" | "published"; title: string }> = {}) =>
    t.run((ctx) =>
      ctx.db.insert("chapters", {
        bookId,
        authorId: extra.by ?? owner.userId,
        title: extra.title ?? "Bölüm",
        content,
        order: 0,
        isCanonical: true,
        status: extra.status ?? "published",
        updatedAt: 1,
        likeCount: 0,
        shareCount: 0,
        createdAt: 1,
      }),
    );
  const content = async (id: Id<"chapters">) => (await t.run((ctx) => ctx.db.get(id)))!.content;
  const texts = async (id: Id<"chapters">) => {
    const out: string[] = [];
    const walk = (n: { type?: string; text?: string; content?: unknown[] }) => {
      if (n.type === "text") out.push(n.text ?? "");
      (n.content as (typeof n)[] | undefined)?.forEach(walk);
    };
    walk(JSON.parse(await content(id)));
    return out;
  };
  return { t, authApi, owner, coauthor, beta, stranger, bookId, add, content, texts };
}

describe("matching", () => {
  test("case is ignored unless asked for", async () => {
    const w = await setup();
    const id = await w.add(doc("Selin selin SELİN SELIN"));
    expect((await w.owner.t.query(api.replace.preview, { bookId: w.bookId, ...view("selin") }))?.total).toBe(3);
    expect((await w.owner.t.query(api.replace.preview, { bookId: w.bookId, ...view("selin", { matchCase: true }) }))?.total).toBe(1);
    await w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("selin", { matchCase: true, replace: "Y" }) });
    expect(await w.texts(id)).toEqual(["Selin Y SELİN SELIN"]);
  });

  test.each([
    ["a.b", "a.b axb a-b", 1],
    ["(1+1)", "(1+1) 11 2", 1],
    ["[x]", "[x] x", 1],
    ["^$", "^$ a", 1],
    ["a|b", "a|b a b", 1],
    ["\\d", "\\d 5", 1],
    ["a*", "a* aaa", 1],
    ["?", "ne? ne", 1],
    ["{2}", "x{2} xx", 1],
    ["$", "5$ 5", 1],
    [".", "a.b.c", 2],
  ])("the search text %j is literal, never a pattern", async (find, text, expected) => {
    const w = await setup();
    await w.add(doc(text));
    expect((await w.owner.t.query(api.replace.preview, { bookId: w.bookId, ...view(find) }))?.total).toBe(expected);
    const applied = await w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts(find) });
    expect(applied.replacements).toBe(expected);
  });

  test("the replacement is literal too: $&, $1 and $$ stay as typed", async () => {
    const w = await setup();
    const id = await w.add(doc("Selin geldi."));
    await w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("Selin", { replace: "$& $1 $$ \\n" }) });
    expect(await w.texts(id)).toEqual(["$& $1 $$ \\n geldi."]);
  });

  test("whole words: neighbours that are letters (Turkish ones too), digits or underscores block a match; punctuation does not", async () => {
    const w = await setup();
    const id = await w.add(doc("şeker, ŞEKER; (şeker) şekerli çokşeker şeker2 _şeker şeker_ şeker'in şeker-i"));
    const preview = await w.owner.t.query(api.replace.preview, { bookId: w.bookId, ...view("şeker", { wholeWord: true }) });
    expect(preview?.total).toBe(5);
    await w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("şeker", { wholeWord: true, replace: "tuz" }) });
    expect(await w.texts(id)).toEqual(["tuz, tuz; (tuz) şekerli çokşeker şeker2 _şeker şeker_ tuz'in tuz-i"]);
  });

  test("without whole words a part of a word matches", async () => {
    const w = await setup();
    const id = await w.add(doc("Selinay"));
    await w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("selin", { replace: "Selen" }) });
    expect(await w.texts(id)).toEqual(["Selenay"]);
  });

  test("a match across two runs of text (a word split by bold) is not found, within a run it is", async () => {
    const w = await setup();
    const id = await w.add(docOf(para("Se", { text: "lin", marks: [{ type: "bold" }] }, " ve Selin")));
    const out = await w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("Selin", { replace: "Selen" }) });
    expect(out.replacements).toBe(1);
    expect(await w.texts(id)).toEqual(["Se", "lin", " ve Selen"]);
  });

  test("only text changes: marks, structure and attributes survive, nested blocks are reached", async () => {
    const w = await setup();
    const original = docOf(
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Selin başlık", marks: [{ type: "italic" }] }] },
      { type: "bulletList", content: [{ type: "listItem", content: [para("madde Selin")] }] },
      { type: "paragraph", attrs: { textAlign: "center" }, content: [{ type: "text", text: "x" }, { type: "hardBreak" }, { type: "text", text: "Selin" }] },
    );
    const id = await w.add(original);
    await w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("Selin", { replace: "Selen" }) });
    expect(JSON.parse(await w.content(id))).toEqual(JSON.parse(original.replaceAll("Selin", "Selen")));
  });

  test("replacing with nothing leaves no empty text node behind", async () => {
    const w = await setup();
    const id = await w.add(docOf(para("Selin"), para("a ", { text: "Selin", marks: [{ type: "bold" }] }, " b")));
    const out = await w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("Selin", { replace: "" }) });
    expect(out.replacements).toBe(2);
    const texts = await w.texts(id);
    expect(texts).not.toContain("");
    expect(texts).toEqual(["a ", " b"]);
  });

  test("a chapter whose text is not valid JSON is passed over without harm", async () => {
    const w = await setup();
    const broken = await w.add("<p>Selin</p>");
    const fine = await w.add(doc("Selin"));
    expect((await w.owner.t.query(api.replace.preview, { bookId: w.bookId, ...view("Selin") }))?.total).toBe(1);
    const out = await w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("Selin") });
    expect(out).toEqual({ changedChapters: 1, replacements: 1, more: false });
    expect(await w.content(broken)).toBe("<p>Selin</p>");
    expect(await w.texts(fine)).toEqual(["X"]);
  });
});

describe("preview", () => {
  test("counts everything, shows at most three snippets with up to forty characters around each", async () => {
    const w = await setup();
    const filler = "k".repeat(60);
    const id = await w.add(doc(`${filler} Selin ${filler}`, "Selin Selin Selin"));
    const preview = await w.owner.t.query(api.replace.preview, { bookId: w.bookId, ...view("selin") });
    expect(preview?.total).toBe(4);
    const [row] = preview!.chapters;
    expect(row).toMatchObject({ _id: id, title: "Bölüm", status: "published", count: 4 });
    expect(row.snippets).toHaveLength(3);
    expect(row.snippets[0].match).toBe("Selin");
    expect(row.snippets[0].before).toBe("k".repeat(39) + " ");
    expect(row.snippets[0].after).toBe(" " + "k".repeat(39));
    expect(row.snippets[1]).toEqual({ before: "", match: "Selin", after: " Selin Selin" });
  });

  test("it changes nothing", async () => {
    const w = await setup();
    const id = await w.add(doc("Selin"));
    const before = await w.t.run((ctx) => ctx.db.get(id));
    await w.owner.t.query(api.replace.preview, { bookId: w.bookId, ...view("Selin") });
    expect(await w.t.run((ctx) => ctx.db.get(id))).toEqual(before);
    expect(await w.t.run((ctx) => ctx.db.query("chapterVersions").collect())).toEqual([]);
  });

  test("chapters without a match are not listed, drafts of the writer are", async () => {
    const w = await setup();
    await w.add(doc("başka"));
    const draft = await w.add(doc("Selin"), { status: "draft" });
    const preview = await w.owner.t.query(api.replace.preview, { bookId: w.bookId, ...view("Selin") });
    expect(preview?.chapters.map((c) => [c._id, c.status])).toEqual([[draft, "draft"]]);
  });

  test("a blank search finds nothing", async () => {
    const w = await setup();
    await w.add(doc("a b c"));
    expect(await w.owner.t.query(api.replace.preview, { bookId: w.bookId, ...view("   ") })).toEqual({ chapters: [], total: 0, othersCount: 0 });
    expect(await w.owner.t.query(api.replace.preview, { bookId: w.bookId, ...view("") })).toEqual({ chapters: [], total: 0, othersCount: 0 });
  });
});

describe("who may replace", () => {
  test("the owner changes their own chapters, whatever their status", async () => {
    const w = await setup();
    const published = await w.add(doc("Selin"));
    const draft = await w.add(doc("Selin"), { status: "draft" });
    const out = await w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("Selin") });
    expect(out).toEqual({ changedChapters: 2, replacements: 2, more: false });
    expect(await w.texts(published)).toEqual(["X"]);
    expect(await w.texts(draft)).toEqual(["X"]);
    expect((await w.t.run((ctx) => ctx.db.get(draft)))?.status).toBe("draft");
  });

  test("a co-author works on their own chapters only; each side leaves the other's alone", async () => {
    const w = await setup();
    const mine = await w.add(doc("Selin"));
    const theirs = await w.add(doc("Selin Selin"), { by: w.coauthor.userId });
    const seen = await w.coauthor.t.query(api.replace.preview, { bookId: w.bookId, ...view("Selin") });
    expect(seen).toMatchObject({ total: 2, othersCount: 1 });
    expect(seen?.chapters.map((c) => c._id)).toEqual([theirs]);

    expect(await w.coauthor.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("Selin") })).toEqual({ changedChapters: 1, replacements: 2, more: false });
    expect(await w.texts(mine)).toEqual(["Selin"]);
    expect(await w.texts(theirs)).toEqual(["X X"]);

    expect(await w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("X", { replace: "Y" }) })).toEqual({ changedChapters: 0, replacements: 0, more: false });
    expect(await w.texts(theirs)).toEqual(["X X"]);
  });

  test.each(["beta", "stranger"] as const)("a %s can neither look nor change", async (who) => {
    const w = await setup();
    const id = await w.add(doc("Selin"));
    const viewer = w[who].t;
    expect(await viewer.query(api.replace.preview, { bookId: w.bookId, ...view("Selin") })).toBeNull();
    await expect(viewer.mutation(api.replace.apply, { bookId: w.bookId, ...opts("Selin") })).rejects.toThrow();
    expect(await w.texts(id)).toEqual(["Selin"]);
  });

  test("a stranger who owns chapters in the book, as a branch writer, still cannot touch the book", async () => {
    const w = await setup();
    const branch = await w.add(doc("Selin"), { by: w.stranger.userId });
    expect(await w.stranger.t.query(api.replace.preview, { bookId: w.bookId, ...view("Selin") })).toBeNull();
    await expect(w.stranger.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("Selin") })).rejects.toThrow();
    expect(await w.texts(branch)).toEqual(["Selin"]);
  });

  test("a visitor can neither look nor change", async () => {
    const w = await setup();
    await w.add(doc("Selin"));
    expect(await w.t.query(api.replace.preview, { bookId: w.bookId, ...view("Selin") })).toBeNull();
    await expect(w.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("Selin") })).rejects.toThrow();
  });

  test("a removed book is refused, not an empty success", async () => {
    const w = await setup();
    await w.t.run((ctx) => ctx.db.delete(w.bookId));
    expect(await w.owner.t.query(api.replace.preview, { bookId: w.bookId, ...view("a") })).toBeNull();
    await expect(w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("a") })).rejects.toThrow();
  });

  test("a book in the trash may still be fixed by its owner but not by a co-author", async () => {
    const w = await setup();
    const mine = await w.add(doc("Selin"));
    const theirs = await w.add(doc("Selin"), { by: w.coauthor.userId });
    await w.t.run((ctx) => ctx.db.patch(w.bookId, { trashedAt: 5, trashedVisibility: "public" }));
    expect(await w.coauthor.t.query(api.replace.preview, { bookId: w.bookId, ...view("Selin") })).toBeNull();
    await expect(w.coauthor.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("Selin") })).rejects.toThrow();
    expect(await w.texts(theirs)).toEqual(["Selin"]);
    expect((await w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("Selin") })).changedChapters).toBe(1);
    expect(await w.texts(mine)).toEqual(["X"]);
  });

  test("a writer's chapters in another book are not touched", async () => {
    const w = await setup();
    const elsewhere = await w.t.run((ctx) =>
      ctx.db.insert("books", { title: "Öteki", ownerId: w.owner.userId, visibility: "private", likeCount: 0, shareCount: 0, createdAt: 1 }),
    );
    const other = await w.t.run((ctx) =>
      ctx.db.insert("chapters", {
        bookId: elsewhere, authorId: w.owner.userId, title: "x", content: doc("Selin"), order: 0, isCanonical: true,
        status: "published", updatedAt: 1, likeCount: 0, shareCount: 0, createdAt: 1,
      }),
    );
    await w.add(doc("Selin"));
    await w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("Selin") });
    expect(await w.texts(other)).toEqual(["Selin"]);
  });
});

describe("what a replacement leaves behind", () => {
  test("the old text goes into the history, the new text is searchable, and the counters follow", async () => {
    const w = await setup();
    const id = await w.add(doc("Selin kapıyı açtı"));
    await w.t.run((ctx) => ctx.db.patch(w.bookId, { wordCount: 3, chapterCount: 1 }));
    await w.t.run((ctx) => ctx.db.patch(id, { words: 3 }));
    await w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("Selin", { replace: "Prenses Selen Hanım" }) });

    const after = await w.t.run(async (ctx) => ({
      chapter: await ctx.db.get(id),
      book: await ctx.db.get(w.bookId),
      versions: await ctx.db.query("chapterVersions").collect(),
      activity: await ctx.db.query("dailyActivity").collect(),
    }));
    expect(after.versions).toHaveLength(1);
    expect(after.versions[0]).toMatchObject({ chapterId: id, authorId: w.owner.userId, words: 3 });
    expect(after.versions[0].content).toContain("Selin kapıyı açtı");
    expect(after.chapter).toMatchObject({ words: 5, searchText: "Prenses Selen Hanım kapıyı açtı" });
    expect(after.chapter!.updatedAt).toBeGreaterThan(1);
    expect(after.book?.wordCount).toBe(5);
    expect(after.activity.map((d) => [d.userId, d.wordsWritten])).toEqual([[w.owner.userId, 2]]);
  });

  test("an untouched chapter gets no history entry and no new timestamp", async () => {
    const w = await setup();
    const touched = await w.add(doc("Selin"));
    const idle = await w.add(doc("başka bir şey"));
    await w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("Selin") });
    const versions = await w.t.run((ctx) => ctx.db.query("chapterVersions").collect());
    expect(versions.map((v) => v.chapterId)).toEqual([touched]);
    expect((await w.t.run((ctx) => ctx.db.get(idle)))?.updatedAt).toBe(1);
  });

  test("another's change moves their words, not the owner's desk", async () => {
    const w = await setup();
    await w.add(doc("Selin"), { by: w.coauthor.userId });
    await w.t.run((ctx) => ctx.db.patch(w.bookId, { wordCount: 10 }));
    await w.coauthor.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("Selin", { replace: "bir iki üç" }) });
    expect((await w.t.run((ctx) => ctx.db.get(w.bookId)))?.wordCount).toBe(10);
    const activity = await w.t.run((ctx) => ctx.db.query("dailyActivity").collect());
    expect(activity.map((d) => [d.userId, d.wordsWritten])).toEqual([[w.coauthor.userId, 2]]);
  });

  test("a replacement that changes no word count writes no goal activity", async () => {
    const w = await setup();
    await w.add(doc("Selin"));
    await w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("Selin", { replace: "Selen" }) });
    expect(await w.t.run((ctx) => ctx.db.query("dailyActivity").collect())).toEqual([]);
  });

  test("a search that finds nothing is a no-op", async () => {
    const w = await setup();
    const id = await w.add(doc("Selin"));
    const before = await w.t.run((ctx) => ctx.db.get(id));
    expect(await w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("Yok") })).toEqual({ changedChapters: 0, replacements: 0, more: false });
    expect(await w.t.run((ctx) => ctx.db.get(id))).toEqual(before);
    expect(await w.t.run((ctx) => ctx.db.query("chapterVersions").collect())).toEqual([]);
  });

  test("running it again after it is done changes nothing more", async () => {
    const w = await setup();
    const id = await w.add(doc("Selin ve Selin"));
    expect(await w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("Selin", { replace: "Selen" }) })).toMatchObject({ replacements: 2 });
    const once = await w.content(id);
    expect(await w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("Selin", { replace: "Selen" }) })).toEqual({ changedChapters: 0, replacements: 0, more: false });
    expect(await w.content(id)).toBe(once);
    expect(await w.t.run((ctx) => ctx.db.query("chapterVersions").collect())).toHaveLength(1);
  });

  test("it works on chapters only: documents of a project keep their text", async () => {
    const w = await setup();
    await w.add(doc("Selin"));
    const item = await w.t.run((ctx) =>
      ctx.db.insert("projectItems", { bookId: w.bookId, type: "doc", title: "Selin", content: doc("Selin"), order: 0, words: 1, createdAt: 1, updatedAt: 1 }),
    );
    await w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("Selin") });
    expect(await w.t.run((ctx) => ctx.db.get(item))).toMatchObject({ title: "Selin", content: doc("Selin") });
  });
});

describe("limits", () => {
  test("search and replacement text may be 500 characters, not 501", async () => {
    const w = await setup();
    await w.add(doc("a"));
    await expect(w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("a", { replace: "b".repeat(500) }) })).resolves.toMatchObject({ replacements: 1 });
    await expect(w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("a", { replace: "b".repeat(501) }) })).rejects.toThrow();
    await expect(w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("b".repeat(501)) })).rejects.toThrow();
    await expect(w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("z".repeat(500), { replace: "c" }) })).resolves.toMatchObject({ replacements: 0 });
  });

  test("a blank search is refused", async () => {
    const w = await setup();
    const id = await w.add(doc("a b"));
    for (const find of ["", "   ", "\n\t"]) {
      await expect(w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts(find) })).rejects.toThrow();
    }
    expect(await w.texts(id)).toEqual(["a b"]);
  });

  test("a search with spaces at its ends is taken as typed", async () => {
    const w = await setup();
    const id = await w.add(doc("a b c"));
    await w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts(" b ", { replace: "-" }) });
    expect(await w.texts(id)).toEqual(["a-c"]);
  });

  test("a change that would make a chapter too long is refused whole, other chapters of the call included", async () => {
    const w = await setup();
    const small = await w.add(doc("x"));
    const big = await w.add(doc("x".repeat(3000)));
    await expect(w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("x", { replace: "y".repeat(500) }) })).rejects.toThrow();
    expect(await w.texts(small)).toEqual(["x"]);
    expect(await w.texts(big)).toEqual(["x".repeat(3000)]);
    expect(await w.t.run((ctx) => ctx.db.query("chapterVersions").collect())).toEqual([]);
  });

  test("forty chapters per call; the rest are met by calling again, and each is changed once", async () => {
    const w = await setup();
    const ids: Id<"chapters">[] = [];
    for (let i = 0; i < 45; i++) {
      ids.push(await w.add(doc(`x ${i}`)));
      if (i % 10 === 0) await w.add(doc("hiçbiri"));
    }
    const first = await w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("x", { replace: "y" }) });
    expect(first).toEqual({ changedChapters: 40, replacements: 40, more: true });
    const second = await w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("x", { replace: "y" }) });
    expect(second).toEqual({ changedChapters: 5, replacements: 5, more: false });
    expect(await w.owner.t.mutation(api.replace.apply, { bookId: w.bookId, ...opts("x", { replace: "y" }) })).toEqual({ changedChapters: 0, replacements: 0, more: false });
    for (const id of ids) expect((await w.texts(id))[0]).toMatch(/^y \d+$/u);
    expect(await w.t.run((ctx) => ctx.db.query("chapterVersions").collect())).toHaveLength(45);
  });
});
