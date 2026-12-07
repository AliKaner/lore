/// <reference types="vite/client" />
import { describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";
import { signStripePayload, verifyStripeSignature } from "./stripeSignature";

const modules = import.meta.glob("./**/*.ts");

async function member() {
  const { t, authApi } = setupTest(modules);
  const { t: asMember, userId } = await signInAsNewUser(t, authApi);
  return { t, authApi, asMember, userId };
}

describe("who has Plus", () => {
  test("a Stripe subscription gives it, and ending the subscription takes it away", async () => {
    const { t, asMember, userId } = await member();
    expect((await asMember.query(api.plus.mine, {})).isPlus).toBe(false);

    await t.mutation(internal.plus.applySubscription, {
      userId,
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: "sub_1",
      status: "active",
      interval: "year",
      currentPeriodEnd: 2_000_000_000_000,
      cancelAtPeriodEnd: false,
    });
    expect(await asMember.query(api.plus.mine, {})).toMatchObject({ isPlus: true, interval: "year", hasCustomer: true, provider: "stripe" });

    // Later events find the member by subscription, with no user id at all.
    await t.mutation(internal.plus.applySubscription, {
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: "sub_1",
      status: "canceled",
      cancelAtPeriodEnd: false,
    });
    expect((await asMember.query(api.plus.mine, {})).isPlus).toBe(false);
  });

  test("a failed renewal keeps Plus while Stripe retries; a subscription of nobody's gives nothing", async () => {
    const { t, asMember, userId } = await member();
    await t.mutation(internal.plus.applySubscription, {
      userId,
      stripeCustomerId: "cus_2",
      stripeSubscriptionId: "sub_2",
      status: "past_due",
      cancelAtPeriodEnd: false,
    });
    expect(await asMember.query(api.plus.mine, {})).toMatchObject({ isPlus: true, status: "past_due" });

    await t.mutation(internal.plus.applySubscription, {
      stripeCustomerId: "cus_unknown",
      stripeSubscriptionId: "sub_unknown",
      status: "active",
      cancelAtPeriodEnd: false,
    });
    const rows = await t.run((ctx) => ctx.db.query("memberships").collect());
    expect(rows).toHaveLength(1);
  });

  test("an admin's grant is not turned off by a card event, and ends on its date", async () => {
    vi.useFakeTimers();
    try {
      const { t, authApi, asMember, userId } = await member();
      const { t: asAdmin, userId: adminId } = await signInAsNewUser(t, authApi);
      await t.run((ctx) => ctx.db.patch(adminId, { isAdmin: true }));

      await asAdmin.mutation(api.plus.grant, { userId, days: 7 });
      expect(await asMember.query(api.plus.mine, {})).toMatchObject({ isPlus: true, provider: "admin", status: "granted" });

      await t.mutation(internal.plus.applySubscription, {
        userId,
        stripeCustomerId: "cus_3",
        stripeSubscriptionId: "sub_3",
        status: "canceled",
        cancelAtPeriodEnd: false,
      });
      expect((await asMember.query(api.plus.mine, {})).isPlus).toBe(true);

      vi.advanceTimersByTime(8 * 86_400_000);
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      expect((await asMember.query(api.plus.mine, {})).isPlus).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  test("only admins can give or take away Plus", async () => {
    const { t, authApi, asMember, userId } = await member();
    const { t: stranger } = await signInAsNewUser(t, authApi);
    await expect(stranger.mutation(api.plus.grant, { userId })).rejects.toThrow("Bu işlem yalnızca yöneticiler içindir.");
    await expect(asMember.mutation(api.plus.revoke, { userId })).rejects.toThrow("Bu işlem yalnızca yöneticiler içindir.");
  });
});

describe("themes need Plus", () => {
  test("the two Booktions themes are free; the others need a membership", async () => {
    const { t, asMember, userId } = await member();
    await asMember.mutation(api.users.setTheme, { theme: "karanlik" });
    await asMember.mutation(api.users.setTheme, { theme: "booktion" });
    await expect(asMember.mutation(api.users.setTheme, { theme: "ates" })).rejects.toThrow(
      "Bu özellik Booktions Plus üyeleri içindir.",
    );

    await t.mutation(internal.plus.applySubscription, {
      userId,
      stripeCustomerId: "cus_4",
      stripeSubscriptionId: "sub_4",
      status: "active",
      cancelAtPeriodEnd: false,
    });
    await asMember.mutation(api.users.setTheme, { theme: "ates" });
    expect((await asMember.query(api.users.me, {}))?.theme).toBe("ates");
  });
});

describe("Stripe webhook signature", () => {
  const secret = "whsec_test";
  const body = JSON.stringify({ type: "customer.subscription.updated" });

  test("accepts a good signature and refuses wrong, stale or missing ones", async () => {
    const now = 1_800_000_000;
    const good = await signStripePayload(body, now, secret);
    expect(await verifyStripeSignature(body, `t=${now},v1=${good}`, secret, now)).toBe(true);
    // A new signing secret rolled in: any one matching v1 is enough.
    expect(await verifyStripeSignature(body, `t=${now},v1=deadbeef,v1=${good}`, secret, now)).toBe(true);

    expect(await verifyStripeSignature(body + " ", `t=${now},v1=${good}`, secret, now)).toBe(false);
    expect(await verifyStripeSignature(body, `t=${now},v1=${good}`, "whsec_other", now)).toBe(false);
    expect(await verifyStripeSignature(body, `t=${now},v1=${good}`, secret, now + 3_600)).toBe(false);
    expect(await verifyStripeSignature(body, null, secret, now)).toBe(false);
    expect(await verifyStripeSignature(body, "garbage", secret, now)).toBe(false);
  });
});
