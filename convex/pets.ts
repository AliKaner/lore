import { mutation, query, type MutationCtx } from "./lib/functions";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { requireUserId } from "./users";
import { optionalUserId } from "./access";
import { MAX_PET_NAME, petSpeciesValidator } from "./petStages";

// One pet per writer. It eats the words they write (see feedPet, called from
// goals.recordWriting) and grows through the stages in petStages.ts.

const petValidator = v.object({
  _id: v.id("pets"),
  species: petSpeciesValidator,
  name: v.string(),
  food: v.number(),
  fedAt: v.union(v.number(), v.null()),
  createdAt: v.number(),
});

export const mine = query({
  args: {},
  returns: v.union(petValidator, v.null()),
  handler: async (ctx) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return null;
    const pet = await ctx.db
      .query("pets")
      .withIndex("by_owner", (q) => q.eq("ownerId", userId))
      .unique();
    if (!pet) return null;
    return {
      _id: pet._id,
      species: pet.species,
      name: pet.name,
      food: pet.food,
      fedAt: pet.fedAt ?? null,
      createdAt: pet.createdAt,
    };
  },
});

function cleanName(name: string) {
  const trimmed = name.trim().slice(0, MAX_PET_NAME);
  if (!trimmed) throw new Error("Evcil hayvanına bir ad ver.");
  return trimmed;
}

export const adopt = mutation({
  args: { species: petSpeciesValidator, name: v.string() },
  returns: v.id("pets"),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const existing = await ctx.db
      .query("pets")
      .withIndex("by_owner", (q) => q.eq("ownerId", userId))
      .unique();
    if (existing) throw new Error("Zaten bir evcil hayvanın var.");
    return await ctx.db.insert("pets", {
      ownerId: userId,
      species: args.species,
      name: cleanName(args.name),
      food: 0,
      createdAt: Date.now(),
    });
  },
});

export const rename = mutation({
  args: { name: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const pet = await ctx.db
      .query("pets")
      .withIndex("by_owner", (q) => q.eq("ownerId", userId))
      .unique();
    if (!pet) throw new Error("Önce bir evcil hayvan edin.");
    await ctx.db.patch(pet._id, { name: cleanName(args.name) });
    return null;
  },
});

// Called when words are written: the pet eats the ones that were added.
export async function feedPet(ctx: MutationCtx, ownerId: Id<"users">, words: number) {
  if (words <= 0) return;
  const pet = await ctx.db
    .query("pets")
    .withIndex("by_owner", (q) => q.eq("ownerId", ownerId))
    .unique();
  if (!pet) return;
  await ctx.db.patch(pet._id, { food: pet.food + words, fedAt: Date.now() });
}
