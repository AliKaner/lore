import { describe, expect, test } from "vitest";
import { MAX_PET_NAME, PET_SPECIES, PET_STAGES, moodOf, petSpeciesValidator, stageOf } from "./petStages";

function literalsOf(validator: { kind: string; value?: unknown; members?: unknown[] }): string[] {
  if (validator.kind === "literal") return [String(validator.value)];
  expect(validator.kind).toBe("union");
  return (validator.members as (typeof validator)[]).flatMap(literalsOf);
}

const HOUR = 3_600_000;

describe("pet tables", () => {
  test("species list matches the validator", () => {
    expect([...PET_SPECIES].sort()).toEqual(literalsOf(petSpeciesValidator).sort());
    expect(new Set(PET_SPECIES).size).toBe(PET_SPECIES.length);
  });

  test("stages start at zero, are unique and strictly increasing", () => {
    expect(PET_STAGES[0].from).toBe(0);
    expect(new Set(PET_STAGES.map((s) => s.id)).size).toBe(PET_STAGES.length);
    for (let i = 1; i < PET_STAGES.length; i++) expect(PET_STAGES[i].from).toBeGreaterThan(PET_STAGES[i - 1].from);
  });

  test("name limit is positive", () => {
    expect(MAX_PET_NAME).toBeGreaterThan(0);
  });
});

describe("stageOf", () => {
  test.each([
    [0, "egg", 0],
    [99, "egg", 0],
    [100, "baby", 1],
    [1_999, "baby", 1],
    [2_000, "young", 2],
    [9_999, "young", 2],
    [10_000, "adult", 3],
    [39_999, "adult", 3],
    [40_000, "elder", 4],
    [10_000_000, "elder", 4],
  ])("%i words is %s", (food, id, index) => {
    const s = stageOf(food);
    expect(s.id).toBe(id);
    expect(s.index).toBe(index);
  });

  test("toNext counts down to the next boundary and progress is 0..1 within a stage", () => {
    expect(stageOf(0)).toMatchObject({ toNext: 100, progress: 0 });
    expect(stageOf(50)).toMatchObject({ toNext: 50, progress: 0.5 });
    expect(stageOf(99).toNext).toBe(1);
    expect(stageOf(100)).toMatchObject({ toNext: 1_900, progress: 0 });
    expect(stageOf(1_050).progress).toBeCloseTo(0.5, 10);
  });

  test("the last stage has no next and is fully grown", () => {
    expect(stageOf(40_000)).toMatchObject({ toNext: null, progress: 1 });
    expect(stageOf(1e9)).toMatchObject({ toNext: null, progress: 1 });
  });

  test("progress never exceeds 1 below the top and the stage never regresses as food grows", () => {
    let prev = -1;
    for (let food = 0; food <= 50_000; food += 37) {
      const s = stageOf(food);
      expect(s.index).toBeGreaterThanOrEqual(prev);
      expect(s.progress).toBeGreaterThanOrEqual(0);
      expect(s.progress).toBeLessThanOrEqual(1);
      prev = s.index;
    }
  });

  test("negative food is still an egg", () => {
    expect(stageOf(-5).id).toBe("egg");
  });
});

describe("moodOf", () => {
  const now = 1_000 * HOUR;
  test("never fed is hungry", () => {
    expect(moodOf(null, now)).toBe("hungry");
  });

  test.each([
    [0, "full"],
    [6 * HOUR - 1, "full"],
    [6 * HOUR, "content"],
    [24 * HOUR - 1, "content"],
    [24 * HOUR, "hungry"],
    [72 * HOUR - 1, "hungry"],
    [72 * HOUR, "starving"],
    [10_000 * HOUR, "starving"],
  ])("fed %i ms ago is %s", (age, mood) => {
    expect(moodOf(now - age, now)).toBe(mood);
  });

  test("a feeding timestamp slightly in the future (clock skew) counts as just fed", () => {
    expect(moodOf(now + 5_000, now)).toBe("full");
  });
});
