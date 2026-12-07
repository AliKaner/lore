import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./lib/functions";
import { v } from "convex/values";
import type { OrderedQuery } from "convex/server";
import type { DataModel, Doc, Id } from "./_generated/dataModel";
import { components, internal } from "./_generated/api";
import { isAdmin, requireAdmin } from "./admin";
import { optionalUserId } from "./access";
import { hasPlus } from "./plus";
import { rateLimiter } from "./rateLimit";
import { requireUserId } from "./users";

// The wish list: writers post requests, comment and vote on them like a
// small forum. The open request with the most votes is what Booktions
// promises to build in the next update (`nextUp`).

const TITLE_MIN = 4;
const TITLE_MAX = 120;
const BODY_MIN = 10;
const BODY_MAX = 4000;
const COMMENT_MAX = 2000;
const LIST_LIMIT = 100;
const COMMENT_LIMIT = 200;
const PREVIEW_LENGTH = 180;
const PURGE_BATCH = 200;

const categoryValidator = v.union(
  v.literal("feature"),
  v.literal("improvement"),
  v.literal("writing"),
  v.literal("other"),
);
const statusValidator = v.union(
  v.literal("open"),
  v.literal("planned"),
  v.literal("building"),
  v.literal("done"),
  v.literal("declined"),
);
const statusFilterValidator = v.union(statusValidator, v.literal("all"));

const authorFields = {
  authorUsername: v.union(v.string(), v.null()),
  authorHasPlus: v.boolean(),
  authorIsAdmin: v.boolean(),
};

const postItemValidator = v.object({
  id: v.id("wishPosts"),
  title: v.string(),
  preview: v.string(),
  category: categoryValidator,
  status: statusValidator,
  voteCount: v.number(),
  commentCount: v.number(),
  createdAt: v.number(),
  iVoted: v.boolean(),
  mine: v.boolean(),
  ...authorFields,
});

type Author = { username: string | null; hasPlus: boolean; isAdmin: boolean };

async function authorsOf(ctx: QueryCtx, ids: Id<"users">[]): Promise<Map<Id<"users">, Author>> {
  const authors = new Map<Id<"users">, Author>();
  for (const id of new Set(ids)) {
    const username = (await ctx.runQuery(components.authUsername.public.getUsername, { userId: id })) as string | null;
    authors.set(id, { username, hasPlus: await hasPlus(ctx, id), isAdmin: await isAdmin(ctx, id) });
  }
  return authors;
}

function previewOf(body: string) {
  const flat = body.replace(/\s+/gu, " ").trim();
  return flat.length <= PREVIEW_LENGTH ? flat : `${flat.slice(0, PREVIEW_LENGTH).trimEnd()}…`;
}

async function votedBy(ctx: QueryCtx, postId: Id<"wishPosts">, userId: Id<"users"> | null) {
  if (userId === null) return false;
  const vote = await ctx.db
    .query("wishVotes")
    .withIndex("by_post_and_user", (q) => q.eq("postId", postId).eq("userId", userId))
    .unique();
  return vote !== null;
}

async function toItem(ctx: QueryCtx, post: Doc<"wishPosts">, viewerId: Id<"users"> | null, authors: Map<Id<"users">, Author>) {
  const author = authors.get(post.authorId);
  return {
    id: post._id,
    title: post.title,
    preview: previewOf(post.body),
    category: post.category,
    status: post.status,
    voteCount: post.voteCount,
    commentCount: post.commentCount,
    createdAt: post.createdAt,
    iVoted: await votedBy(ctx, post._id, viewerId),
    mine: viewerId !== null && post.authorId === viewerId,
    authorUsername: author?.username ?? null,
    authorHasPlus: author?.hasPlus ?? false,
    authorIsAdmin: author?.isAdmin ?? false,
  };
}

export const list = query({
  args: {
    sort: v.union(v.literal("top"), v.literal("new")),
    category: v.optional(categoryValidator),
    status: v.optional(statusFilterValidator),
  },
  returns: v.array(postItemValidator),
  handler: async (ctx, args) => {
    const viewerId = await optionalUserId(ctx);
    const status = args.status === undefined || args.status === "all" ? undefined : args.status;
    const category = args.category;

    // Most voted first through the vote indexes; newest first through the
    // creation order, where the status can only be filtered.
    let ordered: OrderedQuery<DataModel["wishPosts"]>;
    if (args.sort === "top") {
      ordered =
        status === undefined
          ? ctx.db.query("wishPosts").withIndex("by_votes").order("desc")
          : ctx.db
              .query("wishPosts")
              .withIndex("by_status_and_votes", (q) => q.eq("status", status))
              .order("desc");
    } else {
      ordered = ctx.db.query("wishPosts").order("desc");
      if (status !== undefined) ordered = ordered.filter((q) => q.eq(q.field("status"), status));
    }
    if (category !== undefined) ordered = ordered.filter((q) => q.eq(q.field("category"), category));
    const posts = await ordered.take(LIST_LIMIT);

    const authors = await authorsOf(ctx, posts.map((post) => post.authorId));
    return await Promise.all(posts.map((post) => toItem(ctx, post, viewerId, authors)));
  },
});

export const get = query({
  args: { postId: v.id("wishPosts") },
  returns: v.union(
    v.null(),
    v.object({
      post: v.object({
        id: v.id("wishPosts"),
        title: v.string(),
        body: v.string(),
        category: categoryValidator,
        status: statusValidator,
        voteCount: v.number(),
        commentCount: v.number(),
        createdAt: v.number(),
        iVoted: v.boolean(),
        mine: v.boolean(),
        ...authorFields,
      }),
      comments: v.array(
        v.object({
          id: v.id("wishComments"),
          body: v.string(),
          createdAt: v.number(),
          mine: v.boolean(),
          ...authorFields,
        }),
      ),
      viewerIsAdmin: v.boolean(),
    }),
  ),
  handler: async (ctx, args) => {
    const viewerId = await optionalUserId(ctx);
    const post = await ctx.db.get(args.postId);
    if (!post) return null;
    const comments = await ctx.db
      .query("wishComments")
      .withIndex("by_post", (q) => q.eq("postId", post._id))
      .take(COMMENT_LIMIT);
    const authors = await authorsOf(ctx, [post.authorId, ...comments.map((comment) => comment.authorId)]);
    const { preview: _preview, ...item } = await toItem(ctx, post, viewerId, authors);
    return {
      post: { ...item, body: post.body },
      comments: comments.map((comment) => {
        const author = authors.get(comment.authorId);
        return {
          id: comment._id,
          body: comment.body,
          createdAt: comment.createdAt,
          mine: viewerId !== null && comment.authorId === viewerId,
          authorUsername: author?.username ?? null,
          authorHasPlus: author?.hasPlus ?? false,
          authorIsAdmin: author?.isAdmin ?? false,
        };
      }),
      viewerIsAdmin: await isAdmin(ctx, viewerId),
    };
  },
});

// The request Booktions promises to build next: the one still being worked
// through with the most votes; among equals, the one that waited longest.
export const nextUp = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      id: v.id("wishPosts"),
      title: v.string(),
      status: statusValidator,
      voteCount: v.number(),
      commentCount: v.number(),
    }),
  ),
  handler: async (ctx) => {
    let best: Doc<"wishPosts"> | null = null;
    for (const status of ["open", "planned", "building"] as const) {
      const top = await ctx.db
        .query("wishPosts")
        .withIndex("by_status_and_votes", (q) => q.eq("status", status))
        .order("desc")
        .first();
      if (top === null) continue;
      // `top` is the newest of the most voted; the oldest of them wins ties.
      const oldest = await ctx.db
        .query("wishPosts")
        .withIndex("by_status_and_votes", (q) => q.eq("status", status).eq("voteCount", top.voteCount))
        .order("asc")
        .first();
      const candidate = oldest ?? top;
      if (
        best === null ||
        candidate.voteCount > best.voteCount ||
        (candidate.voteCount === best.voteCount && candidate._creationTime < best._creationTime)
      ) {
        best = candidate;
      }
    }
    if (best === null) return null;
    return {
      id: best._id,
      title: best.title,
      status: best.status,
      voteCount: best.voteCount,
      commentCount: best.commentCount,
    };
  },
});

export const create = mutation({
  args: { title: v.string(), body: v.string(), category: categoryValidator },
  returns: v.id("wishPosts"),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const title = args.title.trim();
    const body = args.body.trim();
    if (title.length < TITLE_MIN) throw new Error("Başlık en az 4 karakter olmalı.");
    if (title.length > TITLE_MAX) throw new Error("Başlık en fazla 120 karakter olabilir.");
    if (body.length < BODY_MIN) throw new Error("İsteğini biraz daha anlat (en az 10 karakter).");
    if (body.length > BODY_MAX) throw new Error("İstek metni en fazla 4000 karakter olabilir.");
    if (!(await rateLimiter.limit(ctx, "wishPost", { key: userId })).ok) {
      throw new Error("Bugün çok fazla istek paylaştın, yarın tekrar dene.");
    }
    const now = Date.now();
    // The author backs their own request from the start.
    const postId = await ctx.db.insert("wishPosts", {
      authorId: userId,
      title,
      body,
      category: args.category,
      status: "open",
      voteCount: 1,
      commentCount: 0,
      createdAt: now,
    });
    await ctx.db.insert("wishVotes", { postId, userId, createdAt: now });
    return postId;
  },
});

export const toggleVote = mutation({
  args: { postId: v.id("wishPosts") },
  returns: v.object({ voted: v.boolean(), voteCount: v.number() }),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    if (!(await rateLimiter.limit(ctx, "socialAction", { key: userId })).ok) {
      throw new Error("Çok hızlı gidiyorsun, birazdan tekrar dene.");
    }
    const post = await ctx.db.get(args.postId);
    if (!post) throw new Error("İstek bulunamadı.");
    // Finished and declined requests are closed to votes.
    if (post.status === "done" || post.status === "declined") {
      throw new Error("Tamamlanan ya da reddedilen isteklere oy verilemez.");
    }
    const existing = await ctx.db
      .query("wishVotes")
      .withIndex("by_post_and_user", (q) => q.eq("postId", post._id).eq("userId", userId))
      .unique();
    if (existing) {
      await ctx.db.delete("wishVotes", existing._id);
      const voteCount = Math.max(0, post.voteCount - 1);
      await ctx.db.patch("wishPosts", post._id, { voteCount });
      return { voted: false, voteCount };
    }
    await ctx.db.insert("wishVotes", { postId: post._id, userId, createdAt: Date.now() });
    const voteCount = post.voteCount + 1;
    await ctx.db.patch("wishPosts", post._id, { voteCount });
    return { voted: true, voteCount };
  },
});

export const addComment = mutation({
  args: { postId: v.id("wishPosts"), body: v.string() },
  returns: v.id("wishComments"),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const body = args.body.trim();
    if (body.length === 0) throw new Error("Yorum boş olamaz.");
    if (body.length > COMMENT_MAX) throw new Error("Yorum en fazla 2000 karakter olabilir.");
    if (!(await rateLimiter.limit(ctx, "wishComment", { key: userId })).ok) {
      throw new Error("Çok hızlı yorum yazıyorsun, birazdan tekrar dene.");
    }
    const post = await ctx.db.get(args.postId);
    if (!post) throw new Error("İstek bulunamadı.");
    const commentId = await ctx.db.insert("wishComments", {
      postId: post._id,
      authorId: userId,
      body,
      createdAt: Date.now(),
    });
    await ctx.db.patch("wishPosts", post._id, { commentCount: post.commentCount + 1 });
    return commentId;
  },
});

export const removeComment = mutation({
  args: { commentId: v.id("wishComments") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const comment = await ctx.db.get(args.commentId);
    if (!comment) return null;
    if (comment.authorId !== userId && !(await isAdmin(ctx, userId))) {
      throw new Error("Bu yorumu yalnızca yazarı ya da bir yönetici silebilir.");
    }
    await ctx.db.delete("wishComments", comment._id);
    const post = await ctx.db.get(comment.postId);
    if (post) await ctx.db.patch("wishPosts", post._id, { commentCount: Math.max(0, post.commentCount - 1) });
    return null;
  },
});

// Deletes one bounded batch of a removed post's votes and comments; true
// when there may be more.
async function purgeBatch(ctx: MutationCtx, postId: Id<"wishPosts">): Promise<boolean> {
  const votes = await ctx.db
    .query("wishVotes")
    .withIndex("by_post_and_user", (q) => q.eq("postId", postId))
    .take(PURGE_BATCH);
  for (const vote of votes) await ctx.db.delete("wishVotes", vote._id);
  const comments = await ctx.db
    .query("wishComments")
    .withIndex("by_post", (q) => q.eq("postId", postId))
    .take(PURGE_BATCH);
  for (const comment of comments) await ctx.db.delete("wishComments", comment._id);
  return votes.length === PURGE_BATCH || comments.length === PURGE_BATCH;
}

export const purge = internalMutation({
  args: { postId: v.id("wishPosts") },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (await purgeBatch(ctx, args.postId)) {
      await ctx.scheduler.runAfter(0, internal.wishlist.purge, { postId: args.postId });
    }
    return null;
  },
});

export const removePost = mutation({
  args: { postId: v.id("wishPosts") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const post = await ctx.db.get(args.postId);
    if (!post) return null;
    if (post.authorId !== userId && !(await isAdmin(ctx, userId))) {
      throw new Error("Bu isteği yalnızca yazarı ya da bir yönetici silebilir.");
    }
    await ctx.db.delete("wishPosts", post._id);
    if (await purgeBatch(ctx, post._id)) {
      await ctx.scheduler.runAfter(0, internal.wishlist.purge, { postId: post._id });
    }
    return null;
  },
});

export const setStatus = mutation({
  args: { postId: v.id("wishPosts"), status: statusValidator },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const post = await ctx.db.get(args.postId);
    if (!post) throw new Error("İstek bulunamadı.");
    await ctx.db.patch("wishPosts", post._id, { status: args.status });
    return null;
  },
});
