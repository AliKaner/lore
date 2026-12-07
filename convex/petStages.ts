import { v, type Infer } from "convex/values";

// A writer's pet grows on the words they write ("food"): one word, one bite.
// Shared by the server (to validate) and the screen (to draw).

export const petSpeciesValidator = v.union(
  v.literal("owl"),
  v.literal("fox"),
  v.literal("cat"),
  v.literal("dragon"),
  v.literal("octopus"),
);
export type PetSpecies = Infer<typeof petSpeciesValidator>;
export const PET_SPECIES: PetSpecies[] = ["owl", "fox", "cat", "dragon", "octopus"];

export const PET_STAGES = [
  { id: "egg", from: 0 },
  { id: "baby", from: 100 },
  { id: "young", from: 2_000 },
  { id: "adult", from: 10_000 },
  { id: "elder", from: 40_000 },
] as const;
export type PetStage = (typeof PET_STAGES)[number]["id"];

export function stageOf(food: number) {
  let index = 0;
  PET_STAGES.forEach((stage, i) => {
    if (food >= stage.from) index = i;
  });
  const next = PET_STAGES[index + 1];
  return {
    id: PET_STAGES[index].id,
    index,
    // Words to the next stage, and how far along this stage it is (0..1).
    toNext: next ? next.from - food : null,
    progress: next ? (food - PET_STAGES[index].from) / (next.from - PET_STAGES[index].from) : 1,
  };
}

const HOUR = 3_600_000;

// How the pet feels, from how long ago it last ate. `now` is passed in so
// a screen can show it without reading the clock while rendering.
export function moodOf(fedAt: number | null, now: number): "full" | "content" | "hungry" | "starving" {
  if (fedAt === null) return "hungry";
  const age = now - fedAt;
  if (age < 6 * HOUR) return "full";
  if (age < 24 * HOUR) return "content";
  if (age < 72 * HOUR) return "hungry";
  return "starving";
}

export const MAX_PET_NAME = 24;
