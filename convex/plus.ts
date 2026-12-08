import { internalMutation, mutation, query, type QueryCtx } from "./lib/functions";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { components, internal } from "./_generated/api";
import { requireAdmin } from "./admin";
import { optionalUserId } from "./access";

// Booktions Plus: what it is, who has it and how it ends.

// A member has Plus while their membership is in one of these states. A
// failed renewal ("past_due") keeps it while Stripe retries the card.
const ACTIVE = new Set<Doc<"memberships">["status"]>(["active", "trialing", "past_due", "granted"]);

export async function membershipOf(ctx: QueryCtx, userId: Id<"users">) {
  return await ctx.db.query("memberships").withIndex("by_user", (q) => q.eq("userId", userId)).unique();
}

export async function hasPlus(ctx: QueryCtx, userId: Id<"users"> | null): Promise<boolean> {
  if (userId === null) return false;
  const membership = await membershipOf(ctx, userId);
  return membership !== null && ACTIVE.has(membership.status);
}

// Throws for someone without Plus; the message is what the app shows.
export async function requirePlus(ctx: QueryCtx, userId: Id<"users">) {
  if (!(await hasPlus(ctx, userId))) throw new Error("Bu özellik Booktions Plus üyeleri içindir.");
}

// What the screens need to know about the signed-in member.
export const mine = query({
  args: {},
  returns: v.object({
    isPlus: v.boolean(),
    status: v.union(
      v.literal("active"),
      v.literal("trialing"),
      v.literal("past_due"),
      v.literal("canceled"),
      v.literal("granted"),
      v.null(),
    ),
    provider: v.union(v.literal("stripe"), v.literal("admin"), v.null()),
    interval: v.union(v.literal("month"), v.literal("year"), v.null()),
    currentPeriodEnd: v.union(v.number(), v.null()),
    cancelAtPeriodEnd: v.boolean(),
    since: v.union(v.number(), v.null()),
    hasCustomer: v.boolean(),
    isAdmin: v.boolean(),
  }),
  handler: async (ctx) => {
    const userId = await optionalUserId(ctx);
    const user = userId ? await ctx.db.get(userId) : null;
    const membership = userId ? await membershipOf(ctx, userId) : null;
    return {
      isPlus: membership !== null && ACTIVE.has(membership.status),
      status: membership?.status ?? null,
      provider: membership?.provider ?? null,
      interval: membership?.interval ?? null,
      currentPeriodEnd: membership?.currentPeriodEnd ?? null,
      cancelAtPeriodEnd: membership?.cancelAtPeriodEnd ?? false,
      since: membership?.createdAt ?? null,
      hasCustomer: membership?.stripeCustomerId !== undefined,
      isAdmin: user?.isAdmin === true,
    };
  },
});

// Written by the Stripe webhook (convex/billing.ts) whenever a subscription
// is created, changes or ends.
export const applySubscription = internalMutation({
  args: {
    userId: v.optional(v.id("users")),
    stripeCustomerId: v.string(),
    stripeSubscriptionId: v.string(),
    status: v.union(v.literal("active"), v.literal("trialing"), v.literal("past_due"), v.literal("canceled")),
    interval: v.optional(v.union(v.literal("month"), v.literal("year"))),
    currentPeriodEnd: v.optional(v.number()),
    cancelAtPeriodEnd: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const bySubscription = await ctx.db
      .query("memberships")
      .withIndex("by_stripe_subscription", (q) => q.eq("stripeSubscriptionId", args.stripeSubscriptionId))
      .unique();
    const byCustomer =
      bySubscription ??
      (await ctx.db.query("memberships").withIndex("by_stripe_customer", (q) => q.eq("stripeCustomerId", args.stripeCustomerId)).unique());
    const existing = byCustomer ?? (args.userId ? await membershipOf(ctx, args.userId) : null);
    const now = Date.now();
    const fields = {
      status: args.status,
      provider: "stripe" as const,
      interval: args.interval,
      stripeCustomerId: args.stripeCustomerId,
      stripeSubscriptionId: args.stripeSubscriptionId,
      currentPeriodEnd: args.currentPeriodEnd,
      cancelAtPeriodEnd: args.cancelAtPeriodEnd,
      updatedAt: now,
    };
    if (existing) {
      // An admin's grant is never turned off by a card event.
      if (existing.provider === "admin" && existing.status === "granted") return null;
      await ctx.db.patch(existing._id, fields);
      return null;
    }
    // A subscription we can't tie to anyone: nothing to give Plus to.
    if (!args.userId) return null;
    await ctx.db.insert("memberships", { userId: args.userId, createdAt: now, ...fields });
    return null;
  },
});

// Plus as a gift or for support: given by an admin, with an optional end.
export const grant = mutation({
  args: { userId: v.id("users"), days: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const now = Date.now();
    const end = args.days ? now + args.days * 86_400_000 : undefined;
    const existing = await membershipOf(ctx, args.userId);
    const fields = { status: "granted" as const, provider: "admin" as const, currentPeriodEnd: end, cancelAtPeriodEnd: false, updatedAt: now };
    if (existing) await ctx.db.patch(existing._id, fields);
    else await ctx.db.insert("memberships", { userId: args.userId, createdAt: now, ...fields });
    if (end) await ctx.scheduler.runAt(end, internal.plus.expireGrant, { userId: args.userId, end });
    return null;
  },
});

// The same grant from the dashboard / CLI, by username:
//   npx convex run plus:grantByUsername '{"username":"ayse"}'
export const grantByUsername = internalMutation({
  args: { username: v.string(), days: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const id: string | null = await ctx.runQuery(components.authUsername.public.getUserIdByUsername, {
      username: args.username.trim().replace(/^@/, ""),
    });
    const userId = id === null ? null : ctx.db.normalizeId("users", id);
    if (userId === null) return { done: false, reason: "no such user" };
    const now = Date.now();
    const end = args.days ? now + args.days * 86_400_000 : undefined;
    const existing = await membershipOf(ctx, userId);
    if (existing && ACTIVE.has(existing.status) && existing.provider !== "admin") return { done: false, reason: "already has Plus" };
    const fields = { status: "granted" as const, provider: "admin" as const, currentPeriodEnd: end, cancelAtPeriodEnd: false, updatedAt: now };
    if (existing) await ctx.db.patch(existing._id, fields);
    else await ctx.db.insert("memberships", { userId, createdAt: now, ...fields });
    if (end) await ctx.scheduler.runAt(end, internal.plus.expireGrant, { userId, end });
    return { done: true, reason: "" };
  },
});

export const expireGrant = internalMutation({
  args: { userId: v.id("users"), end: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await membershipOf(ctx, args.userId);
    // Only the grant this was scheduled for; a later change leaves it alone.
    if (existing?.status === "granted" && existing.currentPeriodEnd === args.end) {
      await ctx.db.patch(existing._id, { status: "canceled", updatedAt: Date.now() });
    }
    return null;
  },
});

export const revoke = mutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const existing = await membershipOf(ctx, args.userId);
    if (existing?.provider === "admin") await ctx.db.patch(existing._id, { status: "canceled", updatedAt: Date.now() });
    return null;
  },
});
