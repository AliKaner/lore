import { internalMutation, type MutationCtx, type QueryCtx } from "./lib/functions";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { components } from "./_generated/api";
import { requireUserId } from "./users";

// Admins answer writers' messages and decide where the wishes stand. There
// is no way to become one from the app: an admin is made from the Convex
// dashboard or the CLI,
//   npx convex run admin:setAdmin '{"username":"ali","isAdmin":true}'

export async function isAdmin(ctx: QueryCtx | MutationCtx, userId: Id<"users"> | null): Promise<boolean> {
  if (userId === null) return false;
  const user = await ctx.db.get(userId);
  return user?.isAdmin === true && user.deletedAt === undefined;
}

export async function requireAdmin(ctx: QueryCtx | MutationCtx): Promise<Id<"users">> {
  const userId = await requireUserId(ctx);
  if (!(await isAdmin(ctx, userId))) throw new Error("Bu işlem yalnızca yöneticiler içindir.");
  return userId;
}

export const setAdmin = internalMutation({
  args: { username: v.string(), isAdmin: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    // The component's types lose the id's table; classics.ts reads it the same way.
    const userId = (await ctx.runQuery(
      components.authUsername.public.getUserIdByUsername as never,
      { username: args.username.trim().replace(/^@/, "") } as never,
    )) as Id<"users"> | null;
    if (userId === null) throw new Error(`No user called ${args.username}`);
    await ctx.db.patch(userId, { isAdmin: args.isAdmin });
    return null;
  },
});
