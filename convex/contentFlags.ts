import { v } from "convex/values";

// Content markers a writer can put on a writing: "+18" (adult content) and
// "smut" (explicit sexual content). Smut is always +18 as well, so the two
// are stored as `adult` and `smut`, and `smut` implies `adult`.
export const contentFlagsArgs = {
  adult: v.optional(v.boolean()),
  smut: v.optional(v.boolean()),
};

export function normalizeFlags(flags: { adult?: boolean; smut?: boolean }) {
  const smut = flags.smut === true;
  return { adult: smut || flags.adult === true, smut };
}
