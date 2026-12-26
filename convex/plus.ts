import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./lib/functions";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { components, internal } from "./_generated/api";
import { requireAdmin } from "./admin";
import { optionalUserId } from "./access";

// Booktions Plus: what it is, who has it and how it ends.

// A member has Plus while their membership is in one of these states. A
// failed renewal ("past_due") keeps it while Stripe retries the card.
const ACTIVE = new Set<Doc<"memberships">["status"]>(["active", "trialing", "past_due", "granted"]);
// The states a Stripe subscription is paying in.
const LIVE = new Set<Doc<"memberships">["status"]>(["active", "trialing", "past_due"]);

// Stripe sends the renewal a little late at times; a lapsed period is
// forgiven this long before Plus stops without waiting for the webhook.
const PERIOD_GRACE_MS = 3 * 86_400_000;
// Webhook event ids are remembered this long.
const EVENT_MEMORY_MS = 30 * 86_400_000;

export async function membershipOf(ctx: QueryCtx, userId: Id<"users">) {
  return await ctx.db.query("memberships").withIndex("by_user", (q) => q.eq("userId", userId)).unique();
}

// Whether a membership gives Plus at `now`: its status says so and, when it
// has an end, that end hasn't passed (a card subscription gets a few days of
// grace; a grant ends on its date).
export function isPlusMembership(membership: Doc<"memberships"> | null, now: number): boolean {
  if (membership === null || !ACTIVE.has(membership.status)) return false;
  if (membership.currentPeriodEnd === undefined) return true;
  return now <= membership.currentPeriodEnd + (membership.status === "granted" ? 0 : PERIOD_GRACE_MS);
}

export async function hasPlus(ctx: QueryCtx, userId: Id<"users"> | null): Promise<boolean> {
  if (userId === null) return false;
  return isPlusMembership(await membershipOf(ctx, userId), Date.now());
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
    // Has Plus and has not been told yet.
    welcome: v.boolean(),
  }),
  handler: async (ctx) => {
    const userId = await optionalUserId(ctx);
    const user = userId ? await ctx.db.get(userId) : null;
    const membership = userId ? await membershipOf(ctx, userId) : null;
    return {
      isPlus: isPlusMembership(membership, Date.now()),
      status: membership?.status ?? null,
      provider: membership?.provider ?? null,
      interval: membership?.interval ?? null,
      currentPeriodEnd: membership?.currentPeriodEnd ?? null,
      cancelAtPeriodEnd: membership?.cancelAtPeriodEnd ?? false,
      since: membership?.createdAt ?? null,
      hasCustomer: membership?.stripeCustomerId !== undefined,
      isAdmin: user?.isAdmin === true,
      welcome: isPlusMembership(membership, Date.now()) && membership?.welcomedAt === undefined,
    };
  },
});

// The member has seen the card that says Plus is theirs; it is not shown again.
export const welcomed = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const userId = await optionalUserId(ctx);
    if (!userId) return null;
    const membership = await membershipOf(ctx, userId);
    if (membership && isPlusMembership(membership, Date.now()) && membership.welcomedAt === undefined)
      await ctx.db.patch(membership._id, { welcomedAt: Date.now() });
    return null;
  },
});

// Written by the Stripe webhook (convex/billing.ts) whenever a subscription
// is created, changes or ends. `eventId` and `eventAt` (Stripe's event.id and
// event.created, in ms) make it safe against redelivery and out-of-order
// delivery: an event seen before, or older than the last one applied to the
// member, changes nothing.
export const applySubscription = internalMutation({
  args: {
    userId: v.optional(v.id("users")),
    stripeCustomerId: v.string(),
    stripeSubscriptionId: v.string(),
    status: v.union(v.literal("active"), v.literal("trialing"), v.literal("past_due"), v.literal("canceled")),
    interval: v.optional(v.union(v.literal("month"), v.literal("year"))),
    currentPeriodEnd: v.optional(v.number()),
    cancelAtPeriodEnd: v.boolean(),
    eventId: v.optional(v.string()),
    eventAt: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const now = Date.now();
    const eventId = args.eventId;
    if (eventId !== undefined) {
      const seen = await ctx.db.query("stripeEvents").withIndex("by_event", (q) => q.eq("eventId", eventId)).first();
      if (seen) return null;
      await ctx.db.insert("stripeEvents", { eventId });
      // Keep the table small: a few of the oldest, past any redelivery window.
      const oldest = await ctx.db.query("stripeEvents").order("asc").take(3);
      for (const row of oldest) if (row._creationTime < now - EVENT_MEMORY_MS) await ctx.db.delete(row._id);
    }

    const bySubscription = await ctx.db
      .query("memberships")
      .withIndex("by_stripe_subscription", (q) => q.eq("stripeSubscriptionId", args.stripeSubscriptionId))
      .unique();
    const byCustomer =
      bySubscription ??
      (await ctx.db.query("memberships").withIndex("by_stripe_customer", (q) => q.eq("stripeCustomerId", args.stripeCustomerId)).unique());
    const existing = byCustomer ?? (args.userId ? await membershipOf(ctx, args.userId) : null);
    const eventFields = args.eventAt !== undefined ? { lastEventAt: args.eventAt } : {};
    const fields = {
      status: args.status,
      provider: "stripe" as const,
      interval: args.interval,
      stripeCustomerId: args.stripeCustomerId,
      stripeSubscriptionId: args.stripeSubscriptionId,
      currentPeriodEnd: args.currentPeriodEnd,
      cancelAtPeriodEnd: args.cancelAtPeriodEnd,
      updatedAt: now,
      ...eventFields,
    };
    if (existing) {
      const granted = existing.provider === "admin" && existing.status === "granted";
      // What Stripe last said about the member (a grant keeps it aside).
      const known = granted ? existing.stripeState?.status : existing.status;
      const sameSubscription = existing.stripeSubscriptionId === undefined || existing.stripeSubscriptionId === args.stripeSubscriptionId;
      if (!sameSubscription) {
        // Another subscription of the same customer: its ending is not this
        // member's ending, and while one is paying a second changes nothing.
        if (args.status === "canceled") return null;
        if (known && LIVE.has(known)) {
          console.warn("Second live Stripe subscription ignored", args.stripeSubscriptionId);
          return null;
        }
      }
      if (args.eventAt !== undefined && existing.lastEventAt !== undefined) {
        if (args.eventAt < existing.lastEventAt) return null;
        // Same second: an ended subscription is not brought back.
        if (args.eventAt === existing.lastEventAt && sameSubscription && known === "canceled" && args.status !== "canceled") return null;
      }
      if (granted) {
        // A grant from an admin is never turned off by a card event; what
        // Stripe says is kept for when the grant ends.
        await ctx.db.patch(existing._id, {
          stripeCustomerId: args.stripeCustomerId,
          stripeSubscriptionId: args.stripeSubscriptionId,
          stripeState: {
            status: args.status,
            interval: args.interval,
            currentPeriodEnd: args.currentPeriodEnd,
            cancelAtPeriodEnd: args.cancelAtPeriodEnd,
          },
          updatedAt: now,
          ...eventFields,
        });
        return null;
      }
      await ctx.db.patch(existing._id, fields);
      return null;
    }
    // A subscription we can't tie to anyone: nothing to give Plus to.
    if (!args.userId) return null;
    // Nor to an account that has been deleted.
    const user = await ctx.db.get(args.userId);
    if (!user || user.deletedAt !== undefined) return null;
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
    if (existing?.status === "granted" && existing.currentPeriodEnd === args.end) await endGrant(ctx, existing);
    return null;
  },
});

// A grant ends. A member who also pays through Stripe (see applySubscription)
// keeps Plus from that subscription; anyone else is back to none.
async function endGrant(ctx: MutationCtx, row: Doc<"memberships">) {
  const stripe = row.stripeState;
  if (stripe && LIVE.has(stripe.status)) {
    await ctx.db.patch(row._id, {
      status: stripe.status,
      provider: "stripe",
      interval: stripe.interval,
      currentPeriodEnd: stripe.currentPeriodEnd,
      cancelAtPeriodEnd: stripe.cancelAtPeriodEnd,
      stripeState: undefined,
      updatedAt: Date.now(),
    });
    return;
  }
  await ctx.db.patch(row._id, { status: "canceled", updatedAt: Date.now() });
}

export const revoke = mutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const existing = await membershipOf(ctx, args.userId);
    if (existing?.provider === "admin") await endGrant(ctx, existing);
    return null;
  },
});
