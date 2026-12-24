import { v, type Infer } from "convex/values";

// How a writer's books, their shelf and the desk under it look. Theirs to
// choose; whoever opens their shelf sees it the same way.
export const BOOK_MODELS = ["framed", "leather", "modern", "label"] as const;
export const SHELF_MODELS = ["light", "wood", "floating", "night"] as const;
export const DESK_MODELS = ["card", "paper", "ink"] as const;

export type BookModel = (typeof BOOK_MODELS)[number];
export type ShelfModel = (typeof SHELF_MODELS)[number];
export type DeskModel = (typeof DESK_MODELS)[number];

export const shelfStyleValidator = v.object({
  book: v.union(v.literal("framed"), v.literal("leather"), v.literal("modern"), v.literal("label")),
  shelf: v.union(v.literal("light"), v.literal("wood"), v.literal("floating"), v.literal("night")),
  desk: v.union(v.literal("card"), v.literal("paper"), v.literal("ink")),
});
export type ShelfStyle = Infer<typeof shelfStyleValidator>;

export const DEFAULT_SHELF_STYLE: ShelfStyle = { book: "framed", shelf: "light", desk: "card" };
