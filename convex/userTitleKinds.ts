import { v, type Infer } from "convex/values";

// The titles shown beside a writer's name on their profile (beta tester,
// admin, …). Shared by the server (to validate what the `userTitles` table
// holds) and the profile (to draw it). The wording lives in lib/userTitles.ts.
export const USER_TITLES = [
  "admin",
  "moderator",
  "founder",
  "editor",
  "betaTester",
  "translator",
  "supporter",
  "vip",
] as const;

export const userTitleValidator = v.union(
  v.literal("admin"),
  v.literal("moderator"),
  v.literal("founder"),
  v.literal("editor"),
  v.literal("betaTester"),
  v.literal("translator"),
  v.literal("supporter"),
  v.literal("vip"),
);

export type UserTitle = Infer<typeof userTitleValidator>;
