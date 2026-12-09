import { v } from "convex/values";

export const notificationKind = v.union(
  v.literal("branch"),
  v.literal("comment"),
  v.literal("proposal"),
  v.literal("proposalMerged"),
  v.literal("proposalClosed"),
  v.literal("member"),
  // The writing's owner invited you to co-write it; accept or decline in
  // /my-writing. (`member` is what invitations were before: kept for the
  // rows already stored.)
  v.literal("invite"),
  v.literal("follow"),
  v.literal("newChapter"),
  v.literal("note"),
  v.literal("betaJoined"),
  // The team answered a message in the support thread.
  v.literal("support"),
  // The writing's owner took one of your branches down.
  v.literal("branchHidden"),
);
export type NotificationKind = typeof notificationKind.type;
