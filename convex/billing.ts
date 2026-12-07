import { action, internalAction } from "./_generated/server";
import { internalQuery } from "./lib/functions";
import { v } from "convex/values";
import type { ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { membershipOf } from "./plus";

// Paying for Plus, with Stripe Checkout. Nothing here keeps a card or a
// price: Checkout takes the payment, the Customer Portal manages it, and
// the webhook (convex/http.ts) tells us what happened. Needs these in the
// Convex deployment's environment:
//   STRIPE_SECRET_KEY       sk_live_… / sk_test_…
//   STRIPE_WEBHOOK_SECRET   whsec_… of the endpoint <site>/stripe/webhook
//   STRIPE_PRICE_MONTHLY    price_… of the monthly plan
//   STRIPE_PRICE_YEARLY     price_… of the yearly plan
//   SITE_URL                https://… where the app is served

const API = "https://api.stripe.com/v1";

function config() {
  return {
    secret: process.env.STRIPE_SECRET_KEY,
    monthly: process.env.STRIPE_PRICE_MONTHLY,
    yearly: process.env.STRIPE_PRICE_YEARLY,
    site: process.env.SITE_URL?.replace(/\/$/, ""),
  };
}

// Convex Auth's token subject is "<user id>|<session id>".
async function signedInUser(ctx: ActionCtx): Promise<Id<"users"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  const id = identity?.subject.split("|")[0];
  return id ? (id as Id<"users">) : null;
}

type Form = Record<string, string>;

async function stripe(path: string, secret: string, body?: Form) {
  const response = await fetch(`${API}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${secret}`,
      ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    body: body ? new URLSearchParams(body).toString() : undefined,
  });
  const json = (await response.json()) as Record<string, unknown> & { error?: { message?: string } };
  if (!response.ok) {
    console.error("Stripe error", path, json.error?.message);
    throw new Error("Ödeme sağlayıcısına ulaşılamadı, birazdan tekrar dene.");
  }
  return json;
}

export const membershipForBilling = internalQuery({
  args: { userId: v.id("users") },
  returns: v.union(v.object({ stripeCustomerId: v.union(v.string(), v.null()) }), v.null()),
  handler: async (ctx, args) => {
    const membership = await membershipOf(ctx, args.userId);
    return membership ? { stripeCustomerId: membership.stripeCustomerId ?? null } : null;
  },
});

// Whether paying is switched on, and what the plans cost (read from Stripe,
// so the price on the page is always the one Checkout will charge).
export const plans = action({
  args: {},
  returns: v.object({
    configured: v.boolean(),
    month: v.union(v.object({ amount: v.number(), currency: v.string() }), v.null()),
    year: v.union(v.object({ amount: v.number(), currency: v.string() }), v.null()),
  }),
  handler: async () => {
    const { secret, monthly, yearly } = config();
    if (!secret || !monthly || !yearly) return { configured: false, month: null, year: null };
    const read = async (id: string) => {
      try {
        const price = (await stripe(`/prices/${encodeURIComponent(id)}`, secret)) as { unit_amount?: number; currency?: string };
        return price.unit_amount === undefined || !price.currency ? null : { amount: price.unit_amount, currency: price.currency };
      } catch {
        return null;
      }
    };
    const [month, year] = await Promise.all([read(monthly), read(yearly)]);
    return { configured: month !== null && year !== null, month, year };
  },
});

export const createCheckout = action({
  args: { interval: v.union(v.literal("month"), v.literal("year")) },
  returns: v.string(),
  handler: async (ctx, args): Promise<string> => {
    const userId = await signedInUser(ctx);
    if (userId === null) throw new Error("Giriş yapmalısın.");
    const { secret, monthly, yearly, site } = config();
    if (!secret || !monthly || !yearly || !site) throw new Error("Ödeme henüz yapılandırılmadı.");
    const existing = await ctx.runQuery(internal.billing.membershipForBilling, { userId });
    const form: Form = {
      mode: "subscription",
      "line_items[0][price]": args.interval === "year" ? yearly : monthly,
      "line_items[0][quantity]": "1",
      success_url: `${site}/membership?paid=1`,
      cancel_url: `${site}/membership`,
      client_reference_id: userId,
      "subscription_data[metadata][userId]": userId,
      allow_promotion_codes: "true",
    };
    if (existing?.stripeCustomerId) form.customer = existing.stripeCustomerId;
    const session = (await stripe("/checkout/sessions", secret, form)) as { url?: string };
    if (!session.url) throw new Error("Ödeme sayfası açılamadı.");
    return session.url;
  },
});

// The Customer Portal: change the card, switch plan, cancel, see invoices.
export const createPortal = action({
  args: {},
  returns: v.string(),
  handler: async (ctx): Promise<string> => {
    const userId = await signedInUser(ctx);
    if (userId === null) throw new Error("Giriş yapmalısın.");
    const { secret, site } = config();
    if (!secret || !site) throw new Error("Ödeme henüz yapılandırılmadı.");
    const membership = await ctx.runQuery(internal.billing.membershipForBilling, { userId });
    if (!membership?.stripeCustomerId) throw new Error("Henüz bir aboneliğin yok.");
    const session = (await stripe("/billing_portal/sessions", secret, {
      customer: membership.stripeCustomerId,
      return_url: `${site}/membership`,
    })) as { url?: string };
    if (!session.url) throw new Error("Üyelik sayfası açılamadı.");
    return session.url;
  },
});

type StripeSubscription = {
  id: string;
  customer: string;
  status: string;
  cancel_at_period_end?: boolean;
  current_period_end?: number;
  metadata?: { userId?: string };
  items?: { data?: { current_period_end?: number; price?: { recurring?: { interval?: string } } }[] };
};

function toStatus(status: string): "active" | "trialing" | "past_due" | "canceled" | null {
  if (status === "active" || status === "trialing" || status === "past_due") return status;
  // "incomplete" is a payment that hasn't gone through yet: nothing to give.
  if (status === "incomplete") return null;
  return "canceled";
}

// One subscription's state, as the webhook learned it.
export const applyStripeSubscription = internalAction({
  args: { subscriptionJson: v.string(), userId: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const subscription = JSON.parse(args.subscriptionJson) as StripeSubscription;
    const status = toStatus(subscription.status);
    if (status === null) return null;
    const item = subscription.items?.data?.[0];
    const interval = item?.price?.recurring?.interval;
    // Newer API versions keep the period on the item, older ones on the subscription.
    const end = item?.current_period_end ?? subscription.current_period_end;
    const claimed = args.userId ?? subscription.metadata?.userId;
    await ctx.runMutation(internal.plus.applySubscription, {
      userId: claimed as Id<"users"> | undefined,
      stripeCustomerId: subscription.customer,
      stripeSubscriptionId: subscription.id,
      status,
      interval: interval === "year" ? "year" : interval === "month" ? "month" : undefined,
      currentPeriodEnd: end ? end * 1000 : undefined,
      cancelAtPeriodEnd: subscription.cancel_at_period_end === true,
    });
    return null;
  },
});

// A finished Checkout: the subscription it made, read back from Stripe.
export const syncCheckout = internalAction({
  args: { subscriptionId: v.string(), userId: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { secret } = config();
    if (!secret) return null;
    const subscription = await stripe(`/subscriptions/${encodeURIComponent(args.subscriptionId)}`, secret);
    await ctx.runAction(internal.billing.applyStripeSubscription, {
      subscriptionJson: JSON.stringify(subscription),
      userId: args.userId,
    });
    return null;
  },
});
