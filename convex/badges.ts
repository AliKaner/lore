import { mutation, query, type QueryCtx } from "./lib/functions";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { optionalUserId } from "./access";
import { requireUserId } from "./users";
import { previousDay } from "./goals";

// Badges, worked out from what a writer has done (nothing to award or
// store), and the month's writing challenge: a word target the writer sets
// for the calendar month, counted from their daily writing.

export const BADGES = [
  "firstWords",
  "firstChapter",
  "words1k",
  "words10k",
  "words50k",
  "words100k",
  "streak3",
  "streak7",
  "streak30",
  "earlyBird",
  "nightOwl",
  "firstReader",
  "readers25",
  "brancher",
  "betaReader",
  "follower",
  "followers10",
  "worldBuilder",
  "weaver",
  "challenge",
] as const;
export type BadgeId = (typeof BADGES)[number];

const CAP = 1000;
// How much of a writer's work is looked at when someone else asks (their
// own badges get the full scan); a public page must stay cheap.
const PUBLIC_SCAN = 60;
// Badges that come from private habits (when they write, notes as a beta
// reader); only the writer sees them.
const PRIVATE_BADGES: readonly BadgeId[] = ["earlyBird", "nightOwl", "betaReader"];

// How many badges a writer can put on show on their profile.
export const MAX_FEATURED = 6;

type Progress = { have: number; need: number };

// The longest run of consecutive days with words written.
function longestStreak(days: string[]) {
  const set = new Set(days);
  let best = 0;
  for (const day of set) {
    if (set.has(previousDay(day))) continue;
    let length = 0;
    let at = day;
    while (set.has(at)) {
      length += 1;
      const next = new Date(`${at}T00:00:00Z`);
      next.setUTCDate(next.getUTCDate() + 1);
      at = next.toISOString().slice(0, 10);
    }
    best = Math.max(best, length);
  }
  return best;
}

async function measure(ctx: QueryCtx, userId: Id<"users">, mine: boolean) {
  const activity = await ctx.db
    .query("dailyActivity")
    .withIndex("by_user_and_day", (q) => q.eq("userId", userId))
    .take(mine ? 2000 : 800);
  const writingDays = activity.filter((a) => a.wordsWritten > 0);
  // The hours someone writes at are for them only.
  const hourTotals = Array.from({ length: 24 }, (_, h) =>
    mine ? activity.reduce((s, a) => s + Math.max(0, a.hours?.[h] ?? 0), 0) : 0,
  );

  const chapters = await ctx.db
    .query("chapters")
    .withIndex("by_author", (q) => q.eq("authorId", userId))
    .take(mine ? CAP : PUBLIC_SCAN * 5);
  const published = chapters.filter((c) => c.status === "published");
  // Others only see what is published: drafts count for the writer alone.
  const words = (mine ? chapters : published).reduce((s, c) => s + (c.words ?? 0), 0);

  const books = new Map<Id<"books">, Doc<"books"> | null>();
  let branches = 0;
  const readers = new Set<Id<"users">>();
  for (const chapter of published.slice(0, mine ? 150 : PUBLIC_SCAN)) {
    if (!books.has(chapter.bookId)) books.set(chapter.bookId, await ctx.db.get(chapter.bookId));
    const book = books.get(chapter.bookId);
    if (book && book.ownerId !== userId) branches += 1;
    if (readers.size >= 25) continue;
    const reads = await ctx.db
      .query("chapterReads")
      .withIndex("by_chapter", (q) => q.eq("chapterId", chapter._id))
      .take(60);
    for (const r of reads) if (r.userId !== userId) readers.add(r.userId);
  }

  // Notes left as a beta reader are the reader's own business.
  const notes = mine
    ? await ctx.db
        .query("notes")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .take(50)
    : [];
  const notesAsBeta = notes.filter((n) => books.get(n.bookId)?.ownerId !== userId).length;
  const followers = await ctx.db
    .query("follows")
    .withIndex("by_followee", (q) => q.eq("followeeId", userId))
    .take(10);
  const entities = await ctx.db
    .query("entities")
    .withIndex("by_creator_and_kind", (q) => q.eq("creatorId", userId))
    .take(10);
  let links = 0;
  for (const e of entities) {
    if (links >= 5) break;
    links += (await ctx.db.query("entityLinks").withIndex("by_from_and_role", (q) => q.eq("fromId", e._id)).take(5)).length;
  }
  const challenges = await ctx.db
    .query("challenges")
    .withIndex("by_user_and_month", (q) => q.eq("userId", userId))
    .take(120);
  const wordsByMonth = new Map<string, number>();
  for (const a of activity) wordsByMonth.set(a.day.slice(0, 7), (wordsByMonth.get(a.day.slice(0, 7)) ?? 0) + Math.max(0, a.wordsWritten));
  const challengesDone = challenges.filter((c) => (wordsByMonth.get(c.month) ?? 0) >= c.target).length;

  const streakBest = longestStreak(writingDays.map((a) => a.day));
  const early = hourTotals.slice(5, 8).reduce((s, n) => s + n, 0);
  const late = hourTotals.slice(0, 4).reduce((s, n) => s + n, 0);

  const p = (have: number, need: number): Progress => ({ have: Math.min(have, need), need });
  const progress: Record<BadgeId, Progress> = {
    firstWords: p((mine && writingDays.length > 0) || words > 0 ? 1 : 0, 1),
    firstChapter: p(published.length, 1),
    words1k: p(words, 1_000),
    words10k: p(words, 10_000),
    words50k: p(words, 50_000),
    words100k: p(words, 100_000),
    streak3: p(streakBest, 3),
    streak7: p(streakBest, 7),
    streak30: p(streakBest, 30),
    earlyBird: p(early, 500),
    nightOwl: p(late, 500),
    firstReader: p(readers.size, 1),
    readers25: p(readers.size, 25),
    brancher: p(branches, 1),
    betaReader: p(notesAsBeta, 1),
    follower: p(followers.length, 1),
    followers10: p(followers.length, 10),
    worldBuilder: p(entities.length, 10),
    weaver: p(links, 5),
    challenge: p(challengesDone, 1),
  };
  return progress;
}

// A writer's badges. Everyone sees the earned ones; the writer also sees how
// far along the rest are.
export const forUser = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const viewerId = await optionalUserId(ctx);
    const user = await ctx.db.get(args.userId);
    if (!user || user.deletedAt !== undefined || user.classicAuthor) return null;
    const mine = viewerId === args.userId;
    const progress = await measure(ctx, args.userId, mine);
    // What others see leaves out the badges that give away private habits.
    const badges = BADGES.filter((id) => mine || !PRIVATE_BADGES.includes(id))
      .map((id) => ({ id, earned: progress[id].have >= progress[id].need, ...progress[id] }))
      .filter((b) => mine || b.earned);
    // The ones they chose to show; unset means every earned one is on show.
    const earnedIds = new Set(badges.filter((b) => b.earned).map((b) => b.id));
    const featured = user.featuredBadges
      ? user.featuredBadges.filter((id): id is BadgeId => earnedIds.has(id as BadgeId))
      : null;
    return { mine, badges, featured, maxFeatured: MAX_FEATURED };
  },
});

// Choose which earned badges stand on the profile, in this order.
export const setFeatured = mutation({
  args: { ids: v.array(v.string()) },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const progress = await measure(ctx, userId, true);
    const seen = new Set<string>();
    const ids = args.ids
      .filter((id): id is BadgeId => (BADGES as readonly string[]).includes(id) && progress[id as BadgeId].have >= progress[id as BadgeId].need)
      .filter((id) => !seen.has(id) && seen.add(id))
      .slice(0, MAX_FEATURED);
    await ctx.db.patch(userId, { featuredBadges: ids });
    return null;
  },
});

// ---------- the month's challenge ----------

const TARGETS = [5_000, 10_000, 30_000, 50_000];

export const challenge = query({
  // The writer's own month, "2026-11", from their device.
  args: { month: v.string() },
  handler: async (ctx, args) => {
    const userId = await optionalUserId(ctx);
    if (userId === null || !/^\d{4}-\d{2}$/.test(args.month)) return null;
    const mine = await ctx.db
      .query("challenges")
      .withIndex("by_user_and_month", (q) => q.eq("userId", userId).eq("month", args.month))
      .unique();
    const days = await ctx.db
      .query("dailyActivity")
      .withIndex("by_user_and_day", (q) => q.eq("userId", userId).gte("day", `${args.month}-01`).lte("day", `${args.month}-31`))
      .take(31);
    const words = days.reduce((s, d) => s + Math.max(0, d.wordsWritten), 0);
    const everyone = await ctx.db
      .query("challenges")
      .withIndex("by_month", (q) => q.eq("month", args.month))
      .take(CAP);
    return {
      month: args.month,
      target: mine?.target ?? null,
      words,
      days: days.filter((d) => d.wordsWritten > 0).length,
      participants: everyone.length,
      targets: TARGETS,
    };
  },
});

export const joinChallenge = mutation({
  args: { month: v.string(), target: v.number() },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    if (!/^\d{4}-\d{2}$/.test(args.month)) throw new Error("Geçersiz ay.");
    if (!TARGETS.includes(args.target)) throw new Error("Bu hedef seçilemez.");
    const existing = await ctx.db
      .query("challenges")
      .withIndex("by_user_and_month", (q) => q.eq("userId", userId).eq("month", args.month))
      .unique();
    if (existing) await ctx.db.patch(existing._id, { target: args.target });
    else await ctx.db.insert("challenges", { userId, month: args.month, target: args.target, joinedAt: Date.now() });
    return null;
  },
});

export const leaveChallenge = mutation({
  args: { month: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const existing = await ctx.db
      .query("challenges")
      .withIndex("by_user_and_month", (q) => q.eq("userId", userId).eq("month", args.month))
      .unique();
    if (existing) await ctx.db.delete(existing._id);
    return null;
  },
});
