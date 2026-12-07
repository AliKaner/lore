import { mutation, query, type MutationCtx, type QueryCtx } from "./lib/functions";
import { v } from "convex/values";
import { components } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { isAdmin, requireAdmin } from "./admin";
import { optionalUserId } from "./access";
import { hasPlus } from "./plus";
import { notify } from "./notifications";
import { rateLimiter } from "./rateLimit";
import { requireUserId } from "./users";

// Direct messages between a writer and the admins. One thread per writer;
// the writer sees only their own, admins see them all.

const MAX_BODY = 4000;
const PREVIEW = 140;
const LATEST = 200;
const INBOX = 100;
// How many messages in a row a writer may send before the team has answered.
const MAX_UNANSWERED = 3;

async function usernameOf(ctx: QueryCtx, userId: Id<"users">) {
  return (await ctx.runQuery(components.authUsername.public.getUsername, { userId })) as string | null;
}

function cleanBody(raw: string) {
  const body = raw.trim();
  if (!body) throw new Error("Bir mesaj yaz.");
  if (body.length > MAX_BODY) throw new Error("Mesaj en fazla 4000 karakter olabilir.");
  return body;
}

const preview = (body: string) => (body.length > PREVIEW ? `${body.slice(0, PREVIEW - 1)}…` : body);

async function threadOf(ctx: QueryCtx, userId: Id<"users">) {
  return await ctx.db.query("supportThreads").withIndex("by_user", (q) => q.eq("userId", userId)).unique();
}

async function latestMessages(ctx: QueryCtx, threadId: Id<"supportThreads">) {
  const rows = await ctx.db
    .query("supportMessages")
    .withIndex("by_thread", (q) => q.eq("threadId", threadId))
    .order("desc")
    .take(LATEST);
  return rows.reverse().map((m) => ({ _id: m._id, fromAdmin: m.fromAdmin, body: m.body, createdAt: m.createdAt }));
}

function threadView(thread: Doc<"supportThreads">) {
  return {
    _id: thread._id,
    status: thread.status,
    lastMessageAt: thread.lastMessageAt,
    unreadForUser: thread.unreadForUser,
    unreadForAdmin: thread.unreadForAdmin,
  };
}

// ── The writer's side ───────────────────────────────────────────────────────

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return null;
    const thread = await threadOf(ctx, userId);
    if (!thread) return { thread: null, messages: [] };
    return { thread: threadView(thread), messages: await latestMessages(ctx, thread._id) };
  },
});

export const unreadCount = query({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return 0;
    return (await threadOf(ctx, userId))?.unreadForUser ?? 0;
  },
});

export const send = mutation({
  args: { body: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const body = cleanBody(args.body);
    if (!(await rateLimiter.limit(ctx, "supportSend", { key: userId })).ok) {
      throw new Error("Çok fazla mesaj gönderdin, birazdan tekrar dene.");
    }
    const now = Date.now();
    const thread = await threadOf(ctx, userId);
    if (!thread) {
      const threadId = await ctx.db.insert("supportThreads", {
        userId,
        status: "open",
        lastMessageAt: now,
        lastMessagePreview: preview(body),
        unreadForAdmin: 1,
        unreadForUser: 0,
        createdAt: now,
      });
      await ctx.db.insert("supportMessages", { threadId, authorId: userId, fromAdmin: false, body, createdAt: now });
      return null;
    }
    // Several messages in a row with no answer: wait for the team.
    const recent = await ctx.db
      .query("supportMessages")
      .withIndex("by_thread", (q) => q.eq("threadId", thread._id))
      .order("desc")
      .take(MAX_UNANSWERED);
    if (recent.length >= MAX_UNANSWERED && recent.every((m) => !m.fromAdmin)) {
      throw new Error("Önceki mesajların henüz yanıtlanmadı. Ekibin dönmesini bekle, sonra yazmaya devam edebilirsin.");
    }
    await ctx.db.insert("supportMessages", { threadId: thread._id, authorId: userId, fromAdmin: false, body, createdAt: now });
    await ctx.db.patch(thread._id, {
      status: "open",
      lastMessageAt: now,
      lastMessagePreview: preview(body),
      unreadForAdmin: thread.unreadForAdmin + 1,
    });
    return null;
  },
});

export const markRead = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const thread = await threadOf(ctx, userId);
    if (thread && thread.unreadForUser > 0) await ctx.db.patch(thread._id, { unreadForUser: 0 });
    return null;
  },
});

// ── The admins' side ────────────────────────────────────────────────────────

// Lets the pages tell an admin from anyone else without calling a function
// that throws.
export const amAdmin = query({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => await isAdmin(ctx, await optionalUserId(ctx)),
});

export const adminInbox = query({
  args: { status: v.optional(v.union(v.literal("open"), v.literal("closed"))) },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const status = args.status ?? "open";
    const threads = await ctx.db
      .query("supportThreads")
      .withIndex("by_status_and_last", (q) => q.eq("status", status))
      .order("desc")
      .take(INBOX);
    const rows = await Promise.all(
      threads.map(async (thread) => ({
        threadId: thread._id,
        username: await usernameOf(ctx, thread.userId),
        hasPlus: await hasPlus(ctx, thread.userId),
        preview: thread.lastMessagePreview,
        lastMessageAt: thread.lastMessageAt,
        unreadForAdmin: thread.unreadForAdmin,
      })),
    );
    return { threads: rows, unreadTotal: rows.reduce((sum, row) => sum + row.unreadForAdmin, 0) };
  },
});

export const adminThread = query({
  args: { threadId: v.id("supportThreads") },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const thread = await ctx.db.get(args.threadId);
    if (!thread) return null;
    return {
      thread: threadView(thread),
      username: await usernameOf(ctx, thread.userId),
      hasPlus: await hasPlus(ctx, thread.userId),
      messages: await latestMessages(ctx, thread._id),
    };
  },
});

async function requireThread(ctx: MutationCtx, threadId: Id<"supportThreads">) {
  const thread = await ctx.db.get(threadId);
  if (!thread) throw new Error("Bu konuşma bulunamadı.");
  return thread;
}

export const adminReply = mutation({
  args: { threadId: v.id("supportThreads"), body: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const adminId = await requireAdmin(ctx);
    const body = cleanBody(args.body);
    const thread = await requireThread(ctx, args.threadId);
    const now = Date.now();
    await ctx.db.insert("supportMessages", { threadId: thread._id, authorId: adminId, fromAdmin: true, body, createdAt: now });
    // Answering is reading: the thread has nothing left unread for the team.
    await ctx.db.patch(thread._id, {
      lastMessageAt: now,
      lastMessagePreview: preview(body),
      unreadForUser: thread.unreadForUser + 1,
      unreadForAdmin: 0,
    });
    await notify(ctx, { userId: thread.userId, kind: "support", actorId: adminId });
    return null;
  },
});

export const adminMarkRead = mutation({
  args: { threadId: v.id("supportThreads") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const thread = await requireThread(ctx, args.threadId);
    if (thread.unreadForAdmin > 0) await ctx.db.patch(thread._id, { unreadForAdmin: 0 });
    return null;
  },
});

export const setStatus = mutation({
  args: { threadId: v.id("supportThreads"), status: v.union(v.literal("open"), v.literal("closed")) },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const thread = await requireThread(ctx, args.threadId);
    if (thread.status !== args.status) await ctx.db.patch(thread._id, { status: args.status });
    return null;
  },
});
