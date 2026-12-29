import { v } from "convex/values";
import { mutation, query, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { optionalUserId } from "./access";
import { requireUserId } from "./users";
import { CLASS_COLOR_IDS } from "./classColors";
import { isProjectIcon } from "./projectStyle";

// A writer's own kinds of character ("Altın Birlik"), each with a colour and
// an icon. A character is in at most one; the class is shared by every book
// the character appears in.

export const CLASS_LIMITS = { name: 40, perWriter: 50 };

function cleanClassName(name: string) {
  const trimmed = name.trim().replace(/\s+/gu, " ");
  if (trimmed.length === 0) throw new Error("Bir ad yazmalısın.");
  if (trimmed.length > CLASS_LIMITS.name) throw new Error("Ad çok uzun.");
  return trimmed;
}

function checkStyle(color: string | undefined, icon: string | undefined) {
  if (color !== undefined && !CLASS_COLOR_IDS.includes(color)) throw new Error("Bilinmeyen bir renk.");
  if (icon !== undefined && !isProjectIcon(icon)) throw new Error("Bilinmeyen bir simge.");
}

async function ownClass(ctx: MutationCtx, classId: Id<"characterClasses">) {
  const userId = await requireUserId(ctx);
  const row = await ctx.db.get(classId);
  if (!row || row.ownerId !== userId) throw new Error("Bunu düzenleyemezsin.");
  return { userId, row };
}

export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return [];
    const rows = await ctx.db
      .query("characterClasses")
      .withIndex("by_owner", (q) => q.eq("ownerId", userId))
      .take(CLASS_LIMITS.perWriter);
    return rows.map((row) => ({ _id: row._id, name: row.name, color: row.color, icon: row.icon }));
  },
});

export const create = mutation({
  args: { name: v.string(), color: v.string(), icon: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    checkStyle(args.color, args.icon);
    const rows = await ctx.db
      .query("characterClasses")
      .withIndex("by_owner", (q) => q.eq("ownerId", userId))
      .take(CLASS_LIMITS.perWriter);
    if (rows.length >= CLASS_LIMITS.perWriter) throw new Error("Daha fazla sınıf açamazsın.");
    return await ctx.db.insert("characterClasses", { ownerId: userId, name: cleanClassName(args.name), color: args.color, icon: args.icon });
  },
});

export const update = mutation({
  args: { classId: v.id("characterClasses"), name: v.optional(v.string()), color: v.optional(v.string()), icon: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const { row } = await ownClass(ctx, args.classId);
    checkStyle(args.color, args.icon);
    await ctx.db.patch(row._id, {
      ...(args.name === undefined ? {} : { name: cleanClassName(args.name) }),
      ...(args.color === undefined ? {} : { color: args.color }),
      ...(args.icon === undefined ? {} : { icon: args.icon }),
    });
    return null;
  },
});

// The characters stay; they are only left without a class.
export const remove = mutation({
  args: { classId: v.id("characterClasses") },
  handler: async (ctx, args) => {
    const { row } = await ownClass(ctx, args.classId);
    const members = await ctx.db
      .query("entities")
      .withIndex("by_class", (q) => q.eq("classId", row._id))
      .take(500);
    for (const member of members) await ctx.db.patch(member._id, { classId: undefined });
    await ctx.db.delete(row._id);
    return null;
  },
});

// Puts a character into a class, or (null) takes it out.
export const assign = mutation({
  args: { entityId: v.id("entities"), classId: v.union(v.id("characterClasses"), v.null()) },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const entity = await ctx.db.get(args.entityId);
    if (!entity || entity.creatorId !== userId) throw new Error("Bunu düzenleyemezsin.");
    if (entity.kind !== "character") throw new Error("Yalnızca karakterlerin sınıfı olur.");
    if (args.classId !== null) await ownClass(ctx, args.classId);
    await ctx.db.patch(entity._id, { classId: args.classId ?? undefined, updatedAt: Date.now() });
    return null;
  },
});
