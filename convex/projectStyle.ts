import { v, type Infer } from "convex/values";
import { entityKindValidator } from "./entityKinds";

// How a project's folders and documents can be dressed up: a colour and an
// icon each, and — for folders — a kind (a character folder, a place folder…)
// whose documents are real records of that kind (or start from a template).
// Shared by the server (to accept only these) and the workspace (to draw
// them; see lib/projectStyle.ts).
export const PROJECT_COLORS = ["rose", "amber", "lime", "teal", "sky", "violet", "slate"] as const;

export const PROJECT_ICONS = [
  "user",
  "users",
  "pin",
  "map",
  "castle",
  "swords",
  "scroll",
  "book",
  "lightbulb",
  "flag",
  "clock",
  "heart",
  "skull",
  "star",
  "gem",
  "tree",
  "ship",
  "flask",
  "music",
  "search",
  "crown",
  "flame",
  "moon",
  "sun",
  "mountain",
  "sparkles",
  "feather",
  "compass",
  "shield",
  "key",
  "eye",
  "cat",
] as const;

export const PROJECT_PRESETS = [
  "character",
  "place",
  "event",
  "item",
  "faction",
  "creature",
  "quest",
  "country",
  "race",
  "building",
  "weapon",
  "lore",
  "idea",
] as const;

// What a document can be besides text: a named thing of the writer's world
// (an `entities` row) or a timeline event (an `events` row).
export const projectRecordValidator = v.union(entityKindValidator, v.literal("event"));
export type ProjectRecord = Infer<typeof projectRecordValidator>;

export type ProjectColor = (typeof PROJECT_COLORS)[number];
export type ProjectIcon = (typeof PROJECT_ICONS)[number];
export type ProjectPreset = (typeof PROJECT_PRESETS)[number];

// The presets whose documents are records, and which record each makes.
// The rest (research, ideas) are plain text pages.
const PRESET_RECORDS: Partial<Record<ProjectPreset, ProjectRecord>> = {
  character: "character",
  place: "place",
  event: "event",
  item: "item",
  faction: "group",
  creature: "creature",
  quest: "quest",
  country: "country",
  race: "race",
  building: "building",
  weapon: "weapon",
};

export const recordOfPreset = (preset: ProjectPreset): ProjectRecord | null => PRESET_RECORDS[preset] ?? null;

export const isProjectColor = (value: string): value is ProjectColor => (PROJECT_COLORS as readonly string[]).includes(value);
export const isProjectIcon = (value: string): value is ProjectIcon => (PROJECT_ICONS as readonly string[]).includes(value);
export const isProjectPreset = (value: string): value is ProjectPreset => (PROJECT_PRESETS as readonly string[]).includes(value);
