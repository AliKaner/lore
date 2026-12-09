/// <reference types="vite/client" />
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import { rateLimiter } from "./rateLimit";
import { setupTest, signInAsNewUser } from "./testUtils.test";
import { levelForXp } from "./users";

const modules = import.meta.glob("./**/*.ts");
const METHOD = { name: "usernamePassword" as const, profile: {} };

afterEach(() => {
  vi.useRealTimers();
});

describe("levelForXp", () => {
  test.each([
    [0, 1],
    [99, 1],
    [100, 2],
    [250, 3],
    [1000, 11],
  ])("%i xp is level %i", (xp, level) => {
    expect(levelForXp(xp)).toBe(level);
  });
});

describe("users.createUser", () => {
  test("creates a fresh level-1 user and mirrors the username once the sign-up has stored it", async () => {
    vi.useFakeTimers();
    const { t } = setupTest(modules);
    const userId = await t.mutation(internal.users.createUser, { method: METHOD });
    expect(await t.run((ctx) => ctx.db.get(userId))).toMatchObject({ xp: 0, level: 1 });
    expect((await t.run((ctx) => ctx.db.get(userId)))?.username).toBeUndefined();

    // The sign-in component stores the username right after createUser returns.
    await t.run((ctx) => ctx.runMutation(components.authUsername.public.setUsername, { userId, username: "ayse" }));
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await t.run((ctx) => ctx.db.get(userId)))?.username).toBe("ayse");
  });

  test("the global sign-up ceiling refuses new accounts and creates no row", async () => {
    const { t } = setupTest(modules);
    await t.mutation(internal.users.createUser, { method: METHOD });
    // Use up the rest of the hourly window in one step.
    await t.run((ctx) => rateLimiter.limit(ctx, "signUp", { count: 499 }));
    await expect(t.mutation(internal.users.createUser, { method: METHOD })).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("users").collect())).toHaveLength(1);
  });

  test("only the 'usernamePassword' method is accepted", async () => {
    const { t } = setupTest(modules);
    await expect(
      t.mutation(internal.users.createUser, { method: { name: "anonymous", profile: {} } as unknown as typeof METHOD }),
    ).rejects.toThrow();
  });
});

describe("users.mirrorUsername", () => {
  test("copies the component's username onto the user, and running again changes nothing", async () => {
    const { t, authApi } = setupTest(modules);
    const { userId } = await signInAsNewUser(t, authApi);
    await t.run((ctx) => ctx.runMutation(components.authUsername.public.setUsername, { userId, username: "ayse" }));
    await t.mutation(internal.users.mirrorUsername, { userId });
    await t.mutation(internal.users.mirrorUsername, { userId });
    expect((await t.run((ctx) => ctx.db.get(userId)))?.username).toBe("ayse");
  });

  test("follows a changed username", async () => {
    const { t, authApi } = setupTest(modules);
    const { userId } = await signInAsNewUser(t, authApi);
    await t.run((ctx) => ctx.db.patch(userId, { username: "eski" }));
    await t.run((ctx) => ctx.runMutation(components.authUsername.public.setUsername, { userId, username: "yeni" }));
    await t.mutation(internal.users.mirrorUsername, { userId });
    expect((await t.run((ctx) => ctx.db.get(userId)))?.username).toBe("yeni");
  });

  test("does nothing for a user without a username, a deleted user or a missing one", async () => {
    const { t, authApi } = setupTest(modules);
    const plain = await signInAsNewUser(t, authApi);
    await t.mutation(internal.users.mirrorUsername, { userId: plain.userId });
    expect((await t.run((ctx) => ctx.db.get(plain.userId)))?.username).toBeUndefined();

    const gone = await signInAsNewUser(t, authApi);
    await t.run((ctx) => ctx.runMutation(components.authUsername.public.setUsername, { userId: gone.userId, username: "silinen" }));
    await t.run((ctx) => ctx.db.patch(gone.userId, { deletedAt: 1 }));
    await t.mutation(internal.users.mirrorUsername, { userId: gone.userId });
    expect((await t.run((ctx) => ctx.db.get(gone.userId)))?.username).toBeUndefined();

    await t.run((ctx) => ctx.db.delete(plain.userId));
    await expect(t.mutation(internal.users.mirrorUsername, { userId: plain.userId })).resolves.toBeNull();
  });
});

describe("users.isLiveAccount", () => {
  test("true for a live user, false for deleted or missing", async () => {
    const { t, authApi } = setupTest(modules);
    const { userId } = await signInAsNewUser(t, authApi);
    expect(await t.query(internal.users.isLiveAccount, { userId })).toBe(true);
    await t.run((ctx) => ctx.db.patch(userId, { deletedAt: 5 }));
    expect(await t.query(internal.users.isLiveAccount, { userId })).toBe(false);
    await t.run((ctx) => ctx.db.delete(userId));
    expect(await t.query(internal.users.isLiveAccount, { userId })).toBe(false);
  });
});

describe("users.me", () => {
  test("is null signed out, and for a deleted account", async () => {
    const { t, authApi } = setupTest(modules);
    expect(await t.query(api.users.me, {})).toBeNull();
    const { t: asUser, userId } = await signInAsNewUser(t, authApi);
    expect(await asUser.query(api.users.me, {})).toMatchObject({ _id: userId, username: null, xp: 0, level: 1 });
    await t.run((ctx) => ctx.db.patch(userId, { deletedAt: 1 }));
    expect(await asUser.query(api.users.me, {})).toBeNull();
  });

  test("carries the username from the component", async () => {
    const { t, authApi } = setupTest(modules);
    const { t: asUser, userId } = await signInAsNewUser(t, authApi);
    await t.run((ctx) => ctx.runMutation(components.authUsername.public.setUsername, { userId, username: "ayse" }));
    expect((await asUser.query(api.users.me, {}))?.username).toBe("ayse");
  });
});

describe("users.publicProfile", () => {
  test("shows only profile fields: never goals, theme, admin flag or deletion state", async () => {
    const { t, authApi } = setupTest(modules);
    const writer = await signInAsNewUser(t, authApi);
    const visitor = await signInAsNewUser(t, authApi);
    await t.run(async (ctx) => {
      await ctx.runMutation(components.authUsername.public.setUsername, { userId: writer.userId, username: "ayse" });
      await ctx.db.patch(writer.userId, { bio: "merhaba", theme: "karanlik", isAdmin: true, xp: 250, level: 3, featuredBadges: ["a"], classicAuthor: "Poe" });
    });
    const profile = await visitor.t.query(api.users.publicProfile, { userId: writer.userId });
    expect(profile).toMatchObject({ _id: writer.userId, username: "ayse", bio: "merhaba", xp: 250, level: 3, featuredBadges: ["a"], classicAuthor: "Poe", isPlus: false });
    expect(profile).not.toHaveProperty("theme");
    expect(profile).not.toHaveProperty("isAdmin");
    expect(profile).not.toHaveProperty("deletedAt");
    // Signed-out visitors see the same.
    expect(await t.query(api.users.publicProfile, { userId: writer.userId })).toEqual(profile);
  });

  test("reports Plus from the membership and is null for deleted accounts", async () => {
    const { t, authApi } = setupTest(modules);
    const writer = await signInAsNewUser(t, authApi);
    await t.mutation(internal.plus.applySubscription, {
      userId: writer.userId,
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: "sub_1",
      status: "active",
      cancelAtPeriodEnd: false,
    });
    expect((await t.query(api.users.publicProfile, { userId: writer.userId }))?.isPlus).toBe(true);
    await t.run((ctx) => ctx.db.patch(writer.userId, { deletedAt: 1 }));
    expect(await t.query(api.users.publicProfile, { userId: writer.userId })).toBeNull();
  });
});

describe("users.updateProfile", () => {
  test("sets and clears the bio; 1000 characters pass, 1001 do not", async () => {
    const { t, authApi } = setupTest(modules);
    const { t: asUser, userId } = await signInAsNewUser(t, authApi);
    await asUser.mutation(api.users.updateProfile, { bio: "a".repeat(1000) });
    expect((await t.run((ctx) => ctx.db.get(userId)))?.bio).toHaveLength(1000);

    await expect(asUser.mutation(api.users.updateProfile, { bio: "a".repeat(1001) })).rejects.toThrow();
    expect((await t.run((ctx) => ctx.db.get(userId)))?.bio).toHaveLength(1000);

    await asUser.mutation(api.users.updateProfile, {});
    expect((await t.run((ctx) => ctx.db.get(userId)))?.bio).toBeUndefined();
  });

  test("needs a signed-in user and touches only the caller", async () => {
    const { t, authApi } = setupTest(modules);
    const a = await signInAsNewUser(t, authApi);
    const b = await signInAsNewUser(t, authApi);
    await expect(t.mutation(api.users.updateProfile, { bio: "x" })).rejects.toThrow();
    await a.t.mutation(api.users.updateProfile, { bio: "benim" });
    expect((await t.run((ctx) => ctx.db.get(b.userId)))?.bio).toBeUndefined();
  });
});

describe("users.setTheme", () => {
  test("signed-out is refused; a paid theme needs Plus and is not stored when refused", async () => {
    const { t, authApi } = setupTest(modules);
    const { t: asUser, userId } = await signInAsNewUser(t, authApi);
    await expect(t.mutation(api.users.setTheme, { theme: "booktion" })).rejects.toThrow();
    await expect(asUser.mutation(api.users.setTheme, { theme: "gameboy" })).rejects.toThrow();
    expect((await t.run((ctx) => ctx.db.get(userId)))?.theme).toBeUndefined();
  });

  test("a lapsed member (canceled, or period long over) is back to free themes only", async () => {
    const { t, authApi } = setupTest(modules);
    const { t: asUser, userId } = await signInAsNewUser(t, authApi);
    await t.mutation(internal.plus.applySubscription, {
      userId,
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: "sub_1",
      status: "canceled",
      cancelAtPeriodEnd: false,
    });
    await expect(asUser.mutation(api.users.setTheme, { theme: "ates" })).rejects.toThrow();
    await asUser.mutation(api.users.setTheme, { theme: "karanlik" });
    expect((await t.run((ctx) => ctx.db.get(userId)))?.theme).toBe("karanlik");
  });

  test("an unknown theme fails validation", async () => {
    const { t, authApi } = setupTest(modules);
    const { t: asUser } = await signInAsNewUser(t, authApi);
    await expect(asUser.mutation(api.users.setTheme, { theme: "neon" as "booktion" })).rejects.toThrow();
  });
});

describe("users.deleteAccount", () => {
  test("signed out is refused; a deleted account cannot delete again; a wrong username keeps everything", async () => {
    const { t, authApi } = setupTest(modules);
    await expect(t.action(api.users.deleteAccount, { password: "x", username: "ayse" })).rejects.toThrow();

    const { t: asUser, userId } = await signInAsNewUser(t, authApi);
    await t.run((ctx) => ctx.runMutation(components.authUsername.public.setUsername, { userId, username: "ayse" }));
    await expect(asUser.action(api.users.deleteAccount, { password: "x", username: "baska" })).rejects.toThrow();
    expect(await t.query(internal.users.isLiveAccount, { userId })).toBe(true);

    await t.run((ctx) => ctx.db.patch(userId, { deletedAt: 1 }));
    await expect(asUser.action(api.users.deleteAccount, { password: "x", username: "ayse" })).rejects.toThrow();
  });
});

describe("users.erase", () => {
  test("keeps nothing of the profile but the tombstone, drops the membership and revokes sessions", async () => {
    vi.useFakeTimers();
    const { t, authApi } = setupTest(modules);
    const { t: asUser, userId } = await signInAsNewUser(t, authApi);
    await t.run(async (ctx) => {
      await ctx.runMutation(components.authUsername.public.setUsername, { userId, username: "ayse" });
      await ctx.db.patch(userId, { bio: "gizli", theme: "karanlik", username: "ayse", xp: 400, level: 5, isAdmin: true });
    });
    await t.mutation(internal.plus.applySubscription, {
      userId,
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: "sub_1",
      status: "active",
      cancelAtPeriodEnd: false,
    });

    await t.mutation(internal.users.erase, { userId });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const user = await t.run((ctx) => ctx.db.get(userId));
    expect(user).toMatchObject({ xp: 0, level: 1 });
    expect(user?.deletedAt).toBeTypeOf("number");
    expect(user).not.toHaveProperty("bio");
    expect(user).not.toHaveProperty("isAdmin");
    expect(user).not.toHaveProperty("username");
    expect(await t.run((ctx) => ctx.db.query("memberships").collect())).toHaveLength(0);
    expect(await t.run((ctx) => ctx.runQuery(components.authUsername.public.getUsername, { userId }))).toBeNull();
    // The old session no longer works.
    expect(await asUser.query(api.users.me, {})).toBeNull();
  });

  test("erasing a user that no longer exists does nothing", async () => {
    const { t, authApi } = setupTest(modules);
    const { userId } = await signInAsNewUser(t, authApi);
    await t.run((ctx) => ctx.db.delete(userId));
    await expect(t.mutation(internal.users.erase, { userId })).resolves.toBeNull();
  });
});
