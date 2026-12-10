import { mutation, query } from "./lib/functions";
import { v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import { requireUserId } from "./users";
import { components } from "./_generated/api";
import { notify } from "./notifications";
import type { MutationCtx, QueryCtx } from "./lib/functions";
import type { Id } from "./_generated/dataModel";
import { canViewChapter, optionalUserId, viewableBook } from "./access";
import { rateLimiter } from "./rateLimit";
import { bumpPopularity } from "./popularity";

export async function canViewTarget(
  ctx: QueryCtx,
  targetType: "book" | "chapter",
  targetId: string,
  viewerId: Id<"users"> | null,
) {
  if (targetType === "book") {
    const bookId = ctx.db.normalizeId("books", targetId);
    return bookId !== null && (await viewableBook(ctx, bookId, viewerId)) !== null;
  }
  const chapterId = ctx.db.normalizeId("chapters", targetId);
  const chapter = chapterId === null ? null : await ctx.db.get(chapterId);
  return chapter !== null && (await canViewChapter(ctx, chapter, viewerId));
}

const likeableTarget = v.union(v.literal("book"), v.literal("chapter"));
const favoriteTarget = v.union(v.literal("book"), v.literal("entity"));

const MAX_COMMENT = 2000;

function normalizedTarget(ctx: QueryCtx, targetType: "book" | "chapter", targetId: string) {
  const id = ctx.db.normalizeId(targetType === "book" ? "books" : "chapters", targetId);
  if (id === null) throw new Error("Hedef bulunamadı.");
  return id;
}

// The id of a book or chapter the viewer may see; a missing one and one they
// may not see fail the same way, so nobody can probe what exists.
export async function viewableTargetId(
  ctx: QueryCtx,
  targetType: "book" | "chapter",
  targetId: string,
  viewerId: Id<"users"> | null,
) {
  const id = normalizedTarget(ctx, targetType, targetId);
  if (!(await canViewTarget(ctx, targetType, id, viewerId))) throw new Error("Hedef bulunamadı.");
  return id;
}

// A character or place may be favourited by its creator, or by anyone who can
// see a writing it is part of.
async function canViewFavorite(
  ctx: QueryCtx,
  targetType: "book" | "entity",
  targetId: string,
  viewerId: Id<"users">,
) {
  if (targetType === "book") return await canViewTarget(ctx, "book", targetId, viewerId);
  const entityId = ctx.db.normalizeId("entities", targetId);
  const entity = entityId === null ? null : await ctx.db.get(entityId);
  if (entity === null) return false;
  if (entity.creatorId === viewerId) return true;
  const links = await ctx.db.query("bookEntities").withIndex("by_entity", (q) => q.eq("entityId", entity._id)).take(50);
  for (const link of links) {
    if ((await viewableBook(ctx, link.bookId, viewerId)) !== null) return true;
  }
  return false;
}

async function bumpCount(
  ctx: MutationCtx,
  targetType: "book" | "chapter",
  targetId: string,
  field: "likeCount" | "shareCount",
  delta: number,
) {
  const table = targetType === "book" ? "books" : "chapters";
  const id = ctx.db.normalizeId(table, targetId);
  if (id === null) throw new Error("Hedef bulunamadı.");
  const doc = await ctx.db.get(id);
  if (!doc) throw new Error("Hedef bulunamadı.");
  await ctx.db.patch(id, { [field]: doc[field] + delta });
}

// Likes and comments on a writing itself move its Discover ranking
// (convex/popularity.ts); those on a chapter don't.
async function bumpBookPopularity(ctx: MutationCtx, targetType: "book" | "chapter", targetId: string) {
  const bookId = targetType === "book" ? ctx.db.normalizeId("books", targetId) : null;
  if (bookId !== null) await bumpPopularity(ctx, bookId);
}

export const toggleLike = mutation({
  args: { targetType: likeableTarget, targetId: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    if (!(await rateLimiter.limit(ctx, "socialAction", { key: userId })).ok) {
      throw new Error("Çok hızlı gidiyorsun, birazdan tekrar dene.");
    }
    const targetId = normalizedTarget(ctx, args.targetType, args.targetId);
    const existing = await ctx.db
      .query("likes")
      .withIndex("by_user_and_target", (q) =>
        q
          .eq("userId", userId)
          .eq("targetType", args.targetType)
          .eq("targetId", targetId),
      )
      .unique();
    if (existing) {
      await ctx.db.delete(existing._id);
      await bumpCount(ctx, args.targetType, targetId, "likeCount", -1);
      await bumpBookPopularity(ctx, args.targetType, targetId);
      return { liked: false };
    }
    if (!(await canViewTarget(ctx, args.targetType, targetId, userId))) {
      throw new Error("Hedef bulunamadı.");
    }
    await ctx.db.insert("likes", {
      userId,
      targetType: args.targetType,
      targetId,
      createdAt: Date.now(),
    });
    await bumpCount(ctx, args.targetType, targetId, "likeCount", 1);
    await bumpBookPopularity(ctx, args.targetType, targetId);
    return { liked: true };
  },
});

export const hasLiked = query({
  args: { targetType: likeableTarget, targetId: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx).catch(() => null);
    if (userId === null) return false;
    const existing = await ctx.db
      .query("likes")
      .withIndex("by_user_and_target", (q) =>
        q
          .eq("userId", userId)
          .eq("targetType", args.targetType)
          .eq("targetId", args.targetId),
      )
      .unique();
    return existing !== null;
  },
});

export const addComment = mutation({
  args: {
    targetType: likeableTarget,
    targetId: v.string(),
    content: v.string(),
    kind: v.optional(v.literal("question")),
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    if (!(await rateLimiter.limit(ctx, "socialAction", { key: userId })).ok) {
      throw new Error("Çok hızlı gidiyorsun, birazdan tekrar dene.");
    }
    if (args.kind === "question" && args.targetType !== "chapter") {
      throw new Error("Soru bir bölüme sorulur.");
    }
    const content = args.content.trim();
    if (content.length === 0) {
      throw new Error("Yorum boş olamaz.");
    }
    if (content.length > MAX_COMMENT) {
      throw new Error("Yorum en fazla 2000 karakter olabilir.");
    }
    const targetId = await viewableTargetId(ctx, args.targetType, args.targetId, userId);
    const commentId = await ctx.db.insert("comments", {
      userId,
      targetType: args.targetType,
      targetId,
      content,
      kind: args.kind,
      createdAt: Date.now(),
    });
    await bumpBookPopularity(ctx, args.targetType, targetId);
    if (args.targetType === "book") {
      const bookId = ctx.db.normalizeId("books", targetId);
      const book = bookId ? await ctx.db.get(bookId) : null;
      if (book) await notify(ctx, { userId: book.ownerId, kind: "comment", actorId: userId, bookId: book._id });
    } else {
      const chapterId = ctx.db.normalizeId("chapters", targetId);
      const chapter = chapterId ? await ctx.db.get(chapterId) : null;
      const book = chapter ? await ctx.db.get(chapter.bookId) : null;
      if (chapter && book) {
        const tell = new Set([chapter.authorId, book.ownerId]);
        for (const who of tell) {
          await notify(ctx, { userId: who, kind: "comment", actorId: userId, bookId: book._id, chapterId: chapter._id });
        }
      }
    }
    return commentId;
  },
});

export const listComments = query({
  args: {
    targetType: likeableTarget,
    targetId: v.string(),
    // Questions asked at a split, or (left out) the ordinary comments.
    kind: v.optional(v.literal("question")),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    const userId = await optionalUserId(ctx);
    if (!(await canViewTarget(ctx, args.targetType, args.targetId, userId))) {
      return { page: [], isDone: true, continueCursor: "" };
    }
    const result = await ctx.db
      .query("comments")
      .withIndex("by_target", (q) =>
        q.eq("targetType", args.targetType).eq("targetId", args.targetId),
      )
      .filter((q) => q.eq(q.field("kind"), args.kind))
      .order("desc")
      .paginate(args.paginationOpts);
    const ownerId = await targetOwner(ctx, args.targetType, args.targetId);
    const names = new Map<Id<"users">, string | null>();
    const page = [];
    for (const comment of result.page) {
      if (!names.has(comment.userId)) {
        names.set(
          comment.userId,
          (await ctx.runQuery(components.authUsername.public.getUsername, { userId: comment.userId })) as string | null,
        );
      }
      page.push({
        ...comment,
        username: names.get(comment.userId) ?? null,
        canDelete: viewerCanDelete(comment.userId, ownerId, userId),
        canReport: userId !== null && comment.userId !== userId,
      });
    }
    return { ...result, page };
  },
});

export const toggleFavorite = mutation({
  args: { targetType: favoriteTarget, targetId: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    if (!(await rateLimiter.limit(ctx, "socialAction", { key: userId })).ok) {
      throw new Error("Çok hızlı gidiyorsun, birazdan tekrar dene.");
    }
    const table = args.targetType === "book" ? "books" : "entities";
    const targetId = ctx.db.normalizeId(table, args.targetId);
    if (targetId === null) throw new Error("Hedef bulunamadı.");
    const existing = await ctx.db
      .query("favorites")
      .withIndex("by_user_and_target", (q) =>
        q
          .eq("userId", userId)
          .eq("targetType", args.targetType)
          .eq("targetId", targetId),
      )
      .unique();
    if (existing) {
      await ctx.db.delete(existing._id);
      return { favorited: false };
    }
    if (!(await canViewFavorite(ctx, args.targetType, targetId, userId))) {
      throw new Error("Hedef bulunamadı.");
    }
    await ctx.db.insert("favorites", {
      userId,
      targetType: args.targetType,
      targetId,
      createdAt: Date.now(),
    });
    return { favorited: true };
  },
});

export const listMyFavorites = query({
  args: { targetType: v.optional(favoriteTarget) },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx).catch(() => null);
    if (userId === null) return [];
    const all = await ctx.db
      .query("favorites")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .order("desc")
      .take(200);
    return args.targetType
      ? all.filter((f) => f.targetType === args.targetType)
      : all;
  },
});

export const recordShare = mutation({
  args: { targetType: likeableTarget, targetId: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    if (!(await rateLimiter.limit(ctx, "socialAction", { key: userId })).ok) {
      throw new Error("Çok hızlı gidiyorsun, birazdan tekrar dene.");
    }
    const targetId = await viewableTargetId(ctx, args.targetType, args.targetId, userId);
    // Sharing the same thing again from the same account doesn't count twice.
    const existing = await ctx.db
      .query("shares")
      .withIndex("by_user_and_target", (q) =>
        q.eq("userId", userId).eq("targetType", args.targetType).eq("targetId", targetId),
      )
      .first();
    if (existing) return null;
    await ctx.db.insert("shares", {
      userId,
      targetType: args.targetType,
      targetId,
      createdAt: Date.now(),
    });
    await bumpCount(ctx, args.targetType, targetId, "shareCount", 1);
    return null;
  },
});

// The writing's owner, for who may remove comments on it.
async function targetOwner(ctx: QueryCtx, targetType: "book" | "chapter", targetId: string) {
  if (targetType === "book") {
    const bookId = ctx.db.normalizeId("books", targetId);
    return bookId ? ((await ctx.db.get(bookId))?.ownerId ?? null) : null;
  }
  const chapterId = ctx.db.normalizeId("chapters", targetId);
  const chapter = chapterId ? await ctx.db.get(chapterId) : null;
  return chapter ? ((await ctx.db.get(chapter.bookId))?.ownerId ?? null) : null;
}

function viewerCanDelete(writerId: Id<"users">, ownerId: Id<"users"> | null, viewerId: Id<"users"> | null) {
  return viewerId !== null && (writerId === viewerId || ownerId === viewerId);
}

// A comment's writer, or the owner of the writing it is on, may remove it.
export const removeComment = mutation({
  args: { commentId: v.id("comments") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const comment = await ctx.db.get(args.commentId);
    if (!comment) return null;
    const ownerId = await targetOwner(ctx, comment.targetType, comment.targetId);
    if (!viewerCanDelete(comment.userId, ownerId, userId)) throw new Error("Bu yorumu silemezsin.");
    await ctx.db.delete(comment._id);
    await bumpBookPopularity(ctx, comment.targetType, comment.targetId);
    return null;
  },
});
