import { v, type Infer } from "convex/values";

// The looks a reader can give their bookmark. Each has its own colour so
// it stands out from the page; the first is the default.
export const bookmarkStyleValidator = v.union(
  v.literal("ribbon"),
  v.literal("flag"),
  v.literal("star"),
  v.literal("heart"),
  v.literal("feather"),
);
export type BookmarkStyle = Infer<typeof bookmarkStyleValidator>;

export const BOOKMARK_STYLES: BookmarkStyle[] = ["ribbon", "flag", "star", "heart", "feather"];
export const DEFAULT_BOOKMARK_STYLE: BookmarkStyle = "ribbon";
