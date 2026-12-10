/// <reference types="vite/client" />
import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { rateLimiter } from "./rateLimit";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

afterEach(() => {
  vi.useRealTimers();
});

const CAPACITIES = {
  mutationDefault: 60,
  chapterWrite: 10,
  chapterAutosave: 30,
  bookCreate: 5,
  socialAction: 20,
  reportCreate: 5,
  memberAdd: 10,
  supportSend: 8,
  wishPost: 5,
  wishComment: 10,
  uploadUrl: 20,
  roomPassword: 5,
  roomChat: 20,
  groupCreate: 5,
  groupInvite: 10,
  groupShare: 10,
  typoSuggest: 30,
} as const;

describe("limiter configuration", () => {
  test.each(Object.entries(CAPACITIES))("%s allows exactly %i actions in a burst, then refuses", async (key, capacity) => {
    const { t } = setupTest(modules);
    const name = key as keyof typeof CAPACITIES;
    const results = await t.run(async (ctx) => {
      const out: boolean[] = [];
      for (let i = 0; i < capacity + 1; i++) out.push((await rateLimiter.limit(ctx, name, { key: "u" })).ok);
      return out;
    });
    expect(results.slice(0, capacity).every(Boolean)).toBe(true);
    expect(results[capacity]).toBe(false);
  });

  test("buckets are per key: one writer's burst does not slow another", async () => {
    const { t } = setupTest(modules);
    const second = await t.run(async (ctx) => {
      for (let i = 0; i < 6; i++) await rateLimiter.limit(ctx, "bookCreate", { key: "a" });
      return (await rateLimiter.limit(ctx, "bookCreate", { key: "b" })).ok;
    });
    expect(second).toBe(true);
  });

  test("groupReinvite is per owner-and-invitee pair: two in a burst, a third is refused, another pair is unaffected, one more after a day", async () => {
    vi.useFakeTimers();
    const { t } = setupTest(modules);
    const ask = (key: string) => t.run(async (ctx) => (await rateLimiter.limit(ctx, "groupReinvite", { key })).ok);
    expect([await ask("owner:ada"), await ask("owner:ada"), await ask("owner:ada")]).toEqual([true, true, false]);
    expect(await ask("owner:bora")).toBe(true);
    expect(await ask("other:ada")).toBe(true);
    vi.setSystemTime(Date.now() + 25 * 3_600_000);
    expect([await ask("owner:ada"), await ask("owner:ada")]).toEqual([true, false]);
  });

  test("buckets are per limiter: exhausting one leaves the others", async () => {
    const { t } = setupTest(modules);
    const ok = await t.run(async (ctx) => {
      for (let i = 0; i < 6; i++) await rateLimiter.limit(ctx, "bookCreate", { key: "a" });
      return (await rateLimiter.limit(ctx, "socialAction", { key: "a" })).ok;
    });
    expect(ok).toBe(true);
  });

  test("a token bucket refills over time at its rate", async () => {
    vi.useFakeTimers();
    const { t } = setupTest(modules);
    // bookCreate: 10 an hour, so one token every 6 minutes.
    await t.run(async (ctx) => {
      for (let i = 0; i < 5; i++) await rateLimiter.limit(ctx, "bookCreate", { key: "a" });
    });
    expect(await t.run(async (ctx) => (await rateLimiter.limit(ctx, "bookCreate", { key: "a" })).ok)).toBe(false);
    vi.setSystemTime(Date.now() + 7 * 60_000);
    expect(await t.run(async (ctx) => (await rateLimiter.limit(ctx, "bookCreate", { key: "a" })).ok)).toBe(true);
    expect(await t.run(async (ctx) => (await rateLimiter.limit(ctx, "bookCreate", { key: "a" })).ok)).toBe(false);
  });

  test("signUp is a global fixed window of 500 an hour", async () => {
    vi.useFakeTimers();
    const { t } = setupTest(modules);
    expect(await t.run(async (ctx) => (await rateLimiter.limit(ctx, "signUp", { count: 500 })).ok)).toBe(true);
    expect(await t.run(async (ctx) => (await rateLimiter.limit(ctx, "signUp")).ok)).toBe(false);
    vi.setSystemTime(Date.now() + 2 * 3_600_000);
    expect(await t.run(async (ctx) => (await rateLimiter.limit(ctx, "signUp")).ok)).toBe(true);
  });
});

describe("through the public functions", () => {
  test("every public mutation shares the baseline: 60 pass, the 61st is refused, others unaffected", async () => {
    const { t, authApi } = setupTest(modules);
    const a = await signInAsNewUser(t, authApi);
    const b = await signInAsNewUser(t, authApi);
    for (let i = 0; i < 60; i++) await a.t.mutation(api.users.updateProfile, { bio: `${i}` });
    await expect(a.t.mutation(api.users.updateProfile, { bio: "x" })).rejects.toThrow();
    expect((await t.run((ctx) => ctx.db.get(a.userId)))?.bio).toBe("59");
    await b.t.mutation(api.users.updateProfile, { bio: "ok" });
  });

  test("books.create stops after 5 books", async () => {
    const { t, authApi } = setupTest(modules);
    const { t: asUser } = await signInAsNewUser(t, authApi);
    for (let i = 0; i < 5; i++) await asUser.mutation(api.books.create, { title: `K${i}`, visibility: "private" });
    await expect(asUser.mutation(api.books.create, { title: "K5", visibility: "private" })).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("books").collect())).toHaveLength(5);
  });

  test("files.generateUploadUrl stops after 20 requests", async () => {
    const { t, authApi } = setupTest(modules);
    const { t: asUser } = await signInAsNewUser(t, authApi);
    for (let i = 0; i < 20; i++) await asUser.mutation(api.files.generateUploadUrl, {});
    await expect(asUser.mutation(api.files.generateUploadUrl, {})).rejects.toThrow();
  });
});
