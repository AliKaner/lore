import { convexTest } from "convex-test";
import authCore from "@convex-dev/auth/test";
import authUsername from "@convex-dev/auth/components/username/test";
import rateLimiter from "@convex-dev/rate-limiter/test";
import { defineSchema, defineTable, mutationGeneric } from "convex/server";
import { v } from "convex/values";
import schema from "./schema";

// Minted directly on the auth core component, bypassing a real sign-in
// (no password needed in tests). This is the same internal mutation every
// sign-in method calls
// after it verifies the user; see @convex-dev/auth's component/public.ts.
const SESSION_TTL = {
  accessTokenTtlSeconds: 3600,
  refreshInactivityTimeoutSeconds: 86400,
  sessionMaxLifetimeSeconds: 2_592_000,
};

// `modules` must come from each *.test.ts file's own `import.meta.glob` call
// (see the Convex testing guidelines) rather than being computed in here:
// `import.meta.glob` is a Vite-only macro, and this file — unlike a
// `*.test.ts` file — is part of the deployed Convex bundle, which can't
// resolve it.
export function setupTest(modules: Record<string, () => Promise<unknown>>) {
  const t = convexTest(schema, modules);
  const authApi = t.registerComponent(
    "auth",
    authCore.schema,
    authCore.modules,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ) as any;
  // Registered so any function touching `components.authUsername` (e.g.
  // `users.me`) works too, even in tests that don't care about usernames.
  authUsername.registerUsername(t);
  // Registered so every public mutation's baseline rate-limit check (see
  // convex/lib/functions.ts) works in tests too.
  rateLimiter.register(t);
  return { t, authApi };
}

export type TestT = ReturnType<typeof setupTest>["t"];

export async function signInAsNewUser(
  t: TestT,
  authApi: ReturnType<typeof setupTest>["authApi"],
) {
  const userId = await t.run((ctx) =>
    ctx.db.insert("users", { xp: 0, level: 1 }),
  );
  const tokens = await t.mutation(authApi.public._internal_dangerous_signIn, {
    claims: { method: "test", profile: {} },
    componentPath: "test",
    userId,
    ...SESSION_TTL,
  });
  const signedInT = t.withIdentity(authCore.sessionIdentity(tokens));
  return { userId, t: signedInT };
}

// A stand-in for @convex-dev/auth's password component, with the two functions
// the app calls (verifyPassword and _internal_dangerous_setPassword), the same
// results and a plain-text store. The real one hashes with Argon2 compiled to
// WebAssembly, which this test runner cannot load, so everything around the
// hashing (limits, tokens, sessions, mail) is tested against this and the
// hashing itself is the library's own, covered by its own tests.
const passwordStubSchema = defineSchema({
  passwords: defineTable({ userId: v.string(), password: v.string() }).index("by_userId", ["userId"]),
});

const passwordStubModules = {
  // convex-test finds the modules' root through a path with "_generated" in it.
  "./_generated/server.js": async () => ({}),
  "./public.ts": async () => ({
    verifyPassword: mutationGeneric({
      args: { userId: v.string(), password: v.string() },
      handler: async (ctx, { userId, password }) => {
        const row = await ctx.db.query("passwords").withIndex("by_userId", (q) => q.eq("userId", userId)).unique();
        if (row === null) throw new Error(`No password stored for userId ${userId}.`);
        return row.password === password
          ? { success: true as const }
          : { success: false as const, userError: { error: "INVALID_CREDENTIALS" as const } };
      },
    }),
    _internal_dangerous_setPassword: mutationGeneric({
      args: { userId: v.string(), password: v.string(), minimumLength: v.number() },
      handler: async (ctx, { userId, password, minimumLength }) => {
        if ([...password].length < minimumLength) {
          return { success: false as const, userError: { error: "PASSWORD_TOO_SHORT" as const, minimumLength } };
        }
        if (password === "passwordpassword") return { success: false as const, userError: { error: "PASSWORD_TOO_COMMON" as const } };
        const row = await ctx.db.query("passwords").withIndex("by_userId", (q) => q.eq("userId", userId)).unique();
        if (row === null) await ctx.db.insert("passwords", { userId, password });
        else await ctx.db.patch(row._id, { password });
        return { success: true as const };
      },
    }),
  }),
};

export function registerPasswordStub(t: TestT) {
  t.registerComponent("authPassword", passwordStubSchema, passwordStubModules);
}
