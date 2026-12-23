/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";
import { formatCode, normalizeCode } from "./giftCodes";

const modules = import.meta.glob("./**/*.ts");
const DAY = 86_400_000;

async function setup() {
  const { t, authApi } = setupTest(modules);
  const [code] = await t.mutation(internal.giftCodes.create, { days: 30 });
  return { t, authApi, code };
}

describe("gift codes", () => {
  test("a code is typed any way: lower case, spaces, dashes", () => {
    expect(normalizeCode(" book-7k2m qx9p ")).toBe("BOOK7K2MQX9P");
    expect(formatCode("BOOK7K2MQX9P")).toBe("BOOK-7K2M-QX9P");
  });

  test("redeeming gives Plus for the days the code says", async () => {
    const { t, authApi, code } = await setup();
    const { t: asMember } = await signInAsNewUser(t, authApi);
    const before = Date.now();
    const result = await asMember.mutation(api.giftCodes.redeem, { code: code.toLowerCase() });
    expect(result.ok).toBe(true);
    const mine = await asMember.query(api.plus.mine, {});
    expect(mine).toMatchObject({ isPlus: true, status: "granted" });
    expect(mine.currentPeriodEnd).toBeGreaterThanOrEqual(before + 30 * DAY);
    expect(mine.currentPeriodEnd).toBeLessThanOrEqual(Date.now() + 30 * DAY);
  });

  test("a code with no days gives Plus with no end", async () => {
    const { t, authApi } = await setup();
    const [forever] = await t.mutation(internal.giftCodes.create, {});
    const { t: asMember } = await signInAsNewUser(t, authApi);
    expect((await asMember.mutation(api.giftCodes.redeem, { code: forever })).ok).toBe(true);
    expect(await asMember.query(api.plus.mine, {})).toMatchObject({ isPlus: true, currentPeriodEnd: null });
  });

  test("a code works once per person, and only as many times as it has uses", async () => {
    const { t, authApi, code } = await setup();
    const { t: first } = await signInAsNewUser(t, authApi);
    const { t: second } = await signInAsNewUser(t, authApi);
    expect((await first.mutation(api.giftCodes.redeem, { code })).ok).toBe(true);
    expect(await first.mutation(api.giftCodes.redeem, { code })).toEqual({ ok: false, reason: "again" });
    expect(await second.mutation(api.giftCodes.redeem, { code })).toEqual({ ok: false, reason: "used" });
    expect((await second.query(api.plus.mine, {})).isPlus).toBe(false);
  });

  test("a code for several people counts each", async () => {
    const { t, authApi } = await setup();
    const [shared] = await t.mutation(internal.giftCodes.create, { days: 7, uses: 2 });
    const people = [await signInAsNewUser(t, authApi), await signInAsNewUser(t, authApi), await signInAsNewUser(t, authApi)];
    const answers = [];
    for (const person of people) answers.push((await person.t.mutation(api.giftCodes.redeem, { code: shared })).ok);
    expect(answers).toEqual([true, true, false]);
  });

  test("a wrong, disabled or expired code gives nothing", async () => {
    const { t, authApi, code } = await setup();
    const { t: asMember } = await signInAsNewUser(t, authApi);
    expect(await asMember.mutation(api.giftCodes.redeem, { code: "BOOK-AAAA-AAAA" })).toEqual({ ok: false, reason: "invalid" });
    expect(await asMember.mutation(api.giftCodes.redeem, { code: "x" })).toEqual({ ok: false, reason: "invalid" });

    expect(await t.mutation(internal.giftCodes.disable, { code })).toEqual({ done: true });
    expect(await asMember.mutation(api.giftCodes.redeem, { code })).toEqual({ ok: false, reason: "invalid" });

    const [old] = await t.mutation(internal.giftCodes.create, { days: 30, validDays: 1 });
    await t.run(async (ctx) => {
      const row = await ctx.db.query("giftCodes").order("desc").first();
      await ctx.db.patch(row!._id, { validUntil: Date.now() - 1000 });
    });
    expect(await asMember.mutation(api.giftCodes.redeem, { code: old })).toEqual({ ok: false, reason: "expired" });
    expect((await asMember.query(api.plus.mine, {})).isPlus).toBe(false);
  });

  test("guessing is slowed down", async () => {
    const { t, authApi } = await setup();
    const { t: asMember } = await signInAsNewUser(t, authApi);
    const reasons = [];
    for (let i = 0; i < 8; i++) reasons.push((await asMember.mutation(api.giftCodes.redeem, { code: `BOOK-AAAA-AAA${i}` })) as { reason: string });
    expect(reasons.slice(0, 5).every((r) => r.reason === "invalid")).toBe(true);
    expect(reasons[7].reason).toBe("slow");
  });

  test("a second gift adds to the first; someone paying by card keeps their card", async () => {
    const { t, authApi, code } = await setup();
    const [more] = await t.mutation(internal.giftCodes.create, { days: 10 });
    const { t: asMember } = await signInAsNewUser(t, authApi);
    await asMember.mutation(api.giftCodes.redeem, { code });
    const first = (await asMember.query(api.plus.mine, {})).currentPeriodEnd!;
    await asMember.mutation(api.giftCodes.redeem, { code: more });
    expect((await asMember.query(api.plus.mine, {})).currentPeriodEnd).toBe(first + 10 * DAY);

    const { t: payer, userId } = await signInAsNewUser(t, authApi);
    await t.mutation(internal.plus.applySubscription, {
      userId,
      stripeCustomerId: "cus_g",
      stripeSubscriptionId: "sub_g",
      status: "active",
      cancelAtPeriodEnd: false,
    });
    const [third] = await t.mutation(internal.giftCodes.create, { days: 10 });
    expect(await payer.mutation(api.giftCodes.redeem, { code: third })).toEqual({ ok: false, reason: "paying" });
  });

  test("Plus with no end is not shortened by a gift with days", async () => {
    const { t, authApi, code } = await setup();
    const [forever] = await t.mutation(internal.giftCodes.create, {});
    const { t: asMember } = await signInAsNewUser(t, authApi);
    await asMember.mutation(api.giftCodes.redeem, { code: forever });
    expect(await asMember.mutation(api.giftCodes.redeem, { code })).toEqual({ ok: false, reason: "forever" });
  });

  test("the gift ends on its day", async () => {
    const { t, authApi, code } = await setup();
    const { t: asMember, userId } = await signInAsNewUser(t, authApi);
    await asMember.mutation(api.giftCodes.redeem, { code });
    await t.run(async (ctx) => {
      const row = await ctx.db.query("memberships").withIndex("by_user", (q) => q.eq("userId", userId)).unique();
      await ctx.db.patch(row!._id, { currentPeriodEnd: Date.now() - 1000 });
    });
    expect((await asMember.query(api.plus.mine, {})).isPlus).toBe(false);
  });

  test("it needs a signed-in writer", async () => {
    const { t, code } = await setup();
    await expect(t.mutation(api.giftCodes.redeem, { code })).rejects.toThrow();
  });
});
