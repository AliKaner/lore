import { v, type Infer } from "convex/values";

// What a work diary entry can be. Tasks carry a done flag; meetings,
// training and feedback carry the people involved (attendees, trainees,
// who commented) and an outcome (decision, result, what to do about it).
export const workLogKindValidator = v.union(
  v.literal("work"),
  v.literal("task"),
  v.literal("meeting"),
  v.literal("training"),
  v.literal("feedback"),
  v.literal("said"),
  v.literal("done"),
  v.literal("help"),
  v.literal("learning"),
);

export type WorkLogKind = Infer<typeof workLogKindValidator>;

export const WORK_LOG_KINDS: WorkLogKind[] = [
  "task",
  "meeting",
  "training",
  "feedback",
  "work",
  "done",
  "help",
  "learning",
  "said",
];
