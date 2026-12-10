import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./lib/functions";

// What Discover ranks by. Convex can't order by a computed value, so each
// writing carries two numbers that an index can sort on, and they are
// recomputed from the writing's recent activity whenever someone likes,
// comments on or reads it (bumpPopularity).
//
// Activity counted: likes and comments on the writing itself, and the first
// time somebody reads one of its chapters. What the writer does on their own
// writing doesn't count. Chapter-level likes and comments aren't counted: they
// sit on the chapters and would need every chapter read on each recompute.
//
//   popScore   = 3 · likes + 2 · comments + 1 · readers        (lifetime)
//
//   trendScore = ln Σ w · e^((t − EPOCH) / 7 days)              (recency)
//
//   where each activity above counts with its own weight w (the 3, 2 and 1 of
//   popScore) at the time t it happened. That is "forward decay": today's
//   weight of an event is w · e^(−age / 7 days), and multiplying every
//   writing's decayed score by the same e^((now − EPOCH) / 7 days) doesn't
//   change their order. So the stored number is that common factor left in,
//   and stays comparable between writings without recomputing anything as
//   time passes — a writing nobody touches simply stays where it was while
//   active ones overtake it. Kept as a logarithm so it never overflows.
//
// To keep a busy writing from rewriting its own document (which would wake
// every reader of it) at every like, a recompute happens at most once a
// minute per writing, and writes nothing when the numbers didn't change.
// Activity inside that minute is folded in by the next activity (or the next
// migrations:backfillPopularity run). Only the newest rows of each kind are
// read, which caps the cost of a recompute; a writing with more than
// READ_CAP readers keeps counting at READ_CAP.

export const LIKE_POINTS = 3;
export const COMMENT_POINTS = 2;
export const READ_POINTS = 1;

export const RECOMPUTE_INTERVAL_MS = 60_000;
const TREND_TAU_MS = 7 * 86_400_000;
const TREND_EPOCH = Date.UTC(2026, 0, 1);

const LIKE_CAP = 500;
const COMMENT_CAP = 500;
const READ_CAP = 1000;

type Activity = { at: number; points: number };

// The two numbers for a writing as of now, from the database.
export async function computePopularity(ctx: MutationCtx, book: Doc<"books">) {
  const others = <T extends { userId: Id<"users"> }>(rows: T[]) => rows.filter((row) => row.userId !== book.ownerId);
  const likes = others(
    await ctx.db
      .query("likes")
      .withIndex("by_target", (q) => q.eq("targetType", "book").eq("targetId", book._id))
      .order("desc")
      .take(LIKE_CAP),
  );
  const comments = others(
    await ctx.db
      .query("comments")
      .withIndex("by_target", (q) => q.eq("targetType", "book").eq("targetId", book._id))
      .order("desc")
      .take(COMMENT_CAP),
  );
  const reads = others(await ctx.db.query("chapterReads").withIndex("by_book", (q) => q.eq("bookId", book._id)).order("desc").take(READ_CAP));

  const activity: Activity[] = [
    ...likes.map((row) => ({ at: row.createdAt, points: LIKE_POINTS })),
    ...comments.map((row) => ({ at: row.createdAt, points: COMMENT_POINTS })),
    ...reads.map((row) => ({ at: row.createdAt, points: READ_POINTS })),
  ];
  const popScore = likes.length * LIKE_POINTS + comments.length * COMMENT_POINTS + reads.length * READ_POINTS;
  if (activity.length === 0) return { popScore, trendScore: undefined };
  // Measured from the newest activity so the exponentials stay small.
  const newest = Math.max(...activity.map((a) => a.at));
  const sum = activity.reduce((total, a) => total + a.points * Math.exp((a.at - newest) / TREND_TAU_MS), 0);
  return { popScore, trendScore: Math.round(((newest - TREND_EPOCH) / TREND_TAU_MS + Math.log(sum)) * 1000) / 1000 };
}

// Recomputes now and writes only if something changed. Returns whether it wrote.
export async function refreshPopularity(ctx: MutationCtx, book: Doc<"books">) {
  const next = await computePopularity(ctx, book);
  if (next.popScore === book.popScore && next.trendScore === book.trendScore) return false;
  await ctx.db.patch(book._id, { ...next, lastPopAt: Date.now() });
  return true;
}

// To be called after anything that changes a writing's likes, comments or
// readers. Classics are never ranked.
export async function bumpPopularity(ctx: MutationCtx, bookId: Id<"books">) {
  const book = await ctx.db.get(bookId);
  if (!book || book.classic !== undefined) return;
  if (book.lastPopAt !== undefined && Date.now() - book.lastPopAt < RECOMPUTE_INTERVAL_MS) return;
  await refreshPopularity(ctx, book);
}
