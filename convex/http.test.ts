/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { TestConvex } from "convex-test";
import schema from "./schema";
import { setupTest, signInAsNewUser } from "./testUtils.test";
import { signStripePayload } from "./stripeSignature";

const modules = import.meta.glob("./**/*.ts");
const SECRET = "whsec_http";
const FAR_FUTURE_S = 4_000_000_000;

beforeEach(() => {
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", SECRET);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function setup() {
  const { t, authApi } = setupTest(modules);
  const { t: asMember, userId } = await signInAsNewUser(t, authApi);
  return { t, asMember, userId };
}

async function signedHeaders(payload: string, secret = SECRET, at = Math.floor(Date.now() / 1000)) {
  return { "stripe-signature": `t=${at},v1=${await signStripePayload(payload, at, secret)}`, "content-type": "application/json" };
}

function subscriptionEvent(
  userId: Id<"users"> | undefined,
  over: { eventId?: string; created?: number; status?: string; type?: string; cancelAtPeriodEnd?: boolean; subId?: string } = {},
) {
  return JSON.stringify({
    id: over.eventId ?? "evt_1",
    created: over.created ?? 1_000,
    type: over.type ?? "customer.subscription.updated",
    data: {
      object: {
        id: over.subId ?? "sub_1",
        customer: "cus_1",
        status: over.status ?? "active",
        cancel_at_period_end: over.cancelAtPeriodEnd ?? false,
        metadata: userId ? { userId } : {},
        items: { data: [{ current_period_end: FAR_FUTURE_S, price: { recurring: { interval: "month" } } }] },
      },
    },
  });
}

describe("POST /stripe/webhook: refusing", () => {
  test("503 when no signing secret is configured, whatever the body", async () => {
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");
    const { t } = await setup();
    const res = await t.fetch("/stripe/webhook", { method: "POST", body: "{}" });
    expect(res.status).toBe(503);
  });

  test("400 for a missing, wrong-secret, tampered or stale signature, and nothing is stored", async () => {
    const { t, userId } = await setup();
    const body = subscriptionEvent(userId);
    const good = await signedHeaders(body);
    const cases: [string, string, Record<string, string>][] = [
      ["no header", body, {}],
      ["wrong secret", body, await signedHeaders(body, "whsec_other")],
      ["tampered body", body.replace("active", "canceled"), good],
      ["stale timestamp", body, await signedHeaders(body, SECRET, Math.floor(Date.now() / 1000) - 3600)],
      ["garbage header", body, { "stripe-signature": "nope" }],
    ];
    for (const [, payload, headers] of cases) {
      const res = await t.fetch("/stripe/webhook", { method: "POST", body: payload, headers });
      expect(res.status).toBe(400);
    }
    expect(await t.run((ctx) => ctx.db.query("memberships").collect())).toHaveLength(0);
    expect(await t.run((ctx) => ctx.db.query("stripeEvents").collect())).toHaveLength(0);
  });

  test.each([
    ["not JSON", "not json"],
    ["no event id", JSON.stringify({ created: 1, type: "x", data: { object: {} } })],
    ["created not a number", JSON.stringify({ id: "e", created: "1", type: "x", data: { object: {} } })],
    ["no type", JSON.stringify({ id: "e", created: 1, data: { object: {} } })],
    ["no data object", JSON.stringify({ id: "e", created: 1, type: "x" })],
  ])("400 for a correctly signed but malformed body: %s", async (_name, body) => {
    const { t } = await setup();
    const res = await t.fetch("/stripe/webhook", { method: "POST", body, headers: await signedHeaders(body) });
    expect(res.status).toBe(400);
  });

  test("the route is POST only", async () => {
    const { t } = await setup();
    const res = await t.fetch("/stripe/webhook", { method: "GET" });
    expect(res.status).toBe(404);
  });
});

describe("POST /stripe/webhook: events", () => {
  async function post(t: TestConvex<typeof schema>, body: string) {
    return await t.fetch("/stripe/webhook", { method: "POST", body, headers: await signedHeaders(body) });
  }

  test("subscription.created gives Plus to the member named in the metadata", async () => {
    const { t, asMember, userId } = await setup();
    const res = await post(t, subscriptionEvent(userId, { type: "customer.subscription.created" }));
    expect(res.status).toBe(200);
    expect(await asMember.query(api.plus.mine, {})).toMatchObject({
      isPlus: true,
      status: "active",
      provider: "stripe",
      interval: "month",
      currentPeriodEnd: FAR_FUTURE_S * 1000,
      cancelAtPeriodEnd: false,
    });
  });

  test("updated sets cancel-at-period-end without ending Plus; deleted ends it", async () => {
    const { t, asMember, userId } = await setup();
    await post(t, subscriptionEvent(userId, { eventId: "evt_1", created: 1_000 }));
    await post(t, subscriptionEvent(userId, { eventId: "evt_2", created: 2_000, cancelAtPeriodEnd: true }));
    expect(await asMember.query(api.plus.mine, {})).toMatchObject({ isPlus: true, cancelAtPeriodEnd: true, status: "active" });

    await post(t, subscriptionEvent(userId, { eventId: "evt_3", created: 3_000, status: "canceled", type: "customer.subscription.deleted" }));
    expect(await asMember.query(api.plus.mine, {})).toMatchObject({ isPlus: false, status: "canceled" });
  });

  test("a redelivered event is acknowledged and applied once", async () => {
    const { t, asMember, userId } = await setup();
    const first = subscriptionEvent(userId, { eventId: "evt_1", created: 1_000 });
    const cancel = subscriptionEvent(userId, { eventId: "evt_2", created: 2_000, status: "canceled", type: "customer.subscription.deleted" });
    expect((await post(t, first)).status).toBe(200);
    expect((await post(t, cancel)).status).toBe(200);
    // Stripe retries the first one later.
    expect((await post(t, first)).status).toBe(200);
    expect((await post(t, cancel)).status).toBe(200);
    expect((await asMember.query(api.plus.mine, {})).status).toBe("canceled");
    expect(await t.run((ctx) => ctx.db.query("stripeEvents").collect())).toHaveLength(2);
    expect(await t.run((ctx) => ctx.db.query("memberships").collect())).toHaveLength(1);
  });

  test("a late older event (new event id) cannot undo a newer state", async () => {
    const { t, asMember, userId } = await setup();
    await post(t, subscriptionEvent(userId, { eventId: "evt_new", created: 5_000, status: "canceled", type: "customer.subscription.deleted" }));
    await post(t, subscriptionEvent(userId, { eventId: "evt_old", created: 4_000, status: "active" }));
    expect((await asMember.query(api.plus.mine, {})).isPlus).toBe(false);
  });

  test("events of other types are acknowledged and change nothing", async () => {
    const { t } = await setup();
    for (const type of ["invoice.paid", "customer.created", "payment_intent.succeeded"]) {
      const res = await post(t, JSON.stringify({ id: `evt_${type}`, created: 1, type, data: { object: { id: "x" } } }));
      expect(res.status).toBe(200);
    }
    expect(await t.run((ctx) => ctx.db.query("memberships").collect())).toHaveLength(0);
    expect(await t.run((ctx) => ctx.db.query("stripeEvents").collect())).toHaveLength(0);
  });

  test("an incomplete subscription is acknowledged but gives nothing", async () => {
    const { t, userId } = await setup();
    const res = await post(t, subscriptionEvent(userId, { status: "incomplete" }));
    expect(res.status).toBe(200);
    expect(await t.run((ctx) => ctx.db.query("memberships").collect())).toHaveLength(0);
  });

  test("a subscription without a member (no metadata, unknown customer) is acknowledged and ignored", async () => {
    const { t } = await setup();
    const res = await post(t, subscriptionEvent(undefined));
    expect(res.status).toBe(200);
    expect(await t.run((ctx) => ctx.db.query("memberships").collect())).toHaveLength(0);
  });

  test("checkout.session.completed reads the subscription back from Stripe and ties it to client_reference_id", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
    const stripeSubscription = {
      id: "sub_9",
      customer: "cus_9",
      status: "trialing",
      cancel_at_period_end: false,
      items: { data: [{ current_period_end: FAR_FUTURE_S, price: { recurring: { interval: "year" } } }] },
    };
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(stripeSubscription), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { t, asMember, userId } = await setup();

    const body = JSON.stringify({
      id: "evt_co",
      created: 10,
      type: "checkout.session.completed",
      data: { object: { subscription: "sub_9", client_reference_id: userId } },
    });
    expect((await post(t, body)).status).toBe(200);
    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    expect(url).toBe("https://api.stripe.com/v1/subscriptions/sub_9");
    expect(await asMember.query(api.plus.mine, {})).toMatchObject({ isPlus: true, status: "trialing", interval: "year" });
  });

  test("a one-off checkout (no subscription) does not call Stripe", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { t } = await setup();
    const body = JSON.stringify({ id: "evt_one", created: 10, type: "checkout.session.completed", data: { object: { subscription: null } } });
    expect((await post(t, body)).status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
