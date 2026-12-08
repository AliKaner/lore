// How a project's folders and documents can be dressed up: a colour and an
// icon each, and — for folders — a kind (a character folder, a place folder…)
// whose documents start from a template. Shared by the server (to accept only
// these) and the workspace (to draw them; see lib/projectStyle.ts).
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

export const PROJECT_PRESETS = ["character", "place", "event", "item", "faction", "lore", "idea"] as const;

export type ProjectColor = (typeof PROJECT_COLORS)[number];
export type ProjectIcon = (typeof PROJECT_ICONS)[number];
export type ProjectPreset = (typeof PROJECT_PRESETS)[number];

export const isProjectColor = (value: string): value is ProjectColor => (PROJECT_COLORS as readonly string[]).includes(value);
export const isProjectIcon = (value: string): value is ProjectIcon => (PROJECT_ICONS as readonly string[]).includes(value);
export const isProjectPreset = (value: string): value is ProjectPreset => (PROJECT_PRESETS as readonly string[]).includes(value);
