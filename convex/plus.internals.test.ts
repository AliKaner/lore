/// <reference types="vite/client" />
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import type { TestConvex } from "convex-test";
import schema from "./schema";
import { isPlusMembership } from "./plus";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");
const DAY = 86_400_000;

afterEach(() => {
  vi.useRealTimers();
});

async function world() {
  const { t, authApi } = setupTest(modules);
  const member = await signInAsNewUser(t, authApi);
  await t.run((ctx) => ctx.runMutation(components.authUsername.public.setUsername, { userId: member.userId, username: "ayse" }));
  const admin = await signInAsNewUser(t, authApi);
  await t.run((ctx) => ctx.db.patch(admin.userId, { isAdmin: true }));
  return { t, authApi, member, admin };
}

function rowOf(t: TestConvex<typeof schema>, userId: Id<"users">) {
  return t.run((ctx) => ctx.db.query("memberships").withIndex("by_user", (q) => q.eq("userId", userId)).unique());
}

function stripeSub(over: Partial<{ stripeCustomerId: string; stripeSubscriptionId: string; status: "active" | "trialing" | "past_due" | "canceled"; eventAt: number; currentPeriodEnd: number; interval: "month" | "year"; cancelAtPeriodEnd: boolean }> = {}) {
  return { stripeCustomerId: "cus_1", stripeSubscriptionId: "sub_1", status: "active" as const, cancelAtPeriodEnd: false, ...over };
}

function membership(over: Partial<Doc<"memberships">>): Doc<"memberships"> {
  return { _id: "m" as Id<"memberships">, _creationTime: 0, userId: "u" as Id<"users">, status: "active", provider: "stripe", createdAt: 0, updatedAt: 0, ...over };
}

describe("isPlusMembership", () => {
  const now = 10 * DAY;
  test.each([
    ["no membership", null, false],
    ["active without an end", membership({}), true],
    ["trialing", membership({ status: "trialing" }), true],
    ["past_due", membership({ status: "past_due" }), true],
    ["canceled", membership({ status: "canceled" }), false],
    ["canceled with a future end", membership({ status: "canceled", currentPeriodEnd: now + DAY }), false],
    ["active, period ends in the future", membership({ currentPeriodEnd: now + 1 }), true],
    ["active, lapsed exactly the 3-day grace", membership({ currentPeriodEnd: now - 3 * DAY }), true],
    ["active, lapsed one ms past the grace", membership({ currentPeriodEnd: now - 3 * DAY - 1 }), false],
    ["past_due gets the same grace", membership({ status: "past_due", currentPeriodEnd: now - 3 * DAY }), true],
    ["granted without an end", membership({ status: "granted", provider: "admin" }), true],
    ["granted, ends exactly now", membership({ status: "granted", provider: "admin", currentPeriodEnd: now }), true],
    ["granted, ended 1 ms ago (no grace)", membership({ status: "granted", provider: "admin", currentPeriodEnd: now - 1 }), false],
  ] as const)("%s", (_name, row, expected) => {
    expect(isPlusMembership(row, now)).toBe(expected);
  });
});

describe("plus.grantByUsername", () => {
  test("an unknown username grants nothing", async () => {
    const { t } = await world();
    expect(await t.mutation(internal.plus.grantByUsername, { username: "yok" })).toEqual({ done: false, reason: "no such user" });
    expect(await t.run((ctx) => ctx.db.query("memberships").collect())).toHaveLength(0);
  });

  test("without days it is open-ended: no end date, nothing scheduled", async () => {
    vi.useFakeTimers();
    const { t, member } = await world();
    expect(await t.mutation(internal.plus.grantByUsername, { username: "@ayse" })).toEqual({ done: true, reason: "" });
    expect(await rowOf(t, member.userId)).toMatchObject({ status: "granted", provider: "admin", cancelAtPeriodEnd: false });
    expect((await rowOf(t, member.userId))?.currentPeriodEnd).toBeUndefined();
    expect(await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect())).toHaveLength(0);
    expect((await member.t.query(api.plus.mine, {})).isPlus).toBe(true);
  });

  test("with days it ends on that day, through the scheduler", async () => {
    vi.useFakeTimers();
    const { t, member } = await world();
    const start = Date.now();
    await t.mutation(internal.plus.grantByUsername, { username: "ayse", days: 7 });
    expect((await rowOf(t, member.userId))?.currentPeriodEnd).toBeCloseTo(start + 7 * DAY, -1);

    vi.advanceTimersByTime(6 * DAY);
    await t.finishInProgressScheduledFunctions();
    expect((await member.t.query(api.plus.mine, {})).isPlus).toBe(true);

    vi.advanceTimersByTime(2 * DAY);
    await t.finishInProgressScheduledFunctions();
    expect(await member.t.query(api.plus.mine, {})).toMatchObject({ isPlus: false, status: "canceled" });
  });

  test("granting again with more days extends it; the first scheduled expiry then does nothing", async () => {
    vi.useFakeTimers();
    const { t, member } = await world();
    await t.mutation(internal.plus.grantByUsername, { username: "ayse", days: 7 });
    const firstEnd = (await rowOf(t, member.userId))?.currentPeriodEnd as number;
    vi.advanceTimersByTime(3 * DAY);
    await t.mutation(internal.plus.grantByUsername, { username: "ayse", days: 30 });
    const extendedEnd = (await rowOf(t, member.userId))?.currentPeriodEnd as number;
    expect(extendedEnd).toBeGreaterThan(firstEnd);

    // What the scheduler runs on day 7, and on day 33.
    await t.mutation(internal.plus.expireGrant, { userId: member.userId, end: firstEnd });
    expect(await member.t.query(api.plus.mine, {})).toMatchObject({ isPlus: true, status: "granted", currentPeriodEnd: extendedEnd });
    await t.mutation(internal.plus.expireGrant, { userId: member.userId, end: extendedEnd });
    expect((await member.t.query(api.plus.mine, {})).isPlus).toBe(false);
  });

  test("an open-ended re-grant removes the end, and the old expiry leaves it alone", async () => {
    vi.useFakeTimers();
    const { t, member } = await world();
    await t.mutation(internal.plus.grantByUsername, { username: "ayse", days: 2 });
    const oldEnd = (await rowOf(t, member.userId))?.currentPeriodEnd as number;
    await t.mutation(internal.plus.grantByUsername, { username: "ayse" });
    await t.mutation(internal.plus.expireGrant, { userId: member.userId, end: oldEnd });
    expect(await member.t.query(api.plus.mine, {})).toMatchObject({ isPlus: true, status: "granted", currentPeriodEnd: null });
  });

  test("someone already paying through Stripe is not overwritten", async () => {
    const { t, member } = await world();
    await t.mutation(internal.plus.applySubscription, { userId: member.userId, ...stripeSub() });
    expect(await t.mutation(internal.plus.grantByUsername, { username: "ayse", days: 5 })).toEqual({ done: false, reason: "already has Plus" });
    expect(await rowOf(t, member.userId)).toMatchObject({ status: "active", provider: "stripe" });
  });

  test("a lapsed subscriber can be granted, and keeps its customer ids", async () => {
    const { t, member } = await world();
    await t.mutation(internal.plus.applySubscription, { userId: member.userId, ...stripeSub({ status: "canceled" }) });
    expect((await t.mutation(internal.plus.grantByUsername, { username: "ayse" })).done).toBe(true);
    expect(await rowOf(t, member.userId)).toMatchObject({ status: "granted", provider: "admin", stripeCustomerId: "cus_1" });
    expect(await t.run((ctx) => ctx.db.query("memberships").collect())).toHaveLength(1);
  });
});

describe("plus.expireGrant", () => {
  const grantRow = (userId: Id<"users">, over: Partial<Doc<"memberships">> = {}) =>
    ({ userId, status: "granted" as const, provider: "admin" as const, createdAt: 1, updatedAt: 1, currentPeriodEnd: 1000, ...over });

  test("ends only the grant it was scheduled for", async () => {
    const { t, member } = await world();
    await t.run((ctx) => ctx.db.insert("memberships", grantRow(member.userId, { currentPeriodEnd: 2000 })));
    await t.mutation(internal.plus.expireGrant, { userId: member.userId, end: 1000 });
    expect((await rowOf(t, member.userId))?.status).toBe("granted");
    await t.mutation(internal.plus.expireGrant, { userId: member.userId, end: 2000 });
    expect((await rowOf(t, member.userId))?.status).toBe("canceled");
  });

  test("leaves a paying (non-granted) member and a member without a row alone", async () => {
    const { t, member, admin } = await world();
    await t.mutation(internal.plus.applySubscription, { userId: member.userId, ...stripeSub({ currentPeriodEnd: 1000 }) });
    await t.mutation(internal.plus.expireGrant, { userId: member.userId, end: 1000 });
    expect((await rowOf(t, member.userId))?.status).toBe("active");
    await expect(t.mutation(internal.plus.expireGrant, { userId: admin.userId, end: 1 })).resolves.toBeNull();
  });

  test.each(["active", "trialing", "past_due"] as const)("hands over to a %s Stripe subscription kept aside", async (status) => {
    const { t, member } = await world();
    await t.run((ctx) =>
      ctx.db.insert("memberships", grantRow(member.userId, { stripeCustomerId: "cus_1", stripeSubscriptionId: "sub_1", stripeState: { status, interval: "year", currentPeriodEnd: 9_000_000_000_000, cancelAtPeriodEnd: true } })),
    );
    await t.mutation(internal.plus.expireGrant, { userId: member.userId, end: 1000 });
    const row = await rowOf(t, member.userId);
    expect(row).toMatchObject({ status, provider: "stripe", interval: "year", currentPeriodEnd: 9_000_000_000_000, cancelAtPeriodEnd: true });
    expect(row).not.toHaveProperty("stripeState");
    expect((await member.t.query(api.plus.mine, {})).isPlus).toBe(true);
  });

  test("a Stripe subscription that ended while granted does not come back when the grant ends", async () => {
    const { t, member } = await world();
    await t.run((ctx) =>
      ctx.db.insert("memberships", grantRow(member.userId, { stripeState: { status: "canceled", cancelAtPeriodEnd: false } })),
    );
    await t.mutation(internal.plus.expireGrant, { userId: member.userId, end: 1000 });
    expect(await member.t.query(api.plus.mine, {})).toMatchObject({ isPlus: false, status: "canceled" });
  });
});

describe("plus.grant / plus.revoke (admin)", () => {
  test("days 0 or missing means no end; a positive number sets and schedules the end", async () => {
    vi.useFakeTimers();
    const { t, member, admin } = await world();
    await admin.t.mutation(api.plus.grant, { userId: member.userId, days: 0 });
    expect((await rowOf(t, member.userId))?.currentPeriodEnd).toBeUndefined();
    await admin.t.mutation(api.plus.grant, { userId: member.userId, days: 10 });
    expect((await rowOf(t, member.userId))?.currentPeriodEnd).toBeCloseTo(Date.now() + 10 * DAY, -1);
    expect(await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect())).toHaveLength(1);
    expect(await t.run((ctx) => ctx.db.query("memberships").collect())).toHaveLength(1);
  });

  test("a grant overrides a Stripe row's status but does not keep a stale cancel flag", async () => {
    const { t, member, admin } = await world();
    await t.mutation(internal.plus.applySubscription, { userId: member.userId, ...stripeSub({ status: "canceled", cancelAtPeriodEnd: true }) });
    await admin.t.mutation(api.plus.grant, { userId: member.userId });
    expect(await rowOf(t, member.userId)).toMatchObject({ status: "granted", provider: "admin", cancelAtPeriodEnd: false });
  });

  test("revoke ends a grant, and does nothing to a paying member or to someone without a row", async () => {
    const { t, authApi, member, admin } = await world();
    await admin.t.mutation(api.plus.grant, { userId: member.userId });
    await admin.t.mutation(api.plus.revoke, { userId: member.userId });
    expect((await rowOf(t, member.userId))?.status).toBe("canceled");

    const payer = await signInAsNewUser(t, authApi);
    await t.mutation(internal.plus.applySubscription, { userId: payer.userId, ...stripeSub({ stripeCustomerId: "cus_2", stripeSubscriptionId: "sub_2" }) });
    await admin.t.mutation(api.plus.revoke, { userId: payer.userId });
    expect((await rowOf(t, payer.userId))?.status).toBe("active");

    const nobody = await signInAsNewUser(t, authApi);
    await admin.t.mutation(api.plus.revoke, { userId: nobody.userId });
    expect(await rowOf(t, nobody.userId)).toBeNull();
  });
});

describe("subscription state math (applySubscription)", () => {
  test("period end and interval are stored as given; cancelAtPeriodEnd keeps Plus until the end", async () => {
    const { t, member } = await world();
    await t.mutation(internal.plus.applySubscription, {
      userId: member.userId,
      ...stripeSub({ interval: "year", currentPeriodEnd: Date.now() + 20 * DAY, cancelAtPeriodEnd: true }),
    });
    expect(await member.t.query(api.plus.mine, {})).toMatchObject({ isPlus: true, interval: "year", cancelAtPeriodEnd: true, hasCustomer: true });
  });

  test("past_due keeps Plus; the later cancel ends it and later reactivation (newer event) restores it", async () => {
    const { t, member } = await world();
    await t.mutation(internal.plus.applySubscription, { userId: member.userId, ...stripeSub({ eventAt: 1 }) });
    await t.mutation(internal.plus.applySubscription, stripeSub({ status: "past_due", eventAt: 2 }));
    expect((await member.t.query(api.plus.mine, {})).isPlus).toBe(true);
    await t.mutation(internal.plus.applySubscription, stripeSub({ status: "canceled", eventAt: 3 }));
    expect((await member.t.query(api.plus.mine, {})).isPlus).toBe(false);
    await t.mutation(internal.plus.applySubscription, stripeSub({ status: "active", eventAt: 4 }));
    expect((await member.t.query(api.plus.mine, {})).isPlus).toBe(true);
  });

  test("a second live subscription of the same member is ignored while the first pays; once the first is gone it may replace it", async () => {
    const { t, member } = await world();
    await t.mutation(internal.plus.applySubscription, { userId: member.userId, ...stripeSub({ eventAt: 1 }) });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await t.mutation(internal.plus.applySubscription, { userId: member.userId, ...stripeSub({ eventAt: 2 }), stripeSubscriptionId: "sub_2" });
    expect((await rowOf(t, member.userId))?.stripeSubscriptionId).toBe("sub_1");

    await t.mutation(internal.plus.applySubscription, stripeSub({ status: "canceled", eventAt: 3 }));
    await t.mutation(internal.plus.applySubscription, { userId: member.userId, ...stripeSub({ eventAt: 4 }), stripeSubscriptionId: "sub_2" });
    expect(await rowOf(t, member.userId)).toMatchObject({ stripeSubscriptionId: "sub_2", status: "active" });
    vi.restoreAllMocks();
  });

  test("a clean event without eventAt still applies and never writes lastEventAt", async () => {
    const { t, member } = await world();
    await t.mutation(internal.plus.applySubscription, { userId: member.userId, ...stripeSub() });
    expect((await rowOf(t, member.userId))?.lastEventAt).toBeUndefined();
  });

  test("the event log forgets ids older than 30 days, a few at a time, but keeps recent ones", async () => {
    vi.useFakeTimers();
    const { t, member } = await world();
    await t.mutation(internal.plus.applySubscription, { userId: member.userId, ...stripeSub({ eventAt: 1 }), eventId: "old" });
    vi.advanceTimersByTime(31 * DAY);
    await t.mutation(internal.plus.applySubscription, { ...stripeSub({ status: "past_due", eventAt: 2 }), eventId: "new" });
    const ids = (await t.run((ctx) => ctx.db.query("stripeEvents").collect())).map((e) => e.eventId);
    expect(ids).toEqual(["new"]);
  });
});
