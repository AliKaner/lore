import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./lib/functions";
import { action } from "./_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { isFreeTheme, themeValidator } from "./themes";
import { shelfStyleValidator } from "./shelfStyle";
import { hasPlus, requirePlus } from "./plus";
import { cancelStripeSubscription, signedInUser } from "./billing";
import { deleteOwnedBlob } from "./uploads";
import { rateLimiter } from "./rateLimit";
import { revokeAllSessions } from "./lib/sessions";
import { dropRecoveryOf } from "./recovery";

export const createUser = internalMutation({
  args: {
    method: v.object({
      name: v.literal("usernamePassword"),
      profile: v.object({}),
    }),
  },
  returns: v.id("users"),
  handler: async (ctx) => {
    if (!(await rateLimiter.limit(ctx, "signUp")).ok) {
      throw new Error("Şu anda çok fazla hesap oluşturuluyor, birazdan tekrar dene.");
    }
    const userId = await ctx.db.insert("users", { xp: 0, level: 1 });
    // The username is stored right after this runs, in the same sign-up; the
    // search copy of it is made once that has committed.
    await ctx.scheduler.runAfter(0, internal.users.mirrorUsername, { userId });
    return userId;
  },
});

// Copies the username (kept by the sign-in component) onto the user, where the
// search index can reach it. Safe to run again.
export const mirrorUsername = internalMutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await ctx.db.get(args.userId);
    if (!user || user.deletedAt !== undefined) return null;
    const username: string | null = await ctx.runQuery(components.authUsername.public.getUsername, { userId: args.userId });
    if (username !== null && user.username !== username) await ctx.db.patch(args.userId, { username });
    return null;
  },
});

export const me = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return null;
    const user = await ctx.db.get(userId);
    if (!user || user.deletedAt !== undefined) return null;
    const username: string | null = await ctx.runQuery(
      components.authUsername.public.getUsername,
      { userId },
    );
    return { ...user, username };
  },
});

const MAX_BIO = 1000;

export const publicProfile = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const user = await ctx.db.get(args.userId);
    if (!user || user.deletedAt !== undefined) return null;
    const username: string | null = await ctx.runQuery(
      components.authUsername.public.getUsername,
      { userId: args.userId },
    );
    // Only what a profile page shows — never goals, timezone, theme or admin flags.
    return {
      _id: user._id,
      username,
      avatarStorageId: user.avatarStorageId,
      wallpaperStorageId: user.wallpaperStorageId,
      bio: user.bio,
      level: user.level,
      xp: user.xp,
      featuredBadges: user.featuredBadges,
      classicAuthor: user.classicAuthor,
      // Their books and shelf are shown to others as they chose them.
      shelfStyle: user.shelfStyle ?? null,
      isPlus: await hasPlus(ctx, args.userId),
      createdAt: user._creationTime,
    };
  },
});

export const setTheme = mutation({
  args: { theme: themeValidator },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Giriş yapmalısın.");
    if (!isFreeTheme(args.theme)) await requirePlus(ctx, userId);
    await ctx.db.patch(userId, { theme: args.theme });
    return null;
  },
});

export const setShelfStyle = mutation({
  args: { style: shelfStyleValidator },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Giriş yapmalısın.");
    await ctx.db.patch(userId, { shelfStyle: args.style });
    return null;
  },
});

// The language they chose, so what we mail them is written in it. Called when
// they change it while signed in, and once after sign-in if none is stored yet.
export const setLocale = mutation({
  args: { locale: v.union(v.literal("tr"), v.literal("en")) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Giriş yapmalısın.");
    const user = await ctx.db.get(userId);
    if (user && user.locale !== args.locale) await ctx.db.patch(userId, { locale: args.locale });
    return null;
  },
});

export const updateProfile = mutation({
  args: { bio: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Giriş yapmalısın.");
    if (args.bio !== undefined && args.bio.length > MAX_BIO) {
      throw new Error("Biyografi en fazla 1000 karakter olabilir.");
    }
    await ctx.db.patch(userId, { bio: args.bio });
    return null;
  },
});

export function levelForXp(xp: number): number {
  return 1 + Math.floor(xp / 100);
}

export async function requireUserId(
  ctx: QueryCtx | MutationCtx,
): Promise<Id<"users">> {
  const userId = await getAuthUserId(ctx);
  if (userId === null) throw new Error("Giriş yapmalısın.");
  return userId;
}

// Deletes the signed-in account. The password and the username, typed
// again, confirm it. Everything the person made goes (their writings,
// world, comments, likes); a chapter of theirs that someone else continued
// stays, with no name on it, so the other writer's work isn't cut loose.
// A Stripe subscription is ended first; if that fails the account stays and
// the error says so, so it can be tried again.
export const deleteAccount = action({
  args: { password: v.string(), username: v.string() },
  returns: v.object({ error: v.union(v.string(), v.null()) }),
  handler: async (ctx, args): Promise<{ error: string | null }> => {
    const userId = await signedInUser(ctx);
    if (userId === null) throw new Error("Giriş yapmalısın.");
    if (!(await ctx.runQuery(internal.users.isLiveAccount, { userId }))) throw new Error("Hesap bulunamadı.");
    const username: string | null = await ctx.runQuery(components.authUsername.public.getUsername, { userId });
    if (!username || args.username.trim().replace(/^@/, "").toLocaleLowerCase("tr-TR") !== username.toLocaleLowerCase("tr-TR")) {
      throw new Error("Kullanıcı adın eşleşmiyor.");
    }
    // A wrong password is returned, not thrown, so the attempt still counts
    // against the password component's rate limit.
    const check = await ctx.runMutation(components.authPassword.public.verifyPassword, { userId, password: args.password });
    if (!check.success) return { error: "Şifren yanlış." };
    await cancelStripeSubscription(ctx, userId);
    await ctx.runMutation(internal.users.erase, { userId });
    return { error: null };
  },
});

async function eraseAccount(ctx: MutationCtx, userId: Id<"users">) {
  const user = await ctx.db.get(userId);
  if (!user) return;
  for (const id of [user.avatarStorageId, user.wallpaperStorageId]) if (id) await deleteOwnedBlob(ctx, userId, id);
  await ctx.db.replace(userId, { xp: 0, level: 1, deletedAt: Date.now() });
  const membership = await ctx.db.query("memberships").withIndex("by_user", (q) => q.eq("userId", userId)).unique();
  if (membership) await ctx.db.delete(membership._id);
  await ctx.runMutation(components.authUsername.public.deleteUsername, { userId });
  await revokeAllSessions(ctx, userId);
  // Their recovery address, codes and any link in flight go at once, so nothing
  // can reset the password of a deleted account.
  await dropRecoveryOf(ctx, userId);
  await ctx.scheduler.runAfter(0, internal.cleanup.purgeUser, { userId, chapterCursor: null });
}

// The same, once the person is known to have asked for it. The membership
// row goes with the account; the Stripe subscription behind it is ended
// first by `eraseWithBilling`, which is what to run for a real person.
export const erase = internalMutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await eraseAccount(ctx, args.userId);
    return null;
  },
});

// Ends the account's Stripe subscription, then erases it. If Stripe is set
// up and refuses, this throws and nothing is erased, so it can be run again.
export const eraseWithBilling = internalAction({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await cancelStripeSubscription(ctx, args.userId);
    await ctx.runMutation(internal.users.erase, { userId: args.userId });
    return null;
  },
});

export const isLiveAccount = internalQuery({
  args: { userId: v.id("users") },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const user = await ctx.db.get(args.userId);
    return user !== null && user.deletedAt === undefined;
  },
});
