/// <reference types="vite/client" />
import { afterEach, describe, expect, test, vi } from "vitest";
import type { TestConvex } from "convex-test";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");
const MIN = 60_000;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function stripeEnv() {
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
  vi.stubEnv("STRIPE_PRICE_MONTHLY", "price_month");
  vi.stubEnv("STRIPE_PRICE_YEARLY", "price_year");
  vi.stubEnv("SITE_URL", "https://booktions.test/");
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

async function member() {
  const { t, authApi } = setupTest(modules);
  const user = await signInAsNewUser(t, authApi);
  return { t, authApi, asMember: user.t, userId: user.userId };
}

function pay(t: TestConvex<typeof schema>, userId: Id<"users">, over: Record<string, unknown> = {}) {
  return t.mutation(internal.plus.applySubscription, {
    userId,
    stripeCustomerId: "cus_1",
    stripeSubscriptionId: "sub_1",
    status: "active",
    cancelAtPeriodEnd: false,
    ...over,
  });
}

function formOf(init: RequestInit) {
  return new URLSearchParams(String(init.body));
}

describe("billing.membershipForBilling", () => {
  test("null without a membership", async () => {
    const { t, userId } = await member();
    expect(await t.query(internal.billing.membershipForBilling, { userId })).toBeNull();
  });

  test.each([
    ["active", true],
    ["trialing", true],
    ["past_due", true],
    ["canceled", false],
  ] as const)("a %s Stripe subscription: paying=%s", async (status, paying) => {
    const { t, userId } = await member();
    await pay(t, userId, { status });
    expect(await t.query(internal.billing.membershipForBilling, { userId })).toEqual({
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: "sub_1",
      status,
      paying,
    });
  });

  test("a grant is not 'paying' unless a live Stripe subscription sits behind it", async () => {
    const { t, userId } = await member();
    const rowId = await t.run((ctx) =>
      ctx.db.insert("memberships", { userId, status: "granted", provider: "admin", createdAt: 1, updatedAt: 1 }),
    );
    expect(await t.query(internal.billing.membershipForBilling, { userId })).toEqual({
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      status: "granted",
      paying: false,
    });
    await t.run((ctx) =>
      ctx.db.patch(rowId, { stripeCustomerId: "cus_1", stripeSubscriptionId: "sub_1", stripeState: { status: "past_due", cancelAtPeriodEnd: false } }),
    );
    expect(await t.query(internal.billing.membershipForBilling, { userId })).toMatchObject({ status: "granted", paying: true, stripeSubscriptionId: "sub_1" });
    await t.run((ctx) => ctx.db.patch(rowId, { stripeState: { status: "canceled", cancelAtPeriodEnd: false } }));
    expect((await t.query(internal.billing.membershipForBilling, { userId }))?.paying).toBe(false);
  });
});

describe("billing.claimPrices / storePrices", () => {
  const price = { amount: 990, currency: "try" };

  test("the first caller gets the go-ahead; callers during the claim window get the empty answer", async () => {
    const { t } = await member();
    expect(await t.mutation(internal.billing.claimPrices, {})).toEqual({ refresh: true, month: null, year: null });
    expect(await t.mutation(internal.billing.claimPrices, {})).toEqual({ refresh: false, month: null, year: null });
    expect(await t.run((ctx) => ctx.db.query("planPrices").collect())).toHaveLength(1);
  });

  test("a claim that was never stored is taken over after 15 seconds, and only once", async () => {
    const { t } = await member();
    await t.mutation(internal.billing.claimPrices, {});
    await t.run(async (ctx) => {
      const row = (await ctx.db.query("planPrices").first())!;
      await ctx.db.patch(row._id, { claimedAt: Date.now() - 16_000 });
    });
    expect((await t.mutation(internal.billing.claimPrices, {})).refresh).toBe(true);
    expect((await t.mutation(internal.billing.claimPrices, {})).refresh).toBe(false);
  });

  test("storing makes the prices fresh for 10 minutes, then one caller refreshes", async () => {
    const { t } = await member();
    await t.mutation(internal.billing.claimPrices, {});
    await t.mutation(internal.billing.storePrices, { month: price, year: { amount: 9900, currency: "try" } });
    expect(await t.mutation(internal.billing.claimPrices, {})).toEqual({ refresh: false, month: price, year: { amount: 9900, currency: "try" } });

    const age = async (ms: number) =>
      t.run(async (ctx) => {
        const row = (await ctx.db.query("planPrices").first())!;
        await ctx.db.patch(row._id, { fetchedAt: Date.now() - ms, claimedAt: Date.now() - ms });
      });
    await age(10 * MIN - 5_000);
    expect((await t.mutation(internal.billing.claimPrices, {})).refresh).toBe(false);
    await age(10 * MIN + 1);
    // Stale prices are still handed out while one caller refreshes.
    expect(await t.mutation(internal.billing.claimPrices, {})).toEqual({ refresh: true, month: price, year: { amount: 9900, currency: "try" } });
    expect((await t.mutation(internal.billing.claimPrices, {})).refresh).toBe(false);
  });

  test("a partial answer (one price missing) is retried after a minute, not ten", async () => {
    const { t } = await member();
    await t.mutation(internal.billing.claimPrices, {});
    await t.mutation(internal.billing.storePrices, { month: price, year: null });
    const age = async (ms: number) =>
      t.run(async (ctx) => {
        const row = (await ctx.db.query("planPrices").first())!;
        await ctx.db.patch(row._id, { fetchedAt: Date.now() - ms, claimedAt: Date.now() - ms });
      });
    await age(59_000);
    expect((await t.mutation(internal.billing.claimPrices, {})).refresh).toBe(false);
    await age(61_000);
    expect((await t.mutation(internal.billing.claimPrices, {})).refresh).toBe(true);
  });

  test("storePrices updates the single row, or creates it when none exists", async () => {
    const { t } = await member();
    await t.mutation(internal.billing.storePrices, { month: price, year: null });
    await t.mutation(internal.billing.storePrices, { month: null, year: price });
    const rows = await t.run((ctx) => ctx.db.query("planPrices").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ month: null, year: price });
    expect(rows[0].fetchedAt).toBeGreaterThan(0);
  });
});

describe("billing.plans", () => {
  test("not configured: no Stripe call, nothing stored", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { t } = await member();
    for (const missing of ["STRIPE_SECRET_KEY", "STRIPE_PRICE_MONTHLY", "STRIPE_PRICE_YEARLY"]) {
      stripeEnv();
      vi.stubEnv(missing, "");
      expect(await t.action(api.billing.plans, {})).toEqual({ configured: false, month: null, year: null });
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await t.run((ctx) => ctx.db.query("planPrices").collect())).toHaveLength(0);
  });

  test("one price failing yields configured:false, still shows the other, and the failure is cached only briefly", async () => {
    stripeEnv();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi.fn(async (url: string) =>
      url.includes("price_year") ? json({ error: { message: "nope" } }, 404) : json({ unit_amount: 990, currency: "try" }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { t } = await member();
    expect(await t.action(api.billing.plans, {})).toEqual({ configured: false, month: { amount: 990, currency: "try" }, year: null });
    // Within the minute: served from the stored row, no new Stripe calls.
    expect(await t.action(api.billing.plans, {})).toMatchObject({ configured: false, year: null });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await t.run(async (ctx) => {
      const row = (await ctx.db.query("planPrices").first())!;
      await ctx.db.patch(row._id, { fetchedAt: Date.now() - 2 * MIN, claimedAt: Date.now() - 2 * MIN });
    });
    fetchMock.mockImplementation(async (url: string) => json({ unit_amount: url.includes("price_year") ? 9900 : 990, currency: "try" }));
    expect(await t.action(api.billing.plans, {})).toMatchObject({ configured: true, year: { amount: 9900, currency: "try" } });
  });

  test("a price without an amount or currency counts as unreadable; ids are URL-encoded in the request", async () => {
    stripeEnv();
    vi.stubEnv("STRIPE_PRICE_MONTHLY", "price/with space");
    const fetchMock = vi.fn(async (url: string) =>
      url.includes("price_year") ? json({ unit_amount: 100 }) : json({ unit_amount: 0, currency: "try" }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { t } = await member();
    const result = await t.action(api.billing.plans, {});
    // A zero amount is a real (free) price; a missing currency is not.
    expect(result).toEqual({ configured: false, month: { amount: 0, currency: "try" }, year: null });
    const urls = fetchMock.mock.calls.map((c) => (c as unknown as [string])[0]);
    expect(urls).toContain("https://api.stripe.com/v1/prices/price%2Fwith%20space");
  });

  test("works for signed-out visitors and reads with the secret key", async () => {
    stripeEnv();
    const fetchMock = vi.fn(async () => json({ unit_amount: 1, currency: "try" }));
    vi.stubGlobal("fetch", fetchMock);
    const { t } = await member();
    await t.action(api.billing.plans, {});
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.method).toBe("GET");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer sk_test_x");
  });
});

describe("billing.createCheckout", () => {
  test("signed out and unconfigured are refused without calling Stripe", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { t, asMember } = await member();
    stripeEnv();
    await expect(t.action(api.billing.createCheckout, { interval: "month" })).rejects.toThrow();
    for (const missing of ["STRIPE_SECRET_KEY", "STRIPE_PRICE_MONTHLY", "STRIPE_PRICE_YEARLY", "SITE_URL"]) {
      stripeEnv();
      vi.stubEnv(missing, "");
      await expect(asMember.action(api.billing.createCheckout, { interval: "month" })).rejects.toThrow();
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("sends the right price per interval, ties the session to the user and reuses the Stripe customer", async () => {
    stripeEnv();
    const fetchMock = vi.fn(async () => json({ url: "https://checkout.test/s" }));
    vi.stubGlobal("fetch", fetchMock);
    const { t, asMember, userId } = await member();

    await asMember.action(api.billing.createCheckout, { interval: "year" });
    let [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.stripe.com/v1/checkout/sessions");
    expect(init.method).toBe("POST");
    let form = formOf(init);
    expect(form.get("mode")).toBe("subscription");
    expect(form.get("line_items[0][price]")).toBe("price_year");
    expect(form.get("client_reference_id")).toBe(userId);
    expect(form.get("subscription_data[metadata][userId]")).toBe(userId);
    // A trailing slash on SITE_URL does not double up.
    expect(form.get("success_url")).toBe("https://booktions.test/membership?paid=1");
    expect(form.get("cancel_url")).toBe("https://booktions.test/membership");
    expect(form.has("customer")).toBe(false);

    await asMember.action(api.billing.createCheckout, { interval: "month" });
    form = formOf((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1]);
    expect(form.get("line_items[0][price]")).toBe("price_month");

    // A returning customer (earlier subscription ended) is not duplicated in Stripe.
    await pay(t, userId, { status: "canceled" });
    await asMember.action(api.billing.createCheckout, { interval: "month" });
    [url, init] = fetchMock.mock.calls[2] as unknown as [string, RequestInit];
    expect(formOf(init).get("customer")).toBe("cus_1");
  });

  test("a Stripe failure or a response without a url throws", async () => {
    stripeEnv();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi.fn(async () => json({ error: { message: "bad" } }, 400));
    vi.stubGlobal("fetch", fetchMock);
    const { asMember } = await member();
    await expect(asMember.action(api.billing.createCheckout, { interval: "month" })).rejects.toThrow();
    fetchMock.mockImplementation(async () => json({}));
    await expect(asMember.action(api.billing.createCheckout, { interval: "month" })).rejects.toThrow();
  });
});

describe("billing.createPortal", () => {
  test("signed out, unconfigured, or without a Stripe customer: refused, Stripe not called", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { t, asMember, userId } = await member();
    stripeEnv();
    await expect(t.action(api.billing.createPortal, {})).rejects.toThrow();
    // No membership at all, then a membership row without customer (a grant).
    await expect(asMember.action(api.billing.createPortal, {})).rejects.toThrow();
    await t.run((ctx) => ctx.db.insert("memberships", { userId, status: "granted", provider: "admin", createdAt: 1, updatedAt: 1 }));
    await expect(asMember.action(api.billing.createPortal, {})).rejects.toThrow();
    for (const missing of ["STRIPE_SECRET_KEY", "SITE_URL"]) {
      stripeEnv();
      vi.stubEnv(missing, "");
      await expect(asMember.action(api.billing.createPortal, {})).rejects.toThrow();
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("opens the portal for the stored customer and returns to the membership page", async () => {
    stripeEnv();
    const fetchMock = vi.fn(async () => json({ url: "https://portal.test/p" }));
    vi.stubGlobal("fetch", fetchMock);
    const { t, asMember, userId } = await member();
    await pay(t, userId, { status: "canceled" }); // a lapsed subscriber still has invoices to see
    await expect(asMember.action(api.billing.createPortal, {})).resolves.toBe("https://portal.test/p");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.stripe.com/v1/billing_portal/sessions");
    expect(formOf(init).get("customer")).toBe("cus_1");
    expect(formOf(init).get("return_url")).toBe("https://booktions.test/membership");
  });

  test("never opens another member's customer", async () => {
    stripeEnv();
    const fetchMock = vi.fn(async () => json({ url: "https://portal.test/p" }));
    vi.stubGlobal("fetch", fetchMock);
    const { t, authApi, userId } = await member();
    await pay(t, userId);
    const stranger = await signInAsNewUser(t, authApi);
    await expect(stranger.t.action(api.billing.createPortal, {})).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("Stripe failure or a response without a url throws", async () => {
    stripeEnv();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi.fn(async () => json({}, 200));
    vi.stubGlobal("fetch", fetchMock);
    const { t, asMember, userId } = await member();
    await pay(t, userId);
    await expect(asMember.action(api.billing.createPortal, {})).rejects.toThrow();
    fetchMock.mockImplementation(async () => json({ error: { message: "x" } }, 500));
    await expect(asMember.action(api.billing.createPortal, {})).rejects.toThrow();
  });
});

describe("billing.applyStripeSubscription", () => {
  function sub(over: Record<string, unknown> = {}) {
    return JSON.stringify({
      id: "sub_1",
      customer: "cus_1",
      status: "active",
      cancel_at_period_end: false,
      metadata: {},
      items: { data: [{ current_period_end: 2_000_000_000, price: { recurring: { interval: "month" } } }] },
      ...over,
    });
  }

  test("maps seconds to ms, reads interval and period end from the item, and the user from metadata", async () => {
    const { t, asMember, userId } = await member();
    await t.action(internal.billing.applyStripeSubscription, { subscriptionJson: sub({ metadata: { userId } }) });
    expect(await asMember.query(api.plus.mine, {})).toMatchObject({
      isPlus: true,
      status: "active",
      interval: "month",
      currentPeriodEnd: 2_000_000_000_000,
      cancelAtPeriodEnd: false,
    });
  });

  test("an older API shape keeps the period on the subscription; the item wins when both exist", async () => {
    const { t, asMember, userId } = await member();
    await t.action(internal.billing.applyStripeSubscription, {
      subscriptionJson: sub({ metadata: { userId }, items: { data: [] }, current_period_end: 1_900_000_000 }),
    });
    expect((await asMember.query(api.plus.mine, {})).currentPeriodEnd).toBe(1_900_000_000_000);
    await t.action(internal.billing.applyStripeSubscription, { subscriptionJson: sub({ current_period_end: 1_000 }) });
    expect((await asMember.query(api.plus.mine, {})).currentPeriodEnd).toBe(2_000_000_000_000);
  });

  test("the explicit user (from Checkout) beats the metadata, and cancel_at_period_end is only true when true", async () => {
    const { t, authApi, userId } = await member();
    const other = await signInAsNewUser(t, authApi);
    await t.action(internal.billing.applyStripeSubscription, {
      subscriptionJson: sub({ metadata: { userId: other.userId }, cancel_at_period_end: true }),
      userId,
    });
    const rows = await t.run((ctx) => ctx.db.query("memberships").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId, cancelAtPeriodEnd: true });
    await t.action(internal.billing.applyStripeSubscription, { subscriptionJson: sub({ cancel_at_period_end: "yes" }) });
    expect((await t.run((ctx) => ctx.db.query("memberships").collect()))[0].cancelAtPeriodEnd).toBe(false);
  });

  test.each([
    ["active", "active"],
    ["trialing", "trialing"],
    ["past_due", "past_due"],
    ["canceled", "canceled"],
    ["unpaid", "canceled"],
    ["incomplete_expired", "canceled"],
    ["paused", "canceled"],
  ] as const)("Stripe status %s is stored as %s", async (stripeStatus, stored) => {
    const { t, userId } = await member();
    await t.action(internal.billing.applyStripeSubscription, { subscriptionJson: sub({ status: stripeStatus, metadata: { userId } }) });
    expect((await t.run((ctx) => ctx.db.query("memberships").collect()))[0].status).toBe(stored);
  });

  test("'incomplete' (payment not through yet) gives nothing and does not record the event", async () => {
    const { t, userId } = await member();
    await t.action(internal.billing.applyStripeSubscription, {
      subscriptionJson: sub({ status: "incomplete", metadata: { userId } }),
      eventId: "evt_1",
      eventAt: 5,
    });
    expect(await t.run((ctx) => ctx.db.query("memberships").collect())).toHaveLength(0);
    expect(await t.run((ctx) => ctx.db.query("stripeEvents").collect())).toHaveLength(0);
  });

  test("an unknown interval is stored as none; the interval 'year' maps through", async () => {
    const { t, userId } = await member();
    const items = (interval: string) => ({ data: [{ current_period_end: 2_000_000_000, price: { recurring: { interval } } }] });
    await t.action(internal.billing.applyStripeSubscription, { subscriptionJson: sub({ metadata: { userId }, items: items("week") }) });
    expect((await t.run((ctx) => ctx.db.query("memberships").collect()))[0].interval).toBeUndefined();
    await t.action(internal.billing.applyStripeSubscription, { subscriptionJson: sub({ items: items("year") }) });
    expect((await t.run((ctx) => ctx.db.query("memberships").collect()))[0].interval).toBe("year");
  });

  test("event ids reach the dedupe: the same event twice is applied once", async () => {
    const { t, asMember, userId } = await member();
    const args = { eventId: "evt_1", eventAt: 10_000 };
    await t.action(internal.billing.applyStripeSubscription, { subscriptionJson: sub({ metadata: { userId } }), ...args });
    await t.action(internal.billing.applyStripeSubscription, { subscriptionJson: sub({ status: "canceled" }), ...args });
    expect((await asMember.query(api.plus.mine, {})).status).toBe("active");
  });

  test("invalid JSON throws and stores nothing", async () => {
    const { t } = await member();
    await expect(t.action(internal.billing.applyStripeSubscription, { subscriptionJson: "{nope" })).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("memberships").collect())).toHaveLength(0);
  });
});

describe("billing.syncCheckout", () => {
  const remote = {
    id: "sub_9",
    customer: "cus_9",
    status: "active",
    cancel_at_period_end: false,
    items: { data: [{ current_period_end: 2_000_000_000, price: { recurring: { interval: "year" } } }] },
  };

  test("reads the subscription from Stripe by (encoded) id and applies it to the checkout's user", async () => {
    stripeEnv();
    const fetchMock = vi.fn(async () => json(remote));
    vi.stubGlobal("fetch", fetchMock);
    const { t, asMember, userId } = await member();
    await t.action(internal.billing.syncCheckout, { subscriptionId: "sub 9", userId, eventId: "evt_c", eventAt: 1 });
    expect(fetchMock.mock.calls[0]).toEqual(["https://api.stripe.com/v1/subscriptions/sub%209", expect.objectContaining({ method: "GET" })]);
    expect(await asMember.query(api.plus.mine, {})).toMatchObject({ isPlus: true, interval: "year" });
    expect(await t.run((ctx) => ctx.db.query("stripeEvents").collect())).toHaveLength(1);
  });

  test("without a Stripe key it does nothing", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    const { t, userId } = await member();
    await t.action(internal.billing.syncCheckout, { subscriptionId: "sub_9", userId });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await t.run((ctx) => ctx.db.query("memberships").collect())).toHaveLength(0);
  });

  test("a Stripe error throws so the webhook is retried, and nothing is stored", async () => {
    stripeEnv();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: { message: "x" } }, 500)));
    const { t, userId } = await member();
    await expect(t.action(internal.billing.syncCheckout, { subscriptionId: "sub_9", userId, eventId: "evt_c" })).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("memberships").collect())).toHaveLength(0);
    expect(await t.run((ctx) => ctx.db.query("stripeEvents").collect())).toHaveLength(0);
  });
});

describe("billing.cancelForUser", () => {
  test("deletes the subscription at Stripe and leaves the local membership to the webhook", async () => {
    stripeEnv();
    const fetchMock = vi.fn(async () => json({}));
    vi.stubGlobal("fetch", fetchMock);
    const { t, userId } = await member();
    await pay(t, userId);
    await t.action(internal.billing.cancelForUser, { userId });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.stripe.com/v1/subscriptions/sub_1");
    expect(init.method).toBe("DELETE");
    expect((await t.run((ctx) => ctx.db.query("memberships").collect()))[0].status).toBe("active");
  });

  test("skips members without a subscription id, with a canceled one, or without a key", async () => {
    stripeEnv();
    const fetchMock = vi.fn(async () => json({}));
    vi.stubGlobal("fetch", fetchMock);
    const { t, authApi, userId } = await member();
    await t.action(internal.billing.cancelForUser, { userId });

    await pay(t, userId, { status: "canceled" });
    await t.action(internal.billing.cancelForUser, { userId });

    const granted = await signInAsNewUser(t, authApi);
    await t.run((ctx) => ctx.db.insert("memberships", { userId: granted.userId, status: "granted", provider: "admin", createdAt: 1, updatedAt: 1 }));
    await t.action(internal.billing.cancelForUser, { userId: granted.userId });

    const payer = await signInAsNewUser(t, authApi);
    await pay(t, payer.userId, { stripeCustomerId: "cus_2", stripeSubscriptionId: "sub_2" });
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    await t.action(internal.billing.cancelForUser, { userId: payer.userId });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("a granted member with a live card subscription behind it is cancelled at Stripe too", async () => {
    stripeEnv();
    const fetchMock = vi.fn<(url: string) => Promise<Response>>(async () => json({}));
    vi.stubGlobal("fetch", fetchMock);
    const { t, userId } = await member();
    await t.run((ctx) =>
      ctx.db.insert("memberships", {
        userId,
        status: "granted",
        provider: "admin",
        createdAt: 1,
        updatedAt: 1,
        stripeCustomerId: "cus_1",
        stripeSubscriptionId: "sub_7",
        stripeState: { status: "active", cancelAtPeriodEnd: false },
      }),
    );
    await t.action(internal.billing.cancelForUser, { userId });
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://api.stripe.com/v1/subscriptions/sub_7");
  });

  test("Stripe 404 counts as done; 5xx and network errors throw", async () => {
    stripeEnv();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi.fn<() => Promise<Response>>(async () => json({}, 404));
    vi.stubGlobal("fetch", fetchMock);
    const { t, userId } = await member();
    await pay(t, userId);
    await expect(t.action(internal.billing.cancelForUser, { userId })).resolves.toBeNull();
    fetchMock.mockImplementation(async () => json({}, 500));
    await expect(t.action(internal.billing.cancelForUser, { userId })).rejects.toThrow();
    fetchMock.mockImplementation(async () => {
      throw new Error("offline");
    });
    await expect(t.action(internal.billing.cancelForUser, { userId })).rejects.toThrow();
  });
});
