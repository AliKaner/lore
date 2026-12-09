/// <reference types="vite/client" />
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

async function member() {
  const { t, authApi } = setupTest(modules);
  const { t: asMember, userId } = await signInAsNewUser(t, authApi);
  return { t, authApi, asMember, userId };
}

const DAY = 86_400_000;

// A webhook subscription as plus.applySubscription takes it, with overrides.
function subscription(
  over: {
    status?: "active" | "trialing" | "past_due" | "canceled";
    stripeSubscriptionId?: string;
    eventId?: string;
    eventAt?: number;
    currentPeriodEnd?: number;
  } = {},
) {
  return {
    stripeCustomerId: "cus_1",
    stripeSubscriptionId: "sub_1",
    status: "active" as const,
    cancelAtPeriodEnd: false,
    currentPeriodEnd: 4_000_000_000_000,
    ...over,
  };
}

function stripeEnv() {
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
  vi.stubEnv("STRIPE_PRICE_MONTHLY", "price_month");
  vi.stubEnv("STRIPE_PRICE_YEARLY", "price_year");
  vi.stubEnv("SITE_URL", "https://booktions.test");
}

describe("webhook ordering and repeats", () => {
  test("an older event arriving after a newer one changes nothing", async () => {
    const { t, asMember, userId } = await member();
    await t.mutation(internal.plus.applySubscription, { userId, ...subscription({ eventId: "evt_1", eventAt: 100 }) });
    await t.mutation(internal.plus.applySubscription, subscription({ status: "canceled", eventId: "evt_3", eventAt: 300 }));
    expect((await asMember.query(api.plus.mine, {})).isPlus).toBe(false);

    // The "updated (active)" from before the deletion shows up late.
    await t.mutation(internal.plus.applySubscription, subscription({ status: "active", eventId: "evt_2", eventAt: 200 }));
    expect(await asMember.query(api.plus.mine, {})).toMatchObject({ isPlus: false, status: "canceled" });

    // Same second as the deletion: an ended subscription stays ended.
    await t.mutation(internal.plus.applySubscription, subscription({ status: "active", eventId: "evt_4", eventAt: 300 }));
    expect((await asMember.query(api.plus.mine, {})).isPlus).toBe(false);

    // A newer event does apply.
    await t.mutation(internal.plus.applySubscription, subscription({ status: "active", eventId: "evt_5", eventAt: 400 }));
    expect((await asMember.query(api.plus.mine, {})).isPlus).toBe(true);
  });

  test("an event delivered twice is applied once", async () => {
    const { t, asMember, userId } = await member();
    await t.mutation(internal.plus.applySubscription, { userId, ...subscription({ eventId: "evt_a", eventAt: 100 }) });
    await t.mutation(internal.plus.applySubscription, subscription({ status: "past_due", eventId: "evt_b", eventAt: 100 }));
    expect(await asMember.query(api.plus.mine, {})).toMatchObject({ status: "past_due" });

    // evt_a comes again, same second as evt_b: its id is known, so it is dropped.
    await t.mutation(internal.plus.applySubscription, subscription({ status: "active", eventId: "evt_a", eventAt: 100 }));
    expect(await asMember.query(api.plus.mine, {})).toMatchObject({ status: "past_due" });
    expect(await t.run((ctx) => ctx.db.query("stripeEvents").collect())).toHaveLength(2);
  });

  test("another subscription of the same customer ending does not end the stored one", async () => {
    const { t, asMember, userId } = await member();
    await t.mutation(internal.plus.applySubscription, { userId, ...subscription({ stripeSubscriptionId: "sub_new", eventAt: 500 }) });
    await t.mutation(internal.plus.applySubscription, subscription({ stripeSubscriptionId: "sub_old", status: "canceled", eventAt: 600 }));
    expect(await asMember.query(api.plus.mine, {})).toMatchObject({ isPlus: true, status: "active" });
  });

  test("a subscription of a deleted account gives nothing", async () => {
    const { t, userId } = await member();
    await t.run((ctx) => ctx.db.patch(userId, { deletedAt: 1 }));
    await t.mutation(internal.plus.applySubscription, { userId, ...subscription() });
    expect(await t.run((ctx) => ctx.db.query("memberships").collect())).toHaveLength(0);
  });
});

describe("hasPlus and the end of a period", () => {
  test("a lapsed card period stops Plus after a few days of grace; a grant ends on its date", async () => {
    const { t, authApi, asMember, userId } = await member();
    const now = Date.now();
    await t.mutation(internal.plus.applySubscription, { userId, ...subscription({ currentPeriodEnd: now - DAY }) });
    expect((await asMember.query(api.plus.mine, {})).isPlus).toBe(true);

    await t.mutation(internal.plus.applySubscription, subscription({ currentPeriodEnd: now - 10 * DAY }));
    expect(await asMember.query(api.plus.mine, {})).toMatchObject({ isPlus: false, status: "active" });
    // The gate other features use agrees.
    await expect(asMember.mutation(api.users.setTheme, { theme: "ates" })).rejects.toThrow("Bu özellik Booktions Plus üyeleri içindir.");

    const { userId: giftedId, t: asGifted } = await signInAsNewUser(t, authApi);
    await t.run((ctx) =>
      ctx.db.insert("memberships", { userId: giftedId, status: "granted", provider: "admin", currentPeriodEnd: now - 1000, createdAt: now, updatedAt: now }),
    );
    expect((await asGifted.query(api.plus.mine, {})).isPlus).toBe(false);
  });
});

describe("paying", () => {
  test("a second Checkout is refused while a subscription pays; an ended or granted member may pay", async () => {
    stripeEnv();
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ url: "https://checkout.stripe.test/s" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { t, authApi, asMember, userId } = await member();

    await expect(asMember.action(api.billing.createCheckout, { interval: "month" })).resolves.toBe("https://checkout.stripe.test/s");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    for (const status of ["active", "trialing", "past_due"] as const) {
      await t.mutation(internal.plus.applySubscription, { userId, ...subscription({ status, eventAt: Date.now() }) });
      await expect(asMember.action(api.billing.createCheckout, { interval: "year" })).rejects.toThrow("Zaten etkin bir aboneliğin var");
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await t.mutation(internal.plus.applySubscription, subscription({ status: "canceled", eventAt: Date.now() + 1000 }));
    await expect(asMember.action(api.billing.createCheckout, { interval: "year" })).resolves.toBe("https://checkout.stripe.test/s");

    const gifted = await signInAsNewUser(t, authApi);
    await t.run((ctx) =>
      ctx.db.insert("memberships", { userId: gifted.userId, status: "granted", provider: "admin", createdAt: 1, updatedAt: 1 }),
    );
    await expect(gifted.t.action(api.billing.createCheckout, { interval: "month" })).resolves.toBe("https://checkout.stripe.test/s");
  });

  test("a granted member who pays keeps the grant, and Stripe takes over when it ends", async () => {
    const { t, authApi, asMember, userId } = await member();
    const { t: asAdmin, userId: adminId } = await signInAsNewUser(t, authApi);
    await t.run((ctx) => ctx.db.patch(adminId, { isAdmin: true }));
    await asAdmin.mutation(api.plus.grant, { userId });

    await t.mutation(internal.plus.applySubscription, { userId, ...subscription({ eventAt: 100 }) });
    expect(await asMember.query(api.plus.mine, {})).toMatchObject({ isPlus: true, status: "granted", provider: "admin", hasCustomer: true });
    const [row] = await t.run((ctx) => ctx.db.query("memberships").collect());
    expect(row).toMatchObject({ stripeCustomerId: "cus_1", stripeSubscriptionId: "sub_1", stripeState: { status: "active" } });

    // Later card events find the row by subscription and still leave the grant.
    await t.mutation(internal.plus.applySubscription, subscription({ status: "canceled", eventAt: 200 }));
    expect(await asMember.query(api.plus.mine, {})).toMatchObject({ isPlus: true, status: "granted" });
    await t.mutation(internal.plus.applySubscription, subscription({ status: "active", eventAt: 300 }));

    await asAdmin.mutation(api.plus.revoke, { userId });
    expect(await asMember.query(api.plus.mine, {})).toMatchObject({ isPlus: true, status: "active", provider: "stripe" });
  });
});

describe("plans", () => {
  test("Stripe is asked once for a burst of page loads", async () => {
    stripeEnv();
    const fetchMock = vi.fn(async (url: string) =>
      new Response(JSON.stringify({ unit_amount: url.includes("price_year") ? 9900 : 990, currency: "try" }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { t } = await member();

    const first = await t.action(api.billing.plans, {});
    expect(first).toEqual({ configured: true, month: { amount: 990, currency: "try" }, year: { amount: 9900, currency: "try" } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (let i = 0; i < 5; i++) expect(await t.action(api.billing.plans, {})).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("deleting an account ends the subscription", () => {
  async function payingMember() {
    const base = await member();
    await base.t.mutation(internal.plus.applySubscription, { userId: base.userId, ...subscription() });
    return base;
  }

  test("Stripe is told to cancel, then the account and its membership go", async () => {
    stripeEnv();
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { t, userId } = await payingMember();

    await t.action(internal.users.eraseWithBilling, { userId });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.stripe.com/v1/subscriptions/sub_1");
    expect(init.method).toBe("DELETE");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer sk_test_x");
    await t.finishAllScheduledFunctions(() => {});
    expect((await t.run((ctx) => ctx.db.get(userId)))?.deletedAt).toBeTypeOf("number");
    expect(await t.run((ctx) => ctx.db.query("memberships").collect())).toHaveLength(0);
  });

  test("when Stripe refuses, nothing is deleted and it can be tried again", async () => {
    stripeEnv();
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: { message: "boom" } }), { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { t, userId } = await payingMember();

    await expect(t.action(internal.users.eraseWithBilling, { userId })).rejects.toThrow("Aboneliğin iptal edilemedi");
    expect((await t.run((ctx) => ctx.db.get(userId)))?.deletedAt).toBeUndefined();
    expect(await t.run((ctx) => ctx.db.query("memberships").collect())).toHaveLength(1);

    fetchMock.mockImplementation(async () => new Response("{}", { status: 200 }));
    await t.action(internal.users.eraseWithBilling, { userId });
    expect((await t.run((ctx) => ctx.db.get(userId)))?.deletedAt).toBeTypeOf("number");
  });

  test("a network failure blocks too; a subscription Stripe no longer knows does not", async () => {
    stripeEnv();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi.fn<() => Promise<Response>>(async () => {
      throw new Error("offline");
    });
    vi.stubGlobal("fetch", fetchMock);
    const { t, userId } = await payingMember();
    await expect(t.action(internal.users.eraseWithBilling, { userId })).rejects.toThrow("Aboneliğin iptal edilemedi");

    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ error: { code: "resource_missing" } }), { status: 404 }));
    await t.action(internal.users.eraseWithBilling, { userId });
    expect((await t.run((ctx) => ctx.db.get(userId)))?.deletedAt).toBeTypeOf("number");
  });

  test("without a subscription, or without Stripe set up, deletion goes ahead", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    stripeEnv();
    const { t, userId } = await member();
    await t.action(internal.users.eraseWithBilling, { userId });
    expect((await t.run((ctx) => ctx.db.get(userId)))?.deletedAt).toBeTypeOf("number");

    vi.stubEnv("STRIPE_SECRET_KEY", "");
    const other = await payingMember();
    await other.t.action(internal.users.eraseWithBilling, { userId: other.userId });
    expect((await other.t.run((ctx) => ctx.db.get(other.userId)))?.deletedAt).toBeTypeOf("number");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
