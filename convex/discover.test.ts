/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import type { FunctionReturnType } from "convex/server";
import type { TestConvexForDataModel } from "convex-test";
import type { DataModel, Id } from "./_generated/dataModel";
import type { Genre, WritingKind } from "./writingKinds";
import { bumpPopularity, RECOMPUTE_INTERVAL_MS } from "./popularity";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

const DAY = 86_400_000;

// A frozen clock the tests move by hand: the "new" order, the once-a-minute
// guard and the week-long fade of "rising" all depend on it.
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

type Sort = "new" | "popular" | "rising" | "complete";
type Person = { userId: Id<"users">; t: TestConvexForDataModel<DataModel> };
type Listing = FunctionReturnType<typeof api.books.listPublic>;
type NewBook = { kind?: WritingKind; genre?: Genre; status?: "ongoing" | "complete"; visibility?: "public" | "private" };
type PageArgs = { sort?: Sort; kind?: WritingKind; genre?: Genre; numItems?: number; cursor?: string | null };

async function world() {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const stranger = await signInAsNewUser(t, authApi);
  await t.run((ctx) => ctx.runMutation(components.authUsername.public.setUsername, { userId: owner.userId, username: "yazar" }));
  const chapters = new Map<Id<"books">, Id<"chapters">>();

  async function create(title: string, extra: NewBook = {}) {
    // Far enough apart for "newest first" to have an order to show and for
    // the bucket of new writings to refill.
    vi.advanceTimersByTime(6 * 60_000);
    const bookId = await owner.t.mutation(api.books.create, {
      title,
      visibility: extra.visibility ?? "public",
      kind: extra.kind,
    });
    if (extra.genre !== undefined || extra.status !== undefined) {
      await owner.t.mutation(api.books.update, { bookId, genre: extra.genre, status: extra.status });
    }
    return bookId;
  }
  const fan = () => signInAsNewUser(t, authApi);
  // Each activity comes a minute after the last, so each one moves the ranking;
  // the guard test makes its calls itself.
  const like = async (who: Person, bookId: Id<"books">) => {
    vi.advanceTimersByTime(RECOMPUTE_INTERVAL_MS + 1);
    await who.t.mutation(api.social.toggleLike, { targetType: "book", targetId: bookId });
  };
  const comment = async (who: Person, bookId: Id<"books">) => {
    vi.advanceTimersByTime(RECOMPUTE_INTERVAL_MS + 1);
    return await who.t.mutation(api.social.addComment, { targetType: "book", targetId: bookId, content: "Güzel." });
  };
  const read = async (who: Person, bookId: Id<"books">) => {
    let chapterId = chapters.get(bookId);
    if (chapterId === undefined) {
      chapterId = await owner.t.mutation(api.chapters.create, { bookId, title: "Bir", content: "{}", status: "published" });
      chapters.set(bookId, chapterId);
    }
    vi.advanceTimersByTime(RECOMPUTE_INTERVAL_MS + 1);
    await who.t.mutation(api.reading.markChapterRead, { chapterId });
  };
  const row = (bookId: Id<"books">) => t.run((ctx) => ctx.db.get(bookId));
  const page = (args: PageArgs = {}) =>
    t.query(api.books.listPublic, {
      paginationOpts: { numItems: args.numItems ?? 50, cursor: args.cursor ?? null },
      sort: args.sort,
      kind: args.kind,
      genre: args.genre,
    });
  const titles = async (args: PageArgs = {}) => (await page(args)).page.map((b) => b.title);
  const makeClassic = (bookId: Id<"books">) =>
    t.run((ctx) => ctx.db.patch(bookId, { classic: { author: "Y", source: "wikisource", sourceUrl: "https://x", license: "PD" } }));
  return { t, authApi, owner, stranger, create, fan, like, comment, read, row, page, titles, makeClassic };
}

describe("a writing's status", () => {
  test("is ongoing until the owner marks it complete, and back again", async () => {
    const w = await world();
    const bookId = await w.create("Roman");
    expect((await w.owner.t.query(api.books.get, { bookId }))?.status).toBeUndefined();

    await w.owner.t.mutation(api.books.update, { bookId, status: "complete" });
    expect((await w.stranger.t.query(api.books.get, { bookId }))?.status).toBe("complete");
    expect((await w.owner.t.query(api.books.listMine, {})).find((b) => b._id === bookId)?.status).toBe("complete");

    await w.owner.t.mutation(api.books.update, { bookId, status: "ongoing" });
    expect((await w.owner.t.query(api.books.get, { bookId }))?.status).toBe("ongoing");
    expect(await w.titles({ sort: "complete" })).toEqual([]);
  });

  test("only the owner can change it, and only to a known value", async () => {
    const w = await world();
    const bookId = await w.create("Roman");
    await expect(w.stranger.t.mutation(api.books.update, { bookId, status: "complete" })).rejects.toThrow();
    // @ts-expect-error not a status
    await expect(w.owner.t.mutation(api.books.update, { bookId, status: "finished" })).rejects.toThrow();
    expect((await w.row(bookId))?.status).toBeUndefined();
  });

  test("changing it leaves the other settings alone and notifies no one", async () => {
    const w = await world();
    const bookId = await w.create("Roman", { genre: "fantasy" });
    const follower = await w.fan();
    await follower.t.mutation(api.follows.toggle, { userId: w.owner.userId });
    await w.owner.t.mutation(api.books.update, { bookId, status: "complete" });
    const book = await w.owner.t.query(api.books.get, { bookId });
    expect(book).toMatchObject({ title: "Roman", genre: "fantasy", status: "complete", visibility: "public" });
    expect(await follower.t.query(api.notifications.list, {})).toEqual([]);
  });
});

describe("Discover's rules for what is listed", () => {
  test("newest first, with the writer's username, and never private, trashed or classic writings", async () => {
    const w = await world();
    await w.create("Eski");
    const secret = await w.create("Gizli", { visibility: "private" });
    const trashed = await w.create("Çöpte");
    const classic = await w.create("Klasik");
    await w.makeClassic(classic);
    await w.create("Yeni");
    await w.owner.t.mutation(api.books.remove, { bookId: trashed });

    const everything = await w.page();
    expect(everything.page.map((b) => b.title)).toEqual(["Yeni", "Eski"]);
    expect(everything.page.every((b) => b.author === "yazar")).toBe(true);
    expect(everything.page.map((b) => b._id)).not.toContain(secret);

    // A trashed writing that comes back is listed again.
    await w.owner.t.mutation(api.books.restore, { bookId: trashed });
    expect(await w.titles()).toEqual(["Yeni", "Çöpte", "Eski"]);
  });

  test("none of it leaks the ranking bookkeeping or the beta secret", async () => {
    const w = await world();
    const bookId = await w.create("Roman");
    await w.like(await w.fan(), bookId);
    const [shown] = (await w.page()).page;
    expect(shown).toMatchObject({ _id: bookId, likeCount: 1 });
    for (const field of ["popScore", "trendScore", "lastPopAt", "betaToken"]) expect(shown).not.toHaveProperty(field);
  });

  test("a signed-out visitor sees the same lists", async () => {
    const w = await world();
    await w.create("Roman", { status: "complete" });
    expect(await w.titles({ sort: "complete" })).toEqual(["Roman"]);
    expect(await w.titles({ sort: "popular" })).toEqual(["Roman"]);
  });

  test("pages follow one another without repeating or skipping, classics in between included", async () => {
    const w = await world();
    const ids: Id<"books">[] = [];
    for (let i = 0; i < 7; i++) ids.push(await w.create(`Kitap ${i}`));
    await w.makeClassic(ids[3]);
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let guard = 0; guard < 10; guard++) {
      const result: Listing = await w.page({ numItems: 2, cursor });
      seen.push(...result.page.map((b) => b.title));
      if (result.isDone) break;
      cursor = result.continueCursor;
    }
    expect(seen).toEqual(["Kitap 6", "Kitap 5", "Kitap 4", "Kitap 2", "Kitap 1", "Kitap 0"]);
  });
});

describe("filters", () => {
  async function shelf() {
    const w = await world();
    await w.create("Fantastik roman", { kind: "book", genre: "fantasy", status: "complete" });
    await w.create("Fantastik öykü", { kind: "story", genre: "fantasy" });
    await w.create("Romantik roman", { kind: "book", genre: "romance" });
    await w.create("Şiir", { kind: "poetry" });
    // Everything has been read or liked once, so the rankings list it all.
    for (const book of (await w.page()).page) await w.like(await w.fan(), book._id);
    return w;
  }

  test.each<[Sort | undefined]>([[undefined], ["new"], ["popular"], ["rising"], ["complete"]])(
    "kind and genre narrow the %s list, alone and together",
    async (sort) => {
      const w = await shelf();
      const only = (names: string[]) => (sort === "complete" ? names.filter((n) => n === "Fantastik roman") : names);
      expect((await w.titles({ sort, kind: "book" })).sort()).toEqual(only(["Fantastik roman", "Romantik roman"]).sort());
      expect((await w.titles({ sort, genre: "fantasy" })).sort()).toEqual(only(["Fantastik roman", "Fantastik öykü"]).sort());
      expect(await w.titles({ sort, kind: "book", genre: "fantasy" })).toEqual(["Fantastik roman"]);
      expect(await w.titles({ sort, kind: "poetry", genre: "fantasy" })).toEqual([]);
      expect(await w.titles({ sort, kind: "diary" })).toEqual([]);
    },
  );

  test("a filter that most rows miss still finds its rows, page by page", async () => {
    const w = await world();
    const target = await w.create("Hedef", { genre: "horror" });
    for (let i = 0; i < 6; i++) await w.like(await w.fan(), await w.create(`Başka ${i}`));
    await w.like(await w.fan(), target);
    // Popularity: the target (3 points) is below all but the unliked; scan on until it turns up.
    let cursor: string | null = null;
    const found: string[] = [];
    for (let guard = 0; guard < 20; guard++) {
      const result: Listing = await w.page({ sort: "popular", genre: "horror", numItems: 2, cursor });
      found.push(...result.page.map((b) => b.title));
      if (result.isDone) break;
      cursor = result.continueCursor;
    }
    expect(found).toEqual(["Hedef"]);
  });
});

describe("completed writings", () => {
  test("lists only open, live, non-classic completed writings, newest first", async () => {
    const w = await world();
    await w.create("Süren", { status: "ongoing" });
    await w.create("Bitti 1", { status: "complete" });
    await w.create("Gizli bitti", { status: "complete", visibility: "private" });
    const classic = await w.create("Klasik bitti", { status: "complete" });
    await w.makeClassic(classic);
    const trashed = await w.create("Çöpte bitti", { status: "complete" });
    await w.owner.t.mutation(api.books.remove, { bookId: trashed });
    await w.create("Bitti 2", { status: "complete" });
    expect(await w.titles({ sort: "complete" })).toEqual(["Bitti 2", "Bitti 1"]);
  });

  test("going private takes a completed writing off the list; opening it again puts it back", async () => {
    const w = await world();
    const bookId = await w.create("Bitti", { status: "complete" });
    await w.owner.t.mutation(api.books.update, { bookId, visibility: "private" });
    expect(await w.titles({ sort: "complete" })).toEqual([]);
    await w.owner.t.mutation(api.books.update, { bookId, visibility: "public" });
    expect(await w.titles({ sort: "complete" })).toEqual(["Bitti"]);
  });
});

describe("popular", () => {
  test("ranks by likes (3 points), comments (2) and readers (1), and ignores what the writer does themself", async () => {
    const w = await world();
    const quiet = await w.create("Sessiz");
    const liked = await w.create("Beğenilen");
    const read = await w.create("Okunan");
    const talked = await w.create("Konuşulan");
    const mixed = await w.create("Karma");

    const [a, b, c] = [await w.fan(), await w.fan(), await w.fan()];
    await w.like(a, liked); // 3
    await w.read(a, read); // 1
    await w.read(b, read); // 2
    await w.read(c, read); // 3: ties with one like, and a tie goes to the newer writing
    await w.comment(a, talked); // 2
    await w.like(a, mixed);
    await w.comment(b, mixed); // 3 + 2 = 5
    // The writer's own like, comment and read count for nothing.
    await w.like(w.owner, liked);
    await w.comment(w.owner, quiet);
    await w.read(w.owner, quiet);

    expect((await w.row(liked))?.popScore).toBe(3);
    expect((await w.row(read))?.popScore).toBe(3);
    expect((await w.row(talked))?.popScore).toBe(2);
    expect((await w.row(mixed))?.popScore).toBe(5);
    expect((await w.row(quiet))?.popScore).toBe(0);
    expect(await w.titles({ sort: "popular" })).toEqual(["Karma", "Okunan", "Beğenilen", "Konuşulan", "Sessiz"]);
  });

  test("takes unliking and removed comments back", async () => {
    const w = await world();
    const bookId = await w.create("Kitap");
    const a = await w.fan();
    await w.like(a, bookId);
    expect((await w.row(bookId))?.popScore).toBe(3);
    await w.like(a, bookId);
    expect((await w.row(bookId))?.popScore).toBe(0);
    vi.advanceTimersByTime(RECOMPUTE_INTERVAL_MS + 1);
    const commentId = await w.comment(a, bookId);
    expect((await w.row(bookId))?.popScore).toBe(2);
    vi.advanceTimersByTime(RECOMPUTE_INTERVAL_MS + 1);
    await a.t.mutation(api.social.removeComment, { commentId });
    expect((await w.row(bookId))?.popScore).toBe(0);
  });

  test("leaves out private, trashed and classic writings and ones never ranked", async () => {
    const w = await world();
    const open = await w.create("Açık");
    const secret = await w.create("Gizli", { visibility: "private" });
    const classic = await w.create("Klasik");
    const unranked = await w.create("Sıralanmamış");
    await w.makeClassic(classic);
    // Even a classic that somehow carries a score, and a private writing with a big one.
    await w.t.run(async (ctx) => {
      await ctx.db.patch(classic, { popScore: 99, trendScore: 99 });
      await ctx.db.patch(secret, { popScore: 50, trendScore: 50 });
      await ctx.db.patch(unranked, { popScore: undefined });
    });
    expect(await w.titles({ sort: "popular" })).toEqual(["Açık"]);
    expect(await w.titles({ sort: "rising" })).toEqual([]);
    expect((await w.row(open))?.popScore).toBe(0);
  });

  test("+18 writings stay listed, marked as such", async () => {
    const w = await world();
    const bookId = await w.create("Yetişkin");
    await w.owner.t.mutation(api.books.update, { bookId, adult: true });
    const [shown] = (await w.page({ sort: "popular" })).page;
    expect(shown).toMatchObject({ title: "Yetişkin", adult: true });
  });
});

describe("rising", () => {
  test("a little recent activity beats a lot of old activity, and nothing at all is not rising", async () => {
    const w = await world();
    const old = await w.create("Eski hit");
    const fresh = await w.create("Yeni nefes");
    const idle = await w.create("Durgun");
    for (let i = 0; i < 5; i++) await w.like(await w.fan(), old);
    vi.advanceTimersByTime(60 * DAY);
    await w.like(await w.fan(), fresh);

    expect(await w.titles({ sort: "rising" })).toEqual(["Yeni nefes", "Eski hit"]);
    // By lifetime popularity the old one still leads.
    expect((await w.titles({ sort: "popular" })).slice(0, 2)).toEqual(["Eski hit", "Yeni nefes"]);
    expect((await w.row(idle))?.trendScore).toBeUndefined();
  });

  test("activity inside the same week outranks an equal amount from a few days earlier", async () => {
    const w = await world();
    const earlier = await w.create("Önce");
    const later = await w.create("Sonra");
    await w.like(await w.fan(), earlier);
    vi.advanceTimersByTime(3 * DAY);
    await w.like(await w.fan(), later);
    expect(await w.titles({ sort: "rising" })).toEqual(["Sonra", "Önce"]);
  });

  test("a score stays put while time passes; only newer activity moves a writing past it", async () => {
    const w = await world();
    const a = await w.create("A");
    const b = await w.create("B");
    await w.like(await w.fan(), a);
    await w.like(await w.fan(), a);
    vi.advanceTimersByTime(RECOMPUTE_INTERVAL_MS + 1);
    await w.like(await w.fan(), b);
    const before = (await w.row(a))?.trendScore;
    vi.advanceTimersByTime(30 * DAY);
    expect((await w.row(a))?.trendScore).toBe(before);
    expect(await w.titles({ sort: "rising" })).toEqual(["A", "B"]);
    await w.like(await w.fan(), b);
    await w.like(await w.fan(), b);
    expect(await w.titles({ sort: "rising" })).toEqual(["B", "A"]);
  });
});

describe("bumpPopularity", () => {
  test("rewrites a writing at most once a minute and writes nothing when nothing changed", async () => {
    const w = await world();
    const bookId = await w.create("Kitap");
    const [a, b, c] = [await w.fan(), await w.fan(), await w.fan()];

    await a.t.mutation(api.social.toggleLike, { targetType: "book", targetId: bookId });
    const first = await w.row(bookId);
    expect(first).toMatchObject({ popScore: 3, likeCount: 1 });
    expect(first?.lastPopAt).toBeDefined();

    // Within the minute: the like is counted, the ranking is not touched.
    vi.advanceTimersByTime(10_000);
    await b.t.mutation(api.social.toggleLike, { targetType: "book", targetId: bookId });
    const guarded = await w.row(bookId);
    expect(guarded).toMatchObject({ likeCount: 2, popScore: 3, lastPopAt: first?.lastPopAt, trendScore: first?.trendScore });

    // After it, the next activity folds in everything so far.
    vi.advanceTimersByTime(RECOMPUTE_INTERVAL_MS);
    await c.t.mutation(api.social.addComment, { targetType: "book", targetId: bookId, content: "Güzel." });
    const folded = await w.row(bookId);
    expect(folded?.popScore).toBe(8);
    expect(folded?.lastPopAt).toBeGreaterThan(first!.lastPopAt!);

    // Nothing new since: a bump after the minute reads, finds the same numbers and does not write.
    vi.advanceTimersByTime(RECOMPUTE_INTERVAL_MS * 2);
    await w.t.run((ctx) => bumpPopularity(ctx, bookId));
    expect(await w.row(bookId)).toEqual(folded);
  });

  test("a like or comment on a chapter leaves the writing's score alone", async () => {
    const w = await world();
    const bookId = await w.create("Kitap");
    const chapterId = await w.owner.t.mutation(api.chapters.create, { bookId, title: "Bir", content: "{}", status: "published" });
    const a = await w.fan();
    await a.t.mutation(api.social.toggleLike, { targetType: "chapter", targetId: chapterId });
    await a.t.mutation(api.social.addComment, { targetType: "chapter", targetId: chapterId, content: "Güzel." });
    const book = await w.row(bookId);
    expect(book?.popScore).toBe(0);
    expect(book?.lastPopAt).toBeUndefined();
  });

  test("never ranks a classic", async () => {
    const w = await world();
    const bookId = await w.create("Klasik");
    await w.makeClassic(bookId);
    await w.t.run((ctx) => ctx.db.patch(bookId, { popScore: undefined }));
    await w.like(await w.fan(), bookId);
    expect((await w.row(bookId))?.popScore).toBeUndefined();
    expect((await w.row(bookId))?.lastPopAt).toBeUndefined();
  });

  test("counts a reader once, however often a chapter is marked read", async () => {
    const w = await world();
    const bookId = await w.create("Kitap");
    const a = await w.fan();
    await w.read(a, bookId);
    vi.advanceTimersByTime(RECOMPUTE_INTERVAL_MS + 1);
    await w.read(a, bookId);
    expect((await w.row(bookId))?.popScore).toBe(1);
  });
});

describe("migrations:backfillPopularity", () => {
  test("ranks the writings that have no numbers yet from what already happened, leaves the rest alone", async () => {
    const w = await world();
    const reader = await w.fan();
    const insert = (title: string) =>
      w.t.run((ctx) =>
        ctx.db.insert("books", { title, ownerId: w.owner.userId, visibility: "public", likeCount: 0, shareCount: 0, createdAt: Date.now() }),
      );
    const liked = await insert("Beğenilen");
    const plain = await insert("Düz");
    const classic = await insert("Klasik");
    const ranked = await w.create("Zaten sıralı");
    await w.makeClassic(classic);
    // Legacy writings: seven in all, so the migration has to turn pages.
    for (let i = 0; i < 4; i++) await insert(`Eski ${i}`);
    await w.t.run(async (ctx) => {
      await ctx.db.insert("likes", { userId: reader.userId, targetType: "book", targetId: liked, createdAt: Date.now() });
      await ctx.db.insert("comments", { userId: reader.userId, targetType: "book", targetId: liked, content: "Güzel.", createdAt: Date.now() });
      await ctx.db.patch(ranked, { popScore: 42, lastPopAt: 1 });
    });

    await w.t.mutation(internal.migrations.backfillPopularity, {});
    await w.t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(await w.row(liked)).toMatchObject({ popScore: 5 });
    expect((await w.row(liked))?.trendScore).toBeTypeOf("number");
    expect(await w.row(plain)).toMatchObject({ popScore: 0 });
    expect((await w.row(plain))?.trendScore).toBeUndefined();
    expect((await w.row(classic))?.popScore).toBeUndefined();
    expect(await w.row(ranked)).toMatchObject({ popScore: 42, lastPopAt: 1 });
    expect((await w.titles({ sort: "popular" }))[0]).toBe("Zaten sıralı");
    expect(await w.titles({ sort: "popular" })).toContain("Eski 3");

    // Run again: nothing changes.
    const before = await w.t.run((ctx) => ctx.db.query("books").collect());
    await w.t.mutation(internal.migrations.backfillPopularity, {});
    await w.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await w.t.run((ctx) => ctx.db.query("books").collect())).toEqual(before);
  });
});

describe("the tag search", () => {
  async function tagged() {
    const w = await world();
    const make = async (title: string, extra: NewBook = {}) => {
      const bookId = await w.create(title, extra);
      await w.owner.t.mutation(api.bookTags.set, { bookId, tags: ["kış"] });
      return bookId;
    };
    const a = await make("Kış A", { kind: "book", genre: "fantasy", status: "complete" });
    const b = await make("Kış B", { kind: "story", genre: "fantasy" });
    const c = await make("Kış C", { kind: "book", genre: "romance" });
    const classic = await make("Kış klasik");
    await w.makeClassic(classic);
    await make("Kış gizli", { visibility: "private" });
    const search = (extra: { sort?: Sort; kind?: WritingKind; genre?: Genre } = {}) =>
      w.t.query(api.bookTags.searchPublic, { tag: "kış", ...extra });
    return { w, a, b, c, search };
  }

  test("newest first by default, never classics or private ones, with the writer's username", async () => {
    const { a, b, c, search } = await tagged();
    const found = await search();
    expect(found.map((x) => x._id)).toEqual([c, b, a]);
    expect(found.every((x) => x.author === "yazar")).toBe(true);
  });

  test("honours the kind, genre and completed choices", async () => {
    const { a, b, c, search } = await tagged();
    expect((await search({ kind: "book" })).map((x) => x._id)).toEqual([c, a]);
    expect((await search({ genre: "fantasy" })).map((x) => x._id)).toEqual([b, a]);
    expect((await search({ genre: "fantasy", kind: "story" })).map((x) => x._id)).toEqual([b]);
    expect((await search({ sort: "complete" })).map((x) => x._id)).toEqual([a]);
  });

  test("orders by popularity and by what is rising, leaving out unranked ones", async () => {
    const { w, a, b, c, search } = await tagged();
    await w.like(await w.fan(), b);
    vi.advanceTimersByTime(DAY);
    await w.like(await w.fan(), a);
    await w.like(await w.fan(), a);
    vi.advanceTimersByTime(DAY);
    expect((await search({ sort: "popular" })).map((x) => x._id)).toEqual([a, b, c]);
    expect((await search({ sort: "rising" })).map((x) => x._id)).toEqual([a, b]);
  });
});
