import { mutation, query } from "./lib/functions";
import { v } from "convex/values";
import { components } from "./_generated/api";
import { requireUserId } from "./users";
import { isAdmin, requireAdmin } from "./admin";
import { canViewTarget, viewableTargetId } from "./social";
import { rateLimiter } from "./rateLimit";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./lib/functions";

const reportTarget = v.union(v.literal("book"), v.literal("chapter"), v.literal("comment"));

const MAX_REASON = 1000;
const MAX_EXCERPT = 200;
const MAX_OPEN_PER_BOOK = 50;
const MAX_ADMIN_LIST = 200;

// The writing a reported thing belongs to, or null if there is none.
async function bookOfTarget(
  ctx: QueryCtx,
  targetType: "book" | "chapter" | "comment",
  targetId: string,
): Promise<Id<"books"> | null> {
  if (targetType === "book") return ctx.db.normalizeId("books", targetId);
  if (targetType === "chapter") {
    const chapterId = ctx.db.normalizeId("chapters", targetId);
    const chapter = chapterId === null ? null : await ctx.db.get(chapterId);
    return chapter?.bookId ?? null;
  }
  const commentId = ctx.db.normalizeId("comments", targetId);
  const comment = commentId === null ? null : await ctx.db.get(commentId);
  if (comment === null) return null;
  return await bookOfTarget(ctx, comment.targetType, comment.targetId);
}

export const create = mutation({
  args: { targetType: reportTarget, targetId: v.string(), reason: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    if (!(await rateLimiter.limit(ctx, "reportCreate", { key: userId })).ok) {
      throw new Error("Çok fazla bildirim gönderdin, birazdan tekrar dene.");
    }
    const reason = args.reason.trim();
    if (reason.length === 0) {
      throw new Error("Bir sebep yazmalısın.");
    }
    if (reason.length > MAX_REASON) {
      throw new Error("Sebep en fazla 1000 karakter olabilir.");
    }

    // A missing target and one the reporter may not see fail the same way.
    let targetId: string;
    if (args.targetType === "comment") {
      const commentId = ctx.db.normalizeId("comments", args.targetId);
      const comment = commentId === null ? null : await ctx.db.get(commentId);
      if (comment === null || !(await canViewTarget(ctx, comment.targetType, comment.targetId, userId))) {
        throw new Error("Hedef bulunamadı.");
      }
      targetId = comment._id;
    } else {
      targetId = await viewableTargetId(ctx, args.targetType, args.targetId, userId);
    }
    const bookId = await bookOfTarget(ctx, args.targetType, targetId);

    // Reporting the same thing again while it is still open changes nothing.
    const earlier = await ctx.db
      .query("reports")
      .withIndex("by_target", (q) => q.eq("targetType", args.targetType).eq("targetId", targetId))
      .take(100);
    const mine = earlier.find((report) => report.reporterId === userId && report.status === "open");
    if (mine) return mine._id;

    return await ctx.db.insert("reports", {
      reporterId: userId,
      targetType: args.targetType,
      targetId,
      reason,
      status: "open",
      createdAt: Date.now(),
      ...(bookId !== null ? { bookId } : {}),
    });
  },
});

// A report as its readers see it. The reporter is not part of it.
async function shape(ctx: QueryCtx, report: Doc<"reports">) {
  const book = report.bookId ? await ctx.db.get(report.bookId) : null;
  let excerpt: string | null = null;
  if (report.targetType === "comment") {
    const commentId = ctx.db.normalizeId("comments", report.targetId);
    const comment = commentId === null ? null : await ctx.db.get(commentId);
    excerpt = comment ? comment.content.slice(0, MAX_EXCERPT) : null;
  }
  return {
    _id: report._id,
    targetType: report.targetType,
    targetId: report.targetId,
    reason: report.reason,
    status: report.status,
    createdAt: report.createdAt,
    bookId: report.bookId ?? null,
    bookTitle: book?.title ?? null,
    excerpt,
  };
}

// Whether a report is about one of the writer's own writings. Reports made
// before the writing was kept on them are worked out from their target.
async function aboutMyBook(ctx: QueryCtx, report: Doc<"reports">, userId: Id<"users">) {
  const bookId = report.bookId ?? (await bookOfTarget(ctx, report.targetType, report.targetId));
  const book = bookId === null ? null : await ctx.db.get(bookId);
  return book !== null && book.ownerId === userId;
}

export const listForMyBooks = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const myBooks = await ctx.db
      .query("books")
      .withIndex("by_owner", (q) => q.eq("ownerId", userId))
      .order("desc")
      .take(200);

    const relevant: Doc<"reports">[] = [];
    for (const book of myBooks) {
      relevant.push(
        ...(await ctx.db
          .query("reports")
          .withIndex("by_book_and_status", (q) => q.eq("bookId", book._id).eq("status", "open"))
          .order("desc")
          .take(MAX_OPEN_PER_BOOK)),
      );
    }
    // Older reports carry no writing; sort those out by their target.
    const legacy = await ctx.db
      .query("reports")
      .withIndex("by_book_and_status", (q) => q.eq("bookId", undefined).eq("status", "open"))
      .order("desc")
      .take(200);
    for (const report of legacy) {
      if (await aboutMyBook(ctx, report, userId)) relevant.push(report);
    }
    relevant.sort((a, b) => b.createdAt - a.createdAt);
    return await Promise.all(relevant.map((report) => shape(ctx, report)));
  },
});

// Every open report, for the people who run the site.
export const listOpenForAdmin = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const open = await ctx.db
      .query("reports")
      .withIndex("by_status", (q) => q.eq("status", "open"))
      .order("desc")
      .take(MAX_ADMIN_LIST);
    return await Promise.all(
      open.map(async (report) => ({
        ...(await shape(ctx, report)),
        reporterId: report.reporterId,
        reporterName: (await ctx.runQuery(components.authUsername.public.getUsername, {
          userId: report.reporterId,
        })) as string | null,
      })),
    );
  },
});

export const resolve = mutation({
  args: { reportId: v.id("reports") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const report = await ctx.db.get(args.reportId);
    if (!report) throw new Error("Bildirim bulunamadı.");
    if (!(await isAdmin(ctx, userId)) && !(await aboutMyBook(ctx, report, userId))) {
      throw new Error("Bu bildirimi çözemezsin.");
    }
    await ctx.db.patch(args.reportId, { status: "resolved" });
    return null;
  },
});
