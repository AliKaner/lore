import { v } from "convex/values";
import { components } from "./_generated/api";
import { internalMutation, query } from "./lib/functions";
import { USER_TITLES, userTitleValidator } from "./userTitleKinds";

// Titles shown beside a name. They are given from the dashboard / CLI, never
// by the user themselves:
//   npx convex run userTitles:grantByUsername '{"username":"ayse","title":"betaTester"}'
//   npx convex run userTitles:revokeByUsername '{"username":"ayse","title":"betaTester"}'

export const forUser = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("userTitles")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .take(USER_TITLES.length);
    // Always in the same order, whatever order they were given in.
    return USER_TITLES.filter((title) => rows.some((row) => row.title === title));
  },
});

export const grantByUsername = internalMutation({
  args: { username: v.string(), title: userTitleValidator },
  handler: async (ctx, args) => {
    const id: string | null = await ctx.runQuery(
      components.authUsername.public.getUserIdByUsername,
      { username: args.username },
    );
    const userId = id === null ? null : ctx.db.normalizeId("users", id);
    if (userId === null) return { done: false, reason: "no such user" };
    const existing = await ctx.db
      .query("userTitles")
      .withIndex("by_user_and_title", (q) => q.eq("userId", userId).eq("title", args.title))
      .unique();
    if (existing) return { done: false, reason: "already has it" };
    await ctx.db.insert("userTitles", { userId, title: args.title, grantedAt: Date.now() });
    return { done: true, reason: "" };
  },
});

export const revokeByUsername = internalMutation({
  args: { username: v.string(), title: userTitleValidator },
  handler: async (ctx, args) => {
    const id: string | null = await ctx.runQuery(
      components.authUsername.public.getUserIdByUsername,
      { username: args.username },
    );
    const userId = id === null ? null : ctx.db.normalizeId("users", id);
    if (userId === null) return { done: false, reason: "no such user" };
    const existing = await ctx.db
      .query("userTitles")
      .withIndex("by_user_and_title", (q) => q.eq("userId", userId).eq("title", args.title))
      .unique();
    if (!existing) return { done: false, reason: "doesn't have it" };
    await ctx.db.delete(existing._id);
    return { done: true, reason: "" };
  },
});
