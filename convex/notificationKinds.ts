import { v } from "convex/values";

export const notificationKind = v.union(
  v.literal("branch"),
  v.literal("comment"),
  v.literal("proposal"),
  v.literal("proposalMerged"),
  v.literal("proposalClosed"),
  v.literal("member"),
  v.literal("follow"),
  v.literal("newChapter"),
);
export type NotificationKind = typeof notificationKind.type;
