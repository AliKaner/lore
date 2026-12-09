/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";
import { dayKey, LIMITS, previousDay, streak } from "./goals";

const modules = import.meta.glob("./**/*.ts");

const doc = (text: string) =>
  JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const words = (n: number) => Array.from({ length: n }, () => "söz").join(" ");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-26T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

// A signed-in writer with a private book; `rows()` reads every dailyActivity row.
async function writer() {
  const { t: raw, authApi } = setupTest(modules);
  const me = await signInAsNewUser(raw, authApi);
  const bookId = await me.t.mutation(api.books.create, { title: "Kitap", visibility: "private" });
  return { ...me, raw, bookId, rows: () => raw.run((ctx) => ctx.db.query("dailyActivity").collect()) };
}

describe("dayKey", () => {
  test.each([
    ["2026-11-26T20:59:59.999Z", 180, "2026-11-26"],
    ["2026-11-26T21:00:00.000Z", 180, "2026-11-27"],
    ["2026-11-27T03:00:00.000Z", -300, "2026-11-26"],
    ["2026-11-27T05:00:00.000Z", -300, "2026-11-27"],
    ["2026-12-31T23:59:00.000Z", 0, "2026-12-31"],
    ["2026-12-31T23:59:00.000Z", 1, "2027-01-01"],
    ["2026-01-01T00:00:00.000Z", 0, "2026-01-01"],
    ["2026-01-01T00:00:00.000Z", -1, "2025-12-31"],
  ])("%s at offset %i is %s", (iso, offset, expected) => {
    expect(dayKey(new Date(iso).getTime(), offset)).toBe(expected);
  });
});

describe("previousDay", () => {
  test("leap years and century rules", () => {
    expect(previousDay("2028-03-01")).toBe("2028-02-29");
    expect(previousDay("2100-03-01")).toBe("2100-02-28");
    expect(previousDay("2000-03-01")).toBe("2000-02-29");
  });
  test("year and month starts", () => {
    expect(previousDay("2026-01-01")).toBe("2025-12-31");
    expect(previousDay("2026-05-01")).toBe("2026-04-30");
  });
});

describe("streak", () => {
  const run = (days: string[], today: string) => streak((d) => days.includes(d), today);

  test("a gap ends the run", () => {
    expect(run(["2026-11-26", "2026-11-25", "2026-11-23", "2026-11-22"], "2026-11-26")).toBe(2);
  });
  test("an unfinished today keeps yesterday's run alive; two missed days kill it", () => {
    expect(run(["2026-11-25", "2026-11-24"], "2026-11-26")).toBe(2);
    expect(run(["2026-11-24", "2026-11-23"], "2026-11-26")).toBe(0);
  });
  test("a lone yesterday is a run of one; nothing is zero", () => {
    expect(run(["2026-11-25"], "2026-11-26")).toBe(1);
    expect(run([], "2026-11-26")).toBe(0);
  });
  test("runs cross month and year boundaries", () => {
    expect(run(["2027-01-02", "2027-01-01", "2026-12-31", "2026-12-30"], "2027-01-02")).toBe(4);
  });
  test("an always-met goal is capped rather than looping forever", () => {
    expect(streak(() => true, "2026-11-26")).toBe(3650);
  });
});

describe("setGoals bounds", () => {
  test.each([
    ["writingGoal", LIMITS.writing.min - 1, false],
    ["writingGoal", LIMITS.writing.min, true],
    ["writingGoal", LIMITS.writing.max, true],
    ["writingGoal", LIMITS.writing.max + 1, false],
    ["writingGoal", 0, false],
    ["writingGoal", -100, false],
    ["writingGoal", 100.5, false],
    ["writingGoal", Number.NaN, false],
    ["writingGoal", Number.POSITIVE_INFINITY, false],
    ["readingGoal", LIMITS.reading.min - 1, false],
    ["readingGoal", LIMITS.reading.min, true],
    ["readingGoal", LIMITS.reading.max, true],
    ["readingGoal", LIMITS.reading.max + 1, false],
    ["readingGoal", -5, false],
  ] as const)("%s = %d accepted: %s", async (key, value, ok) => {
    const { t, authApi } = setupTest(modules);
    const me = await signInAsNewUser(t, authApi);
    const attempt = me.t.mutation(api.goals.setGoals, { [key]: value });
    if (ok) await attempt;
    else await expect(attempt).rejects.toThrow();
    const user = await t.run((ctx) => ctx.db.get(me.userId));
    expect(user?.[key]).toBe(ok ? value : undefined);
  });

  test("null clears one goal, an omitted one is left alone, both can change together", async () => {
    const { t, authApi } = setupTest(modules);
    const me = await signInAsNewUser(t, authApi);
    await me.t.mutation(api.goals.setGoals, { writingGoal: 500, readingGoal: 30 });
    await me.t.mutation(api.goals.setGoals, { writingGoal: 600 });
    expect(await t.run((ctx) => ctx.db.get(me.userId))).toMatchObject({ writingGoal: 600, readingGoal: 30 });
    await me.t.mutation(api.goals.setGoals, { readingGoal: null });
    const user = await t.run((ctx) => ctx.db.get(me.userId));
    expect(user?.writingGoal).toBe(600);
    expect(user?.readingGoal).toBeUndefined();
    await me.t.mutation(api.goals.setGoals, { writingGoal: null, readingGoal: 10 });
    const after = await t.run((ctx) => ctx.db.get(me.userId));
    expect(after?.writingGoal).toBeUndefined();
    expect(after?.readingGoal).toBe(10);
  });

  test("one bad value rejects the whole call; the good one isn't applied", async () => {
    const { t, authApi } = setupTest(modules);
    const me = await signInAsNewUser(t, authApi);
    await expect(me.t.mutation(api.goals.setGoals, { writingGoal: 100, readingGoal: 1 })).rejects.toThrow();
    const user = await t.run((ctx) => ctx.db.get(me.userId));
    expect(user?.writingGoal).toBeUndefined();
  });

  test("goals belong to whoever is signed in, and signed-out callers are refused", async () => {
    const { t, authApi } = setupTest(modules);
    const a = await signInAsNewUser(t, authApi);
    const b = await signInAsNewUser(t, authApi);
    await a.t.mutation(api.goals.setGoals, { writingGoal: 200 });
    expect((await t.run((ctx) => ctx.db.get(b.userId)))?.writingGoal).toBeUndefined();
    await expect(t.mutation(api.goals.setGoals, { writingGoal: 200 })).rejects.toThrow();
  });
});

describe("setTimezone", () => {
  test.each([
    [840, true],
    [-840, true],
    [0, true],
    [330, true],
    [841, false],
    [-841, false],
    [30.5, false],
    [Number.NaN, false],
  ])("offset %d accepted: %s", async (offset, ok) => {
    const { t, authApi } = setupTest(modules);
    const me = await signInAsNewUser(t, authApi);
    const attempt = me.t.mutation(api.goals.setTimezone, { offset });
    if (ok) {
      await attempt;
      expect((await t.run((ctx) => ctx.db.get(me.userId)))?.tzOffset).toBe(offset);
    } else {
      await expect(attempt).rejects.toThrow();
      expect((await t.run((ctx) => ctx.db.get(me.userId)))?.tzOffset).toBeUndefined();
    }
  });

  test("signed-out callers are refused", async () => {
    const { t } = setupTest(modules);
    await expect(t.mutation(api.goals.setTimezone, { offset: 60 })).rejects.toThrow();
  });
});

describe("daily words", () => {
  test("a save at the exact local midnight lands on the new day", async () => {
    const w = await writer();
    vi.setSystemTime(new Date("2026-11-26T20:59:59.999Z"));
    const chapterId = await w.t.mutation(api.chapters.create, { bookId: w.bookId, title: "Bir", content: doc(words(10)), status: "draft" });
    vi.setSystemTime(new Date("2026-11-26T21:00:00.000Z"));
    await w.t.mutation(api.chapters.update, { chapterId, content: doc(words(25)) });
    const byDay = Object.fromEntries((await w.rows()).map((r) => [r.day, r.wordsWritten]));
    expect(byDay).toEqual({ "2026-11-26": 10, "2026-11-27": 15 });
  });

  test("a negative device offset puts late-UTC hours on the previous local day", async () => {
    const w = await writer();
    await w.t.mutation(api.goals.setTimezone, { offset: -300 });
    vi.setSystemTime(new Date("2026-11-27T03:00:00Z"));
    await w.t.mutation(api.chapters.create, { bookId: w.bookId, title: "Bir", content: doc(words(7)), status: "draft" });
    const rows = await w.rows();
    expect(rows.map((r) => [r.day, r.wordsWritten])).toEqual([["2026-11-26", 7]]);
  });

  test("words gained are also kept by the hour of the writer's day, cuts are not", async () => {
    const w = await writer();
    // 12:00Z is 15:00 at the default offset (+03:00).
    const chapterId = await w.t.mutation(api.chapters.create, { bookId: w.bookId, title: "Bir", content: doc(words(10)), status: "draft" });
    await w.t.mutation(api.chapters.update, { chapterId, content: doc(words(4)) });
    const [row] = await w.rows();
    expect(row.wordsWritten).toBe(4);
    expect(row.hours).toHaveLength(24);
    expect(row.hours?.[15]).toBe(10);
    expect(row.hours?.reduce((a, b) => a + b, 0)).toBe(10);
  });

  test("a cut on a day with no writing never shows as negative anywhere", async () => {
    const w = await writer();
    const chapterId = await w.t.mutation(api.chapters.create, { bookId: w.bookId, title: "Bir", content: doc(words(80)), status: "draft" });
    await w.t.mutation(api.goals.setGoals, { writingGoal: 50 });
    vi.setSystemTime(new Date("2026-11-27T12:00:00Z"));
    await w.t.mutation(api.chapters.update, { chapterId, content: doc(words(20)) });

    const rows = await w.rows();
    expect(rows.find((r) => r.day === "2026-11-27")?.wordsWritten).toBe(-60);

    const summary = await w.t.query(api.goals.summary, { today: "2026-11-27" });
    expect(summary?.today.words).toBe(0);
    expect(summary?.week.every((d) => d.words >= 0)).toBe(true);
    // Yesterday's 80 words met the goal; today's cut did not undo that nor count as progress.
    expect(summary?.writingStreak).toBe(1);

    const act = await w.t.query(api.goals.activity, { today: "2026-11-27" });
    expect(act?.days.every((d) => d.words >= 0)).toBe(true);
    expect(act?.hours.every((h) => h >= 0)).toBe(true);
  });

  test("an unchanged save writes nothing, and imported chapters don't count as writing", async () => {
    const w = await writer();
    const chapterId = await w.t.mutation(api.chapters.create, { bookId: w.bookId, title: "Bir", content: doc(words(5)), status: "draft" });
    await w.t.mutation(api.chapters.update, { chapterId, content: doc(words(5)) });
    await w.t.mutation(api.chapters.create, { bookId: w.bookId, parentChapterId: chapterId, title: "İçe", content: doc(words(500)), status: "draft", imported: true });
    const rows = await w.rows();
    expect(rows).toHaveLength(1);
    expect(rows[0].wordsWritten).toBe(5);
  });

  test("two writers keep separate days", async () => {
    const { t, authApi } = setupTest(modules);
    const a = await signInAsNewUser(t, authApi);
    const b = await signInAsNewUser(t, authApi);
    const bookA = await a.t.mutation(api.books.create, { title: "A", visibility: "private" });
    await a.t.mutation(api.chapters.create, { bookId: bookA, title: "Bir", content: doc(words(30)), status: "draft" });
    expect((await b.t.query(api.goals.summary, { today: "2026-11-26" }))?.today.words).toBe(0);
    expect((await a.t.query(api.goals.summary, { today: "2026-11-26" }))?.today.words).toBe(30);
  });
});

describe("goals.summary", () => {
  test("a streak builds over consecutive days, survives an unfinished today, and resets after a gap", async () => {
    const w = await writer();
    await w.t.mutation(api.goals.setGoals, { writingGoal: 50 });
    const chapterId = await w.t.mutation(api.chapters.create, { bookId: w.bookId, title: "Bir", content: doc(words(60)), status: "draft" });
    let size = 60;
    const write = async (day: string, n: number) => {
      vi.setSystemTime(new Date(`${day}T12:00:00Z`));
      size += n;
      await w.t.mutation(api.chapters.update, { chapterId, content: doc(words(size)) });
    };
    await write("2026-11-27", 55);
    await write("2026-11-28", 50);
    expect((await w.t.query(api.goals.summary, { today: "2026-11-28" }))?.writingStreak).toBe(3);
    // The 29th hasn't produced enough yet: yesterday's run still stands.
    expect((await w.t.query(api.goals.summary, { today: "2026-11-29" }))?.writingStreak).toBe(3);
    // Two days later the run is gone.
    expect((await w.t.query(api.goals.summary, { today: "2026-11-30" }))?.writingStreak).toBe(0);
    // A day just below the goal doesn't extend it.
    await write("2026-11-29", 49);
    expect((await w.t.query(api.goals.summary, { today: "2026-11-29" }))?.writingStreak).toBe(3);
    await write("2026-11-30", 50);
    // 29th (49) broke the chain; only the 30th counts.
    expect((await w.t.query(api.goals.summary, { today: "2026-11-30" }))?.writingStreak).toBe(1);
  });

  test("without goals there are no streaks; the week is seven consecutive days ending today", async () => {
    const w = await writer();
    await w.t.mutation(api.chapters.create, { bookId: w.bookId, title: "Bir", content: doc(words(500)), status: "draft" });
    const summary = await w.t.query(api.goals.summary, { today: "2026-11-26" });
    expect(summary).toMatchObject({ writingGoal: null, readingGoal: null, writingStreak: 0, readingStreak: 0 });
    expect(summary?.week.map((d) => d.day)).toEqual([
      "2026-11-20",
      "2026-11-21",
      "2026-11-22",
      "2026-11-23",
      "2026-11-24",
      "2026-11-25",
      "2026-11-26",
    ]);
  });

  test("rows after the client's today are ignored", async () => {
    const w = await writer();
    await w.t.mutation(api.chapters.create, { bookId: w.bookId, title: "Bir", content: doc(words(40)), status: "draft" });
    expect((await w.t.query(api.goals.summary, { today: "2026-11-25" }))?.today.words).toBe(0);
  });

  test("signed-out gets nothing; a malformed day is rejected", async () => {
    const w = await writer();
    expect(await w.t.query(api.goals.summary, { today: "2026-11-26" })).not.toBeNull();
    for (const bad of ["26-11-2026", "2026-1-5", "today", "2026-11-26T00:00"]) {
      await expect(w.t.query(api.goals.summary, { today: bad })).rejects.toThrow();
      await expect(w.t.query(api.goals.activity, { today: bad })).rejects.toThrow();
    }
    const { t } = setupTest(modules);
    expect(await t.query(api.goals.summary, { today: "2026-11-26" })).toBeNull();
    expect(await t.query(api.goals.activity, { today: "2026-11-26" })).toBeNull();
  });
});

describe("goals.activity", () => {
  test("lists the writer's days newest first with summed hours, up to and including today", async () => {
    const w = await writer();
    const chapterId = await w.t.mutation(api.chapters.create, { bookId: w.bookId, title: "Bir", content: doc(words(10)), status: "draft" });
    vi.setSystemTime(new Date("2026-11-27T05:00:00Z")); // 08:00 local
    await w.t.mutation(api.chapters.update, { chapterId, content: doc(words(25)) });
    vi.setSystemTime(new Date("2026-11-28T12:00:00Z"));
    await w.t.mutation(api.chapters.update, { chapterId, content: doc(words(26)) });

    const act = await w.t.query(api.goals.activity, { today: "2026-11-27" });
    expect(act?.days.map((d) => [d.day, d.words])).toEqual([
      ["2026-11-27", 15],
      ["2026-11-26", 10],
    ]);
    expect(act?.hours[8]).toBe(15);
    expect(act?.hours[15]).toBe(10);
    expect(act?.hours.reduce((a, b) => a + b, 0)).toBe(25);
  });

  test("never shows another writer's days", async () => {
    const { t, authApi } = setupTest(modules);
    const a = await signInAsNewUser(t, authApi);
    const b = await signInAsNewUser(t, authApi);
    const book = await a.t.mutation(api.books.create, { title: "A", visibility: "private" });
    await a.t.mutation(api.chapters.create, { bookId: book, title: "Bir", content: doc(words(10)), status: "draft" });
    expect((await b.t.query(api.goals.activity, { today: "2026-11-26" }))?.days).toEqual([]);
  });
});

describe("logReading", () => {
  async function reader() {
    const { t: raw, authApi } = setupTest(modules);
    const author = await signInAsNewUser(raw, authApi);
    const bookId = await author.t.mutation(api.books.create, { title: "Kitap", visibility: "public" });
    const chapterId = await author.t.mutation(api.chapters.create, { bookId, title: "Bir", content: doc("a"), status: "published" });
    const me = await signInAsNewUser(raw, authApi);
    // Only the reader's own rows: the author's writing the chapter made one too.
    const rows = () => raw.run((ctx) => ctx.db.query("dailyActivity").withIndex("by_user_and_day", (q) => q.eq("userId", me.userId)).collect());
    return { raw, author, bookId, chapterId, rows, ...me };
  }

  test("a single heartbeat is clamped to a minute and negatives are ignored", async () => {
    const r = await reader();
    await r.t.mutation(api.goals.logReading, { chapterId: r.chapterId, seconds: -50 });
    await r.t.mutation(api.goals.logReading, { chapterId: r.chapterId, seconds: 0.4 });
    expect(await r.rows()).toEqual([]);
    await r.t.mutation(api.goals.logReading, { chapterId: r.chapterId, seconds: 100_000 });
    const rows = await r.rows();
    expect(rows).toHaveLength(1);
    expect(rows[0].secondsRead).toBe(60);
  });

  test("pings under 18s apart (60% of a 30s heartbeat) are dropped, later ones add up", async () => {
    const r = await reader();
    await r.t.mutation(api.goals.logReading, { chapterId: r.chapterId, seconds: 30 });
    vi.advanceTimersByTime(17_000);
    await r.t.mutation(api.goals.logReading, { chapterId: r.chapterId, seconds: 30 });
    expect((await r.rows())[0].secondsRead).toBe(30);
    vi.advanceTimersByTime(2_000);
    await r.t.mutation(api.goals.logReading, { chapterId: r.chapterId, seconds: 30 });
    expect((await r.rows())[0].secondsRead).toBe(60);
  });

  test("minutes are whole minutes; reading counts on the reader's local day", async () => {
    const r = await reader();
    vi.setSystemTime(new Date("2026-11-26T20:59:00Z"));
    await r.t.mutation(api.goals.logReading, { chapterId: r.chapterId, seconds: 30 });
    vi.advanceTimersByTime(60_000); // 21:00Z, the next local day
    await r.t.mutation(api.goals.logReading, { chapterId: r.chapterId, seconds: 60 });
    const rows = (await r.rows()).sort((x, y) => x.day.localeCompare(y.day));
    expect(rows.map((x) => [x.day, x.secondsRead])).toEqual([
      ["2026-11-26", 30],
      ["2026-11-27", 60],
    ]);
    const summary = await r.t.query(api.goals.summary, { today: "2026-11-27" });
    expect(summary?.today.minutes).toBe(1);
    expect(summary?.week[5].minutes).toBe(0);
  });

  test("a reading goal's streak counts minutes, not words", async () => {
    const r = await reader();
    await r.t.mutation(api.goals.setGoals, { readingGoal: 5, writingGoal: 50 });
    for (let i = 0; i < 10; i++) {
      await r.t.mutation(api.goals.logReading, { chapterId: r.chapterId, seconds: 60 });
      vi.advanceTimersByTime(60_000);
    }
    const summary = await r.t.query(api.goals.summary, { today: "2026-11-26" });
    expect(summary).toMatchObject({ readingStreak: 1, writingStreak: 0 });
  });

  test("a deleted chapter, a stranger's draft and signed-out callers log nothing", async () => {
    const r = await reader();
    const draft = await r.author.t.mutation(api.chapters.create, {
      bookId: r.bookId,
      parentChapterId: r.chapterId,
      title: "Taslak",
      content: doc("x"),
      status: "draft",
    });
    await expect(r.t.mutation(api.goals.logReading, { chapterId: draft, seconds: 30 })).rejects.toThrow();
    await r.author.t.mutation(api.chapters.remove, { chapterId: draft });
    await expect(r.t.mutation(api.goals.logReading, { chapterId: draft, seconds: 30 })).rejects.toThrow();
    await expect(r.raw.mutation(api.goals.logReading, { chapterId: r.chapterId, seconds: 30 })).rejects.toThrow();
    expect(await r.rows()).toEqual([]);
  });
});
