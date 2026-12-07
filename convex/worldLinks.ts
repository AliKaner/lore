import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./lib/functions";

// How books, characters and worlds hang together:
// - a book is linked to the worlds it happens in (bookWorlds),
// - the characters of a book are linked to those worlds too (worldEntities),
// - worlds nest (parentWorldId), so a world can sit inside a larger one.

export const MAX_DEPTH = 12;

// The worlds a book is in, nearest first.
export async function worldsOfBook(ctx: QueryCtx, bookId: Id<"books">) {
  const links = await ctx.db.query("bookWorlds").withIndex("by_book", (q) => q.eq("bookId", bookId)).take(50);
  const worlds = await Promise.all(links.map((link) => ctx.db.get(link.worldId)));
  return worlds.filter((world): world is Doc<"worlds"> => world !== null);
}

// The chain of worlds above this one, nearest first. Stops at a loop or
// after MAX_DEPTH, so bad data can't run away.
export async function ancestorsOf(ctx: QueryCtx, world: Doc<"worlds">) {
  const chain: Doc<"worlds">[] = [];
  const seen = new Set<Id<"worlds">>([world._id]);
  let next = world.parentWorldId;
  while (next && chain.length < MAX_DEPTH && !seen.has(next)) {
    seen.add(next);
    const parent = await ctx.db.get(next);
    if (!parent) break;
    chain.push(parent);
    next = parent.parentWorldId;
  }
  return chain;
}

// Whether putting `worldId` inside `parentId` would make a loop: a world
// can't sit inside itself or inside anything it contains.
export async function wouldNestInItself(ctx: QueryCtx, worldId: Id<"worlds">, parentId: Id<"worlds">) {
  if (worldId === parentId) return true;
  const parent = await ctx.db.get(parentId);
  if (!parent) return false;
  const above = await ancestorsOf(ctx, parent);
  return above.some((world) => world._id === worldId);
}

export async function linkEntityToWorld(ctx: MutationCtx, worldId: Id<"worlds">, entityId: Id<"entities">) {
  const existing = await ctx.db
    .query("worldEntities")
    .withIndex("by_world_and_entity", (q) => q.eq("worldId", worldId).eq("entityId", entityId))
    .unique();
  if (existing === null) await ctx.db.insert("worldEntities", { worldId, entityId, createdAt: Date.now() });
}

// Every character of the book belongs to the book's worlds.
export async function linkBookEntitiesToWorld(ctx: MutationCtx, bookId: Id<"books">, worldId: Id<"worlds">) {
  const links = await ctx.db.query("bookEntities").withIndex("by_book", (q) => q.eq("bookId", bookId)).take(500);
  for (const link of links) await linkEntityToWorld(ctx, worldId, link.entityId);
}

export async function linkEntityToBookWorlds(ctx: MutationCtx, bookId: Id<"books">, entityId: Id<"entities">) {
  for (const world of await worldsOfBook(ctx, bookId)) await linkEntityToWorld(ctx, world._id, entityId);
}

// A book with no world gets one of the same name, so its characters and
// events always have somewhere to live. Safe to call again.
export async function ensureBookWorld(ctx: MutationCtx, book: Doc<"books">) {
  const existing = await worldsOfBook(ctx, book._id);
  if (existing.length > 0) return existing[0]._id;
  const now = Date.now();
  const worldId = await ctx.db.insert("worlds", {
    ownerId: book.ownerId,
    title: book.title.trim().slice(0, 160) || "Adsız dünya",
    autoForBookId: book._id,
    createdAt: now,
    updatedAt: now,
  });
  await ctx.db.insert("bookWorlds", { worldId, bookId: book._id, createdAt: now });
  await linkBookEntitiesToWorld(ctx, book._id, worldId);
  return worldId;
}

// A renamed book renames the world that was made for it, unless the writer
// has already given that world a name of their own.
export async function followBookTitle(ctx: MutationCtx, book: Doc<"books">, newTitle: string) {
  for (const world of await worldsOfBook(ctx, book._id)) {
    if (world.autoForBookId === book._id && world.title === book.title) {
      await ctx.db.patch(world._id, { title: newTitle.trim().slice(0, 160) || world.title, updatedAt: Date.now() });
    }
  }
}
