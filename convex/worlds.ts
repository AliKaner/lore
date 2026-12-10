import { mutation, query, type MutationCtx, type QueryCtx } from "./lib/functions";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { requireUserId } from "./users";
import { optionalUserId, viewableBook } from "./access";
import { contentMarks } from "./contentFlags";
import { entityKindValidator } from "./entityKinds";
import { ancestorsOf, ensureBookWorld, linkBookEntitiesToWorld, wouldNestInItself, worldsOfBook } from "./worldLinks";

const LIMITS = { title: 160, description: 4000, worlds: 100, books: 200, entities: 500, events: 120 };

const worldSummary = v.object({
  _id: v.id("worlds"),
  title: v.string(),
  description: v.union(v.string(), v.null()),
  parentId: v.union(v.id("worlds"), v.null()),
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

async function summarize(ctx: QueryCtx, world: Doc<"worlds">) {
  const [books, entities] = await Promise.all([
    ctx.db.query("bookWorlds").withIndex("by_world", (q) => q.eq("worldId", world._id)).take(LIMITS.books),
    ctx.db.query("worldEntities").withIndex("by_world", (q) => q.eq("worldId", world._id)).take(LIMITS.entities),
  ]);
  return {
    _id: world._id,
    title: world.title,
    description: world.description ?? null,
    parentId: world.parentWorldId ?? null,
    bookCount: books.length,
    bookIds: books.map((book) => book.bookId),
    entityCount: entities.length,
    updatedAt: world.updatedAt,
  };
}

// The parent must be the writer's own, and not inside this world.
async function checkParent(ctx: MutationCtx, userId: Id<"users">, worldId: Id<"worlds"> | null, parentId: Id<"worlds">) {
  const parent = await ctx.db.get(parentId);
  if (!parent || parent.ownerId !== userId) throw new Error("Bu dünyanın içine koyamazsın.");
  if (worldId !== null && (await wouldNestInItself(ctx, worldId, parentId))) {
    throw new Error("Bir dünya kendi içindeki bir dünyanın içine konamaz.");
  }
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
    return await Promise.all(worlds.map((world) => summarize(ctx, world)));
  },
});

export const listForBook = query({
  args: { bookId: v.id("books") },
  returns: v.array(worldSummary),
  handler: async (ctx, args) => {
    const userId = await optionalUserId(ctx);
    const book = await ctx.db.get(args.bookId);
    if (!book || book.ownerId !== userId) return [];
    const worlds = await worldsOfBook(ctx, args.bookId);
    return await Promise.all(worlds.filter((world) => world.ownerId === userId).map((world) => summarize(ctx, world)));
  },
});

export const get = query({
  args: { worldId: v.id("worlds") },
  returns: v.union(
    v.object({
      _id: v.id("worlds"),
      title: v.string(),
      description: v.union(v.string(), v.null()),
      // Above it, outermost first, and the worlds directly inside it.
      path: v.array(v.object({ _id: v.id("worlds"), title: v.string() })),
      children: v.array(v.object({ _id: v.id("worlds"), title: v.string() })),
      books: v.array(v.object({ _id: v.id("books"), title: v.string(), description: v.union(v.string(), v.null()), adult: v.boolean(), smut: v.boolean() })),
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
    const [books, entities, above, inside] = await Promise.all([
      Promise.all(bookLinks.map((link) => ctx.db.get(link.bookId))),
      Promise.all(entityLinks.map((link) => ctx.db.get(link.entityId))),
      ancestorsOf(ctx, world),
      ctx.db.query("worlds").withIndex("by_parent", (q) => q.eq("parentWorldId", world._id)).take(LIMITS.worlds),
    ]);
    return {
      _id: world._id,
      title: world.title,
      description: world.description ?? null,
      path: above.reverse().map((w) => ({ _id: w._id, title: w.title })),
      children: inside.filter((w) => w.ownerId === userId).map((w) => ({ _id: w._id, title: w.title })),
      books: books.filter((book): book is NonNullable<typeof book> => book !== null).map((book) => ({
        _id: book._id,
        title: book.title,
        description: book.description ?? null,
        ...contentMarks(book),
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
  args: { title: v.string(), description: v.optional(v.string()), parentWorldId: v.optional(v.id("worlds")) },
  returns: v.id("worlds"),
  handler: async (ctx, args) => {
    const ownerId = await requireUserId(ctx);
    const title = clean(args.title, LIMITS.title);
    if (!title) throw new Error("Dünyaya bir ad ver.");
    if (args.parentWorldId !== undefined) await checkParent(ctx, ownerId, null, args.parentWorldId);
    const now = Date.now();
    return await ctx.db.insert("worlds", {
      ownerId,
      title,
      description: clean(args.description, LIMITS.description),
      parentWorldId: args.parentWorldId,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = mutation({
  args: {
    worldId: v.id("worlds"),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    // null takes the world out of the one it was in.
    parentWorldId: v.optional(v.union(v.id("worlds"), v.null())),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { userId, world } = await ownWorld(ctx, args.worldId);
    const patch: { title?: string; description?: string; parentWorldId?: Id<"worlds"> | undefined; autoForBookId?: undefined; updatedAt: number } = {
      updatedAt: Date.now(),
    };
    if (args.title !== undefined) {
      const title = clean(args.title, LIMITS.title);
      if (!title) throw new Error("Dünyaya bir ad ver.");
      patch.title = title;
      // A name the writer chose is theirs: the book's title stops steering it.
      if (title !== world.title) patch.autoForBookId = undefined;
    }
    if (args.description !== undefined) patch.description = clean(args.description, LIMITS.description);
    if (args.parentWorldId !== undefined) {
      if (args.parentWorldId !== null) await checkParent(ctx, userId, world._id, args.parentWorldId);
      patch.parentWorldId = args.parentWorldId ?? undefined;
    }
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
    // The book's characters live in this world now too.
    await linkBookEntitiesToWorld(ctx, args.bookId, args.worldId);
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

// Makes sure the book has a world (one with its own name if it had none).
// Books made before worlds existed get theirs the first time their owner
// opens them.
export const ensureForBook = mutation({
  args: { bookId: v.id("books") },
  returns: v.id("worlds"),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const book = await ctx.db.get(args.bookId);
    if (!book || book.ownerId !== userId) throw new Error("Bu kitabın dünyasını düzenleyemezsin.");
    return await ensureBookWorld(ctx, book);
  },
});

const universeEntity = v.object({
  _id: v.id("entities"),
  kind: entityKindValidator,
  name: v.string(),
  summary: v.union(v.string(), v.null()),
  coverUrl: v.union(v.string(), v.null()),
});

// The universe a book happens in, for whoever can read the book: the worlds
// it is in (with the ones above them), its characters and places, and the
// events of those worlds. Events that belong to another book of the same
// world are left out, so one book's story doesn't give away another's.
export const universeOfBook = query({
  args: { bookId: v.id("books") },
  returns: v.object({
    worlds: v.array(v.object({ _id: v.id("worlds"), title: v.string(), path: v.array(v.string()) })),
    entities: v.array(universeEntity),
    events: v.array(
      v.object({
        _id: v.id("events"),
        title: v.string(),
        description: v.union(v.string(), v.null()),
        year: v.union(v.number(), v.null()),
        dateLabel: v.union(v.string(), v.null()),
        worldTitle: v.union(v.string(), v.null()),
      }),
    ),
  }),
  handler: async (ctx, args) => {
    const empty = { worlds: [], entities: [], events: [] };
    const book = await viewableBook(ctx, args.bookId, await optionalUserId(ctx));
    if (book === null) return empty;

    const worlds = await worldsOfBook(ctx, args.bookId);
    const shownWorlds = [];
    const lineage = new Map<Id<"worlds">, Doc<"worlds">>();
    for (const world of worlds) {
      const above = await ancestorsOf(ctx, world);
      shownWorlds.push({ _id: world._id, title: world.title, path: above.reverse().map((w) => w.title) });
      lineage.set(world._id, world);
      for (const parent of above) lineage.set(parent._id, parent);
    }

    const links = await ctx.db.query("bookEntities").withIndex("by_book", (q) => q.eq("bookId", args.bookId)).take(LIMITS.entities);
    const entityDocs = await Promise.all(links.map((link) => ctx.db.get(link.entityId)));
    const entities = await Promise.all(
      entityDocs
        .filter((entity): entity is Doc<"entities"> => entity !== null)
        .map(async (entity) => {
          const cover = entity.images.find((image) => image.slot === undefined);
          return {
            _id: entity._id,
            kind: entity.kind,
            name: entity.name,
            summary: entity.summary ?? null,
            coverUrl: cover ? await ctx.storage.getUrl(cover.storageId) : null,
          };
        }),
    );

    const events = new Map<Id<"events">, Doc<"events">>();
    for (const worldId of lineage.keys()) {
      const rows = await ctx.db.query("events").withIndex("by_world", (q) => q.eq("worldId", worldId)).take(LIMITS.events);
      for (const event of rows) if (event.bookId === undefined || event.bookId === args.bookId) events.set(event._id, event);
    }
    const ownRows = await ctx.db.query("events").withIndex("by_book", (q) => q.eq("bookId", args.bookId)).take(LIMITS.events);
    for (const event of ownRows) events.set(event._id, event);

    const sorted = [...events.values()]
      .sort((a, b) => {
        if (a.year === undefined && b.year === undefined) return a.order - b.order;
        if (a.year === undefined) return 1;
        if (b.year === undefined) return -1;
        return a.year - b.year || a.order - b.order;
      })
      .slice(0, LIMITS.events);

    return {
      worlds: shownWorlds,
      entities,
      events: sorted.map((event) => ({
        _id: event._id,
        title: event.title,
        description: event.description ?? null,
        year: event.year ?? null,
        dateLabel: event.dateLabel ?? null,
        worldTitle: event.worldId ? (lineage.get(event.worldId)?.title ?? null) : null,
      })),
    };
  },
});
