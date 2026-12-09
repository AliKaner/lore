import { v, type Infer } from "convex/values";

// The colours a reader can give an underline or a post-it: the theme's own
// warm and cool colours, plus a rose and a sage.
export const markColorValidator = v.union(v.literal("caramel"), v.literal("sapphire"), v.literal("rose"), v.literal("sage"));
export type MarkColor = Infer<typeof markColorValidator>;

export const MARK_COLORS: MarkColor[] = ["caramel", "sapphire", "rose", "sage"];

// Underlines made before they had a colour were all drawn in the cool one.
export const LEGACY_QUOTE_COLOR: MarkColor = "sapphire";
