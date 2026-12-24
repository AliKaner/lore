import { v, type Infer } from "convex/values";

// The colours a reader can give an underline or a post-it: the theme's own
// warm and cool colours, plus a rose and a sage.
export const markColorValidator = v.union(
  v.literal("caramel"),
  v.literal("sapphire"),
  v.literal("rose"),
  v.literal("sage"),
  v.literal("coral"),
  v.literal("teal"),
  v.literal("violet"),
  v.literal("crimson"),
);
export type MarkColor = Infer<typeof markColorValidator>;

// The first four are everyone's; the rest come with Booktions Plus.
export const FREE_MARK_COLORS: MarkColor[] = ["caramel", "sapphire", "rose", "sage"];
export const PLUS_MARK_COLORS: MarkColor[] = ["coral", "teal", "violet", "crimson"];
export const MARK_COLORS: MarkColor[] = [...FREE_MARK_COLORS, ...PLUS_MARK_COLORS];

export const isPlusColor = (color: MarkColor) => PLUS_MARK_COLORS.includes(color);

// Underlines made before they had a colour were all drawn in the cool one.
export const LEGACY_QUOTE_COLOR: MarkColor = "sapphire";
