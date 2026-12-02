import { mutation, query, type MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { requireUserId } from "./users";
import { optionalUserId } from "./access";
const LIMITS = { title: 160, description: 4000, worlds: 100, books: 200, entities: 500 };

const worldSummary = v.object({
  _id: v.id("worlds"),
  title: v.string(),
  description: v.union(v.string(), v.null()),
  bookCount: v.number(),
  bookIds: v.array(v.id("books")),
  entityCount: v.number(),
  updatedAt: v.number(),
});

function clean(text: string | undefined, max: number) {
  if (text === undefined) return undefined;
  const value = text.trim();
  if (value.length > max) throw new Error("Dünya bilgisi çok uzun.");
  return value || undefined;
}

async function ownWorld(ctx: MutationCtx, worldId: Id<"worlds">) {
  const userId = await requireUserId(ctx);
  const world = await ctx.db.get(worldId);
  if (!world || world.ownerId !== userId) throw new Error("Bu dünyayı düzenleyemezsin.");
  return { userId, world };
}

export const listMine = query({
  args: {},
  returns: v.array(worldSummary),
  handler: async (ctx) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return [];
    const worlds = await ctx.db
      .query("worlds")
      .withIndex("by_owner_and_updated", (q) => q.eq("ownerId", userId))
      .order("desc")
      .take(LIMITS.worlds);
    return await Promise.all(
      worlds.map(async (world) => {
        const [books, entities] = await Promise.all([
          ctx.db.query("bookWorlds").withIndex("by_world", (q) => q.eq("worldId", world._id)).take(LIMITS.books),
          ctx.db.query("worldEntities").withIndex("by_world", (q) => q.eq("worldId", world._id)).take(LIMITS.entities),
        ]);
        return {
          _id: world._id,
          title: world.title,
          description: world.description ?? null,
          bookCount: books.length,
          bookIds: books.map((book) => book.bookId),
          entityCount: entities.length,
          updatedAt: world.updatedAt,
        };
      }),
    );
  },
});

export const listForBook = query({
  args: { bookId: v.id("books") },
  returns: v.array(worldSummary),
  handler: async (ctx, args) => {
    const userId = await optionalUserId(ctx);
    const book = await ctx.db.get(args.bookId);
    if (!book || book.ownerId !== userId) return [];
    const links = await ctx.db.query("bookWorlds").withIndex("by_book", (q) => q.eq("bookId", args.bookId)).take(LIMITS.worlds);
    const worlds = await Promise.all(links.map((link) => ctx.db.get(link.worldId)));
    const result = [];
    for (const world of worlds) {
      if (!world || world.ownerId !== userId) continue;
      const [books, entities] = await Promise.all([
        ctx.db.query("bookWorlds").withIndex("by_world", (q) => q.eq("worldId", world._id)).take(LIMITS.books),
        ctx.db.query("worldEntities").withIndex("by_world", (q) => q.eq("worldId", world._id)).take(LIMITS.entities),
      ]);
      result.push({
        _id: world._id,
        title: world.title,
        description: world.description ?? null,
        bookCount: books.length,
        bookIds: books.map((book) => book.bookId),
        entityCount: entities.length,
        updatedAt: world.updatedAt,
      });
    }
    return result;
  },
});

export const get = query({
  args: { worldId: v.id("worlds") },
  returns: v.union(
    v.object({
      _id: v.id("worlds"),
      title: v.string(),
      description: v.union(v.string(), v.null()),
      books: v.array(v.object({ _id: v.id("books"), title: v.string(), description: v.union(v.string(), v.null()) })),
      entities: v.array(v.object({ _id: v.id("entities"), kind: v.string(), name: v.string(), summary: v.union(v.string(), v.null()) })),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const userId = await optionalUserId(ctx);
    const world = await ctx.db.get(args.worldId);
    if (!world || world.ownerId !== userId) return null;
    const bookLinks = await ctx.db.query("bookWorlds").withIndex("by_world", (q) => q.eq("worldId", world._id)).take(LIMITS.books);
    const entityLinks = await ctx.db.query("worldEntities").withIndex("by_world", (q) => q.eq("worldId", world._id)).take(LIMITS.entities);
    const [books, entities] = await Promise.all([
      Promise.all(bookLinks.map((link) => ctx.db.get(link.bookId))),
      Promise.all(entityLinks.map((link) => ctx.db.get(link.entityId))),
    ]);
    return {
      _id: world._id,
      title: world.title,
      description: world.description ?? null,
      books: books.filter((book): book is NonNullable<typeof book> => book !== null).map((book) => ({
        _id: book._id,
        title: book.title,
        description: book.description ?? null,
      })),
      entities: entities.filter((entity): entity is NonNullable<typeof entity> => entity !== null).map((entity) => ({
        _id: entity._id,
        kind: entity.kind,
        name: entity.name,
        summary: entity.summary ?? null,
      })),
    };
  },
});

export const create = mutation({
  args: { title: v.string(), description: v.optional(v.string()) },
  returns: v.id("worlds"),
  handler: async (ctx, args) => {
    const ownerId = await requireUserId(ctx);
    const title = clean(args.title, LIMITS.title);
    if (!title) throw new Error("Dünyaya bir ad ver.");
    const now = Date.now();
    return await ctx.db.insert("worlds", { ownerId, title, description: clean(args.description, LIMITS.description), createdAt: now, updatedAt: now });
  },
});

export const update = mutation({
  args: { worldId: v.id("worlds"), title: v.optional(v.string()), description: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { world } = await ownWorld(ctx, args.worldId);
    const patch: { title?: string; description?: string; updatedAt: number } = { updatedAt: Date.now() };
    if (args.title !== undefined) {
      const title = clean(args.title, LIMITS.title);
      if (!title) throw new Error("Dünyaya bir ad ver.");
      patch.title = title;
    }
    if (args.description !== undefined) patch.description = clean(args.description, LIMITS.description);
    await ctx.db.patch(world._id, patch);
    return null;
  },
});

export const attachBook = mutation({
  args: { worldId: v.id("worlds"), bookId: v.id("books") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { userId } = await ownWorld(ctx, args.worldId);
    const book = await ctx.db.get(args.bookId);
    if (!book || book.ownerId !== userId) throw new Error("Bu kitabı dünyaya bağlayamazsın.");
    const existing = await ctx.db.query("bookWorlds").withIndex("by_world_and_book", (q) => q.eq("worldId", args.worldId).eq("bookId", args.bookId)).unique();
    if (!existing) await ctx.db.insert("bookWorlds", { worldId: args.worldId, bookId: args.bookId, createdAt: Date.now() });
    await ctx.db.patch(args.worldId, { updatedAt: Date.now() });
    return null;
  },
});

export const detachBook = mutation({
  args: { worldId: v.id("worlds"), bookId: v.id("books") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ownWorld(ctx, args.worldId);
    const link = await ctx.db.query("bookWorlds").withIndex("by_world_and_book", (q) => q.eq("worldId", args.worldId).eq("bookId", args.bookId)).unique();
    if (link) await ctx.db.delete(link._id);
    return null;
  },
});
