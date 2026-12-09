/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { signStripePayload, verifyStripeSignature } from "./stripeSignature";

const secret = "whsec_test";
const body = JSON.stringify({ id: "evt_1", type: "customer.subscription.updated" });
const now = 1_800_000_000;

describe("signStripePayload", () => {
  test("matches an independently computed HMAC-SHA256 of '<t>.<body>'", async () => {
    // Computed outside this code base: HMAC_SHA256("whsec_known", '1700000000.{"id":"evt_1"}').
    expect(await signStripePayload('{"id":"evt_1"}', 1_700_000_000, "whsec_known")).toBe(
      "68a37d422c7a8b96c533eaf81281025cd110ae84fcf96e4f0307b1bad5f2a1cd",
    );
  });

  test("depends on the timestamp, the body and the secret", async () => {
    const base = await signStripePayload(body, now, secret);
    expect(base).toMatch(/^[0-9a-f]{64}$/);
    expect(await signStripePayload(body, now, secret)).toBe(base);
    expect(await signStripePayload(body, now + 1, secret)).not.toBe(base);
    expect(await signStripePayload(body + "x", now, secret)).not.toBe(base);
    expect(await signStripePayload(body, now, secret + "x")).not.toBe(base);
  });
});

describe("verifyStripeSignature", () => {
  async function header(overrides: { t?: number; body?: string; secret?: string } = {}) {
    const t = overrides.t ?? now;
    const sig = await signStripePayload(overrides.body ?? body, t, overrides.secret ?? secret);
    return `t=${t},v1=${sig}`;
  }

  test("accepts a genuine signature", async () => {
    expect(await verifyStripeSignature(body, await header(), secret, now)).toBe(true);
  });

  test("tolerates whitespace between header parts and extra schemes (v0)", async () => {
    const sig = await signStripePayload(body, now, secret);
    expect(await verifyStripeSignature(body, `t=${now}, v1=${sig}, v0=abc`, secret, now)).toBe(true);
    expect(await verifyStripeSignature(body, `v0=abc,v1=${sig},t=${now}`, secret, now)).toBe(true);
  });

  test("any matching v1 is enough (secret rotation), none matching is refused", async () => {
    const sig = await signStripePayload(body, now, secret);
    expect(await verifyStripeSignature(body, `t=${now},v1=${"0".repeat(64)},v1=${sig}`, secret, now)).toBe(true);
    expect(await verifyStripeSignature(body, `t=${now},v1=${"0".repeat(64)},v1=${"1".repeat(64)}`, secret, now)).toBe(false);
  });

  test("a tampered body, wrong secret or swapped timestamp is refused", async () => {
    const good = await header();
    expect(await verifyStripeSignature(body.replace("evt_1", "evt_2"), good, secret, now)).toBe(false);
    expect(await verifyStripeSignature(body, good, "whsec_other", now)).toBe(false);
    // Signature made for another timestamp, header claims this one.
    const sig = await signStripePayload(body, now - 10, secret);
    expect(await verifyStripeSignature(body, `t=${now},v1=${sig}`, secret, now)).toBe(false);
  });

  test("the timestamp window is inclusive of the tolerance and applies both ways", async () => {
    expect(await verifyStripeSignature(body, await header({ t: now - 300 }), secret, now)).toBe(true);
    expect(await verifyStripeSignature(body, await header({ t: now - 301 }), secret, now)).toBe(false);
    expect(await verifyStripeSignature(body, await header({ t: now + 300 }), secret, now)).toBe(true);
    expect(await verifyStripeSignature(body, await header({ t: now + 301 }), secret, now)).toBe(false);
  });

  test("a custom tolerance replaces the default", async () => {
    const old = await header({ t: now - 60 });
    expect(await verifyStripeSignature(body, old, secret, now, 59)).toBe(false);
    expect(await verifyStripeSignature(body, old, secret, now, 60)).toBe(true);
    const older = await header({ t: now - 3600 });
    expect(await verifyStripeSignature(body, older, secret, now, 7200)).toBe(true);
  });

  test.each([
    ["null header", null],
    ["empty header", ""],
    ["garbage", "garbage"],
    ["no timestamp", `v1=${"a".repeat(64)}`],
    ["no v1", `t=${now}`],
    ["non-numeric timestamp", `t=abc,v1=${"a".repeat(64)}`],
    ["infinite timestamp", `t=Infinity,v1=${"a".repeat(64)}`],
    ["empty v1 value", `t=${now},v1=`],
    ["v1 without equals", `t=${now},v1`],
  ])("refuses a malformed header: %s", async (_name, value) => {
    expect(await verifyStripeSignature(body, value, secret, now)).toBe(false);
  });

  test("an empty timestamp falls outside the window instead of passing", async () => {
    const sig = await signStripePayload(body, 0, secret);
    expect(await verifyStripeSignature(body, `t=,v1=${sig}`, secret, now)).toBe(false);
  });

  test("a signature of a different length, case or a prefix of the right one is refused", async () => {
    const sig = await signStripePayload(body, now, secret);
    for (const bad of [sig.slice(0, -1), sig + "0", sig.slice(0, 32), sig.toUpperCase()]) {
      expect(await verifyStripeSignature(body, `t=${now},v1=${bad}`, secret, now)).toBe(false);
    }
  });

  test("a flipped character at any position invalidates the signature", async () => {
    const sig = await signStripePayload(body, now, secret);
    for (const i of [0, 1, 31, 62, 63]) {
      const flipped = sig.slice(0, i) + (sig[i] === "0" ? "1" : "0") + sig.slice(i + 1);
      expect(await verifyStripeSignature(body, `t=${now},v1=${flipped}`, secret, now)).toBe(false);
    }
  });
});
