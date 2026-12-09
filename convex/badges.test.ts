/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";
import { BADGES, MAX_FEATURED, type BadgeId } from "./badges";

const modules = import.meta.glob("./**/*.ts");

type Setup = ReturnType<typeof setupTest>;
type Signed = Awaited<ReturnType<typeof signInAsNewUser>>;

const bookFor = (s: Setup["t"], ownerId: Id<"users">) =>
  s.run((ctx) => ctx.db.insert("books", { title: "K", ownerId, kind: "book", visibility: "public", likeCount: 0, shareCount: 0, createdAt: 0 }));

const chapterIn = (
  s: Setup["t"],
  bookId: Id<"books">,
  authorId: Id<"users">,
  opts: { words?: number; status?: "draft" | "published" } = {},
) =>
  s.run((ctx) =>
    ctx.db.insert("chapters", {
      bookId,
      authorId,
      title: "B",
      content: "{}",
      order: 0,
      isCanonical: true,
      status: opts.status ?? "published",
      words: opts.words ?? 0,
      likeCount: 0,
      shareCount: 0,
      createdAt: 0,
    }),
  );

const day = (offset: number, from = "2026-01-30") => {
  const d = new Date(`${from}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

// Every badge of `userId` as `viewer` sees it, by id.
async function badgesAs(viewer: Signed["t"], userId: Id<"users">) {
  const res = await viewer.query(api.badges.forUser, { userId });
  return new Map((res?.badges ?? []).map((b) => [b.id, b]));
}

describe("every badge: threshold, one below and exactly at", () => {
  // `below` and `at` each get their own writer, so one world checks both sides.
  type Seed = (t: Setup["t"], me: Id<"users">, extra: () => Promise<Id<"users">>) => Promise<void>;
  const activity = (t: Setup["t"], userId: Id<"users">, d: string, wordsWritten: number, hours?: number[]) =>
    t.run((ctx) => ctx.db.insert("dailyActivity", { userId, day: d, wordsWritten, secondsRead: 0, ...(hours ? { hours } : {}) }));
  const hoursWith = (h: number[], each: number) => Array.from({ length: 24 }, (_, i) => (h.includes(i) ? each : 0));
  const wordsSeed = (n: number): Seed => async (t, me) => {
    await chapterIn(t, await bookFor(t, me), me, { words: n });
  };
  const streakSeed = (n: number, from = "2026-01-30"): Seed => async (t, me) => {
    for (let i = 0; i < n; i++) await activity(t, me, day(i, from), 10);
  };

  const cases: [BadgeId, Seed, Seed][] = [
    ["firstWords", async () => {}, async (t, me) => void (await activity(t, me, "2026-01-01", 1))],
    ["firstChapter", async (t, me) => void (await chapterIn(t, await bookFor(t, me), me, { status: "draft" })), async (t, me) => void (await chapterIn(t, await bookFor(t, me), me))],
    ["words1k", wordsSeed(999), wordsSeed(1_000)],
    ["words10k", wordsSeed(9_999), wordsSeed(10_000)],
    ["words50k", wordsSeed(49_999), wordsSeed(50_000)],
    ["words100k", wordsSeed(99_999), wordsSeed(100_000)],
    ["streak3", streakSeed(2), streakSeed(3)],
    ["streak7", streakSeed(6), streakSeed(7)],
    ["streak30", streakSeed(29), streakSeed(30)],
    ["earlyBird", (t, me) => activity(t, me, "2026-01-01", 1, hoursWith([5, 6, 7], 0)).then(async () => void (await activity(t, me, "2026-01-02", 499, hoursWith([5], 499)))), async (t, me) => void (await activity(t, me, "2026-01-02", 500, hoursWith([5, 6, 7], 0).map((_, i) => (i === 6 ? 500 : 0))))],
    ["nightOwl", async (t, me) => void (await activity(t, me, "2026-01-02", 499, hoursWith([3], 499))), async (t, me) => void (await activity(t, me, "2026-01-02", 500, hoursWith([0], 500)))],
    [
      "followers10",
      async (t, me, extra) => {
        for (let i = 0; i < 9; i++) { const followerId = await extra(); await t.run((ctx) => ctx.db.insert("follows", { followerId, followeeId: me, createdAt: 0 })); }
      },
      async (t, me, extra) => {
        for (let i = 0; i < 10; i++) { const followerId = await extra(); await t.run((ctx) => ctx.db.insert("follows", { followerId, followeeId: me, createdAt: 0 })); }
      },
    ],
    [
      "follower",
      async () => {},
      async (t, me, extra) => { const followerId = await extra(); await t.run((ctx) => ctx.db.insert("follows", { followerId, followeeId: me, createdAt: 0 })); },
    ],
    [
      "firstReader",
      async (t, me) => {
        // Reading your own chapter doesn't make you your own reader.
        const book = await bookFor(t, me);
        const chapterId = await chapterIn(t, book, me);
        await t.run((ctx) => ctx.db.insert("chapterReads", { userId: me, bookId: book, chapterId, createdAt: 0 }));
      },
      async (t, me, extra) => {
        const book = await bookFor(t, me);
        const chapterId = await chapterIn(t, book, me);
        const reader = await extra();
        await t.run((ctx) => ctx.db.insert("chapterReads", { userId: reader, bookId: book, chapterId, createdAt: 0 }));
      },
    ],
    [
      "readers25",
      async (t, me, extra) => {
        const book = await bookFor(t, me);
        const chapterId = await chapterIn(t, book, me);
        for (let i = 0; i < 24; i++) {
          const reader = await extra();
          await t.run((ctx) => ctx.db.insert("chapterReads", { userId: reader, bookId: book, chapterId, createdAt: 0 }));
        }
      },
      async (t, me, extra) => {
        const book = await bookFor(t, me);
        const chapterId = await chapterIn(t, book, me);
        for (let i = 0; i < 25; i++) {
          const reader = await extra();
          await t.run((ctx) => ctx.db.insert("chapterReads", { userId: reader, bookId: book, chapterId, createdAt: 0 }));
        }
      },
    ],
    [
      "brancher",
      async (t, me, extra) => {
        // A draft in someone else's writing, and a published chapter in one's own.
        const other = await bookFor(t, await extra());
        await chapterIn(t, other, me, { status: "draft" });
      },
      async (t, me, extra) => {
        const other = await bookFor(t, await extra());
        await chapterIn(t, other, me);
      },
    ],
    [
      "betaReader",
      async (t, me) => {
        const own = await bookFor(t, me);
        const chapterId = await chapterIn(t, own, me);
        await t.run((ctx) => ctx.db.insert("notes", { bookId: own, chapterId, userId: me, quote: "q", before: "", body: "b", resolved: false, createdAt: 0 }));
      },
      async (t, me, extra) => {
        const other = await bookFor(t, await extra());
        const chapterId = await chapterIn(t, other, await extra());
        await t.run((ctx) => ctx.db.insert("notes", { bookId: other, chapterId, userId: me, quote: "q", before: "", body: "b", resolved: false, createdAt: 0 }));
      },
    ],
    [
      "worldBuilder",
      async (t, me) => {
        for (let i = 0; i < 9; i++) await t.run((ctx) => ctx.db.insert("entities", { kind: "character", name: `e${i}`, fields: {}, custom: [], images: [], creatorId: me, createdAt: 0, updatedAt: 0 }));
      },
      async (t, me) => {
        for (let i = 0; i < 10; i++) await t.run((ctx) => ctx.db.insert("entities", { kind: "character", name: `e${i}`, fields: {}, custom: [], images: [], creatorId: me, createdAt: 0, updatedAt: 0 }));
      },
    ],
    [
      "weaver",
      async (t, me) => void (await linksFor(t, me, 4)),
      async (t, me) => void (await linksFor(t, me, 5)),
    ],
    [
      "challenge",
      async (t, me) => {
        await t.run((ctx) => ctx.db.insert("challenges", { userId: me, month: "2026-01", target: 5_000, joinedAt: 0 }));
        await activity(t, me, "2026-01-05", 2_500);
        await activity(t, me, "2026-01-06", 2_499);
        // Words in another month don't help.
        await activity(t, me, "2026-02-01", 10_000);
      },
      async (t, me) => {
        await t.run((ctx) => ctx.db.insert("challenges", { userId: me, month: "2026-01", target: 5_000, joinedAt: 0 }));
        await activity(t, me, "2026-01-05", 2_500);
        await activity(t, me, "2026-01-06", 2_500);
      },
    ],
  ];

  async function linksFor(t: Setup["t"], me: Id<"users">, n: number) {
    const ids: Id<"entities">[] = [];
    for (let i = 0; i < 2; i++) {
      ids.push(await t.run((ctx) => ctx.db.insert("entities", { kind: "character", name: `e${i}`, fields: {}, custom: [], images: [], creatorId: me, createdAt: 0, updatedAt: 0 })));
    }
    for (let i = 0; i < n; i++) await t.run((ctx) => ctx.db.insert("entityLinks", { creatorId: me, fromId: ids[0], role: `r${i}`, toId: ids[1] }));
  }

  test("the table covers every badge exactly once", () => {
    expect(cases.map(([id]) => id).sort()).toEqual([...BADGES].sort());
  });

  test.each(cases)("%s", async (id, below, at) => {
    const { t, authApi } = setupTest(modules);
    const extra = async () => (await signInAsNewUser(t, authApi)).userId;
    const low = await signInAsNewUser(t, authApi);
    const high = await signInAsNewUser(t, authApi);
    await below(t, low.userId, extra);
    await at(t, high.userId, extra);

    const lowBadge = (await badgesAs(low.t, low.userId)).get(id);
    const highBadge = (await badgesAs(high.t, high.userId)).get(id);
    expect(lowBadge?.earned).toBe(false);
    expect(highBadge?.earned).toBe(true);
    // Progress never overshoots what the badge asks for.
    expect(highBadge?.have).toBe(highBadge?.need);
    expect(lowBadge?.have).toBeLessThan(lowBadge?.need ?? 0);
  });
});

describe("streak badges", () => {
  test("a gap day or a day with zero words breaks the run; month and year ends don't", async () => {
    const { t, authApi } = setupTest(modules);
    const me = await signInAsNewUser(t, authApi);
    const add = (d: string, w: number) => t.run((ctx) => ctx.db.insert("dailyActivity", { userId: me.userId, day: d, wordsWritten: w, secondsRead: 0 }));
    // Dec 30, 31, Jan 1 (3 across the year end), then Jan 3 after a gap, and a zero day Jan 2.
    await add("2026-12-30", 5);
    await add("2026-12-31", 5);
    await add("2027-01-01", 5);
    await add("2027-01-02", 0);
    await add("2027-01-03", 5);
    await add("2027-01-04", 5);
    const badges = await badgesAs(me.t, me.userId);
    expect(badges.get("streak3")?.earned).toBe(true);
    expect(badges.get("streak7")?.earned).toBe(false);
    expect(badges.get("streak7")?.have).toBe(3);
  });

  test("leap-day runs are consecutive", async () => {
    const { t, authApi } = setupTest(modules);
    const me = await signInAsNewUser(t, authApi);
    for (const d of ["2028-02-28", "2028-02-29", "2028-03-01"]) {
      await t.run((ctx) => ctx.db.insert("dailyActivity", { userId: me.userId, day: d, wordsWritten: 1, secondsRead: 0 }));
    }
    expect((await badgesAs(me.t, me.userId)).get("streak3")?.earned).toBe(true);
  });
});

describe("who sees what", () => {
  test("others see earned badges only, never the private ones, and never the writer's progress", async () => {
    const { t, authApi } = setupTest(modules);
    const writer = await signInAsNewUser(t, authApi);
    const viewer = await signInAsNewUser(t, authApi);
    const book = await bookFor(t, writer.userId);
    await chapterIn(t, book, writer.userId, { words: 1_000 });
    await t.run((ctx) => ctx.db.insert("dailyActivity", { userId: writer.userId, day: "2026-01-01", wordsWritten: 600, secondsRead: 0, hours: Array.from({ length: 24 }, (_, h) => (h === 1 ? 600 : 0)) }));

    const res = await viewer.t.query(api.badges.forUser, { userId: writer.userId });
    expect(res?.mine).toBe(false);
    expect(res?.badges.every((b) => b.earned)).toBe(true);
    expect(res?.badges.map((b) => b.id).sort()).toEqual(["firstChapter", "firstWords", "words1k"]);
    const own = await writer.t.query(api.badges.forUser, { userId: writer.userId });
    expect(own?.mine).toBe(true);
    expect(own?.badges).toHaveLength(BADGES.length);
    expect(own?.badges.find((b) => b.id === "nightOwl")?.earned).toBe(true);
    // Signed-out visitors are treated like any other outsider.
    const anon = await t.query(api.badges.forUser, { userId: writer.userId });
    expect(anon?.mine).toBe(false);
    expect(anon?.badges.map((b) => b.id)).toEqual(res?.badges.map((b) => b.id));
  });

  test("the viewer's own work never earns the writer a badge", async () => {
    const { t, authApi } = setupTest(modules);
    const writer = await signInAsNewUser(t, authApi);
    const busy = await signInAsNewUser(t, authApi);
    await chapterIn(t, await bookFor(t, busy.userId), busy.userId, { words: 200_000 });
    expect((await badgesAs(busy.t, writer.userId)).size).toBe(0);
    expect((await badgesAs(writer.t, writer.userId)).get("words100k")?.earned).toBe(false);
  });

  test("a deleted writer, a classic author and an unknown id have no badges", async () => {
    const { t, authApi } = setupTest(modules);
    const viewer = await signInAsNewUser(t, authApi);
    const deleted = await t.run((ctx) => ctx.db.insert("users", { xp: 0, level: 1, deletedAt: 1 }));
    const classic = await t.run((ctx) => ctx.db.insert("users", { xp: 0, level: 1, classicAuthor: "Homeros" }));
    const gone = await t.run(async (ctx) => {
      const id = await ctx.db.insert("users", { xp: 0, level: 1 });
      await ctx.db.delete(id);
      return id;
    });
    for (const userId of [deleted, classic, gone]) {
      expect(await viewer.t.query(api.badges.forUser, { userId })).toBeNull();
    }
  });

  test("asking twice gives the same answer (nothing is awarded or stored by looking)", async () => {
    const { t, authApi } = setupTest(modules);
    const me = await signInAsNewUser(t, authApi);
    await chapterIn(t, await bookFor(t, me.userId), me.userId, { words: 1_500 });
    const first = await me.t.query(api.badges.forUser, { userId: me.userId });
    const second = await me.t.query(api.badges.forUser, { userId: me.userId });
    expect(second).toEqual(first);
    const tables = await t.run(async (ctx) => (await ctx.db.query("dailyActivity").collect()).length + (await ctx.db.query("challenges").collect()).length);
    expect(tables).toBe(0);
  });

  test("losing the work loses the badge again", async () => {
    const { t, authApi } = setupTest(modules);
    const me = await signInAsNewUser(t, authApi);
    const chapterId = await chapterIn(t, await bookFor(t, me.userId), me.userId, { words: 1_000 });
    expect((await badgesAs(me.t, me.userId)).get("words1k")?.earned).toBe(true);
    await t.run((ctx) => ctx.db.delete(chapterId));
    expect((await badgesAs(me.t, me.userId)).get("words1k")?.earned).toBe(false);
  });
});

describe("badges on show", () => {
  async function overachiever() {
    const { t, authApi } = setupTest(modules);
    const me = await signInAsNewUser(t, authApi);
    const fan = await signInAsNewUser(t, authApi);
    await chapterIn(t, await bookFor(t, me.userId), me.userId, { words: 100_000 });
    await t.run((ctx) => ctx.db.insert("follows", { followerId: fan.userId, followeeId: me.userId, createdAt: 0 }));
    return { t, authApi, me, fan };
  }
  const EARNED: BadgeId[] = ["firstWords", "firstChapter", "words1k", "words10k", "words50k", "words100k", "follower"];

  test("at most MAX_FEATURED are kept, in the order given, without repeats", async () => {
    const { me } = await overachiever();
    expect(EARNED.length).toBeGreaterThan(MAX_FEATURED);
    const picked = [...EARNED].reverse();
    await me.t.mutation(api.badges.setFeatured, { ids: [picked[0], picked[0], ...picked.slice(1)] });
    const res = await me.t.query(api.badges.forUser, { userId: me.userId });
    expect(res?.featured).toEqual(picked.slice(0, MAX_FEATURED));
    expect(res?.maxFeatured).toBe(MAX_FEATURED);
  });

  test("a featured badge that is no longer earned drops off the profile", async () => {
    const { t, me, fan } = await overachiever();
    await me.t.mutation(api.badges.setFeatured, { ids: ["follower", "words100k"] });
    await t.run(async (ctx) => {
      const row = await ctx.db.query("follows").first();
      if (row) await ctx.db.delete(row._id);
    });
    expect((await fan.t.query(api.badges.forUser, { userId: me.userId }))?.featured).toEqual(["words100k"]);
  });

  test("featuring is per signed-in writer and needs a signed-in writer", async () => {
    const { t, me, fan } = await overachiever();
    await fan.t.mutation(api.badges.setFeatured, { ids: ["words100k"] });
    expect((await t.run((ctx) => ctx.db.get(me.userId)))?.featuredBadges).toBeUndefined();
    expect((await t.run((ctx) => ctx.db.get(fan.userId)))?.featuredBadges).toEqual([]);
    await expect(t.mutation(api.badges.setFeatured, { ids: [] })).rejects.toThrow();
  });
});

describe("the month's challenge", () => {
  test.each(["2026-1", "26-01", "2026-01-05", "january", ""])("a malformed month %j is refused", async (month) => {
    const { t, authApi } = setupTest(modules);
    const me = await signInAsNewUser(t, authApi);
    await expect(me.t.mutation(api.badges.joinChallenge, { month, target: 5_000 })).rejects.toThrow();
    expect(await me.t.query(api.badges.challenge, { month })).toBeNull();
  });

  test.each([0, 1, 4_999, 5_001, -5_000, 100_000])("target %d isn't one of the offered ones", async (target) => {
    const { t, authApi } = setupTest(modules);
    const me = await signInAsNewUser(t, authApi);
    await expect(me.t.mutation(api.badges.joinChallenge, { month: "2026-11", target })).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("challenges").collect())).toEqual([]);
  });

  test("joining again changes the target instead of adding a row; leaving removes only mine", async () => {
    const { t, authApi } = setupTest(modules);
    const a = await signInAsNewUser(t, authApi);
    const b = await signInAsNewUser(t, authApi);
    await a.t.mutation(api.badges.joinChallenge, { month: "2026-11", target: 5_000 });
    await a.t.mutation(api.badges.joinChallenge, { month: "2026-11", target: 30_000 });
    await b.t.mutation(api.badges.joinChallenge, { month: "2026-11", target: 10_000 });
    await a.t.mutation(api.badges.joinChallenge, { month: "2026-12", target: 5_000 });
    expect(await t.run((ctx) => ctx.db.query("challenges").collect())).toHaveLength(3);

    expect(await a.t.query(api.badges.challenge, { month: "2026-11" })).toMatchObject({ target: 30_000, participants: 2 });
    await a.t.mutation(api.badges.leaveChallenge, { month: "2026-11" });
    await a.t.mutation(api.badges.leaveChallenge, { month: "2026-11" });
    expect(await a.t.query(api.badges.challenge, { month: "2026-11" })).toMatchObject({ target: null, participants: 1 });
    expect(await b.t.query(api.badges.challenge, { month: "2026-11" })).toMatchObject({ target: 10_000 });
    expect((await a.t.query(api.badges.challenge, { month: "2026-12" }))?.target).toBe(5_000);
  });

  test("progress counts only that month's days and words, never a negative day", async () => {
    const { t, authApi } = setupTest(modules);
    const me = await signInAsNewUser(t, authApi);
    const other = await signInAsNewUser(t, authApi);
    const add = (userId: Id<"users">, d: string, w: number) => t.run((ctx) => ctx.db.insert("dailyActivity", { userId, day: d, wordsWritten: w, secondsRead: 0 }));
    await add(me.userId, "2026-10-31", 900);
    await add(me.userId, "2026-11-01", 100);
    await add(me.userId, "2026-11-15", 250);
    await add(me.userId, "2026-11-16", -80);
    await add(me.userId, "2026-11-30", 50);
    await add(me.userId, "2026-12-01", 900);
    await add(other.userId, "2026-11-02", 777);
    expect(await me.t.query(api.badges.challenge, { month: "2026-11" })).toMatchObject({ words: 400, days: 3, target: null, participants: 0 });
  });

  test("signed-out visitors see nothing and can't join", async () => {
    const { t } = setupTest(modules);
    expect(await t.query(api.badges.challenge, { month: "2026-11" })).toBeNull();
    await expect(t.mutation(api.badges.joinChallenge, { month: "2026-11", target: 5_000 })).rejects.toThrow();
    await expect(t.mutation(api.badges.leaveChallenge, { month: "2026-11" })).rejects.toThrow();
  });
});
