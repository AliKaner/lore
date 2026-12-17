// @vitest-environment node
import { describe, expect, test } from "vitest";
import {
  DEFAULT_SESSION_MINUTES,
  DEFAULT_STAGE,
  SESSION_MINUTES,
  STAGES,
  carriageFraction,
  clockText,
  isSessionMinutes,
  isStageId,
  nextSessionMinutes,
  nextStage,
  sessionProgress,
} from "@/lib/typewriter";

describe("scenes", () => {
  test("ids are unique and the default is one of them", () => {
    const ids = STAGES.map((stage) => stage.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain(DEFAULT_STAGE);
  });

  test("isStageId only accepts a known scene", () => {
    expect(isStageId("night")).toBe(true);
    expect(isStageId("dusk")).toBe(true);
    expect(isStageId("noon")).toBe(false);
    expect(isStageId(undefined)).toBe(false);
    expect(isStageId(3)).toBe(false);
  });

  test("nextStage goes round the scenes and comes back to the first", () => {
    expect(nextStage("night")).toBe("dusk");
    expect(nextStage("dusk")).toBe("day");
    expect(nextStage("day")).toBe("night");
    // Three steps are a full turn.
    expect(nextStage(nextStage(nextStage("dusk")))).toBe("dusk");
  });
});

describe("session length", () => {
  test("the default is one of the offered lengths", () => {
    expect(isSessionMinutes(DEFAULT_SESSION_MINUTES)).toBe(true);
    expect(isSessionMinutes(7)).toBe(false);
    expect(isSessionMinutes("15")).toBe(false);
  });

  test("nextSessionMinutes steps through the lengths and wraps", () => {
    expect(nextSessionMinutes(5)).toBe(10);
    expect(nextSessionMinutes(25)).toBe(45);
    expect(nextSessionMinutes(45)).toBe(5);
    expect(SESSION_MINUTES.map((minutes) => nextSessionMinutes(minutes))).toEqual([10, 15, 25, 45, 5]);
  });

  test("a length that is not offered goes to the first", () => {
    expect(nextSessionMinutes(7)).toBe(5);
    expect(nextSessionMinutes(-1)).toBe(5);
  });
});

describe("clockText", () => {
  test("shows minutes and seconds, both two digits", () => {
    expect(clockText(15 * 60_000)).toBe("15:00");
    expect(clockText(5 * 60_000)).toBe("05:00");
    expect(clockText(61_000)).toBe("01:01");
    expect(clockText(9_000)).toBe("00:09");
  });

  test("rounds up, so a moment left never reads 00:00", () => {
    expect(clockText(1)).toBe("00:01");
    expect(clockText(59_001)).toBe("01:00");
    expect(clockText(0)).toBe("00:00");
  });

  test("a negative time reads 00:00", () => {
    expect(clockText(-5000)).toBe("00:00");
  });
});

describe("sessionProgress", () => {
  test("starts at 0, ends at 1 and passes half at half", () => {
    expect(sessionProgress(600_000, 600_000)).toBe(0);
    expect(sessionProgress(600_000, 300_000)).toBe(0.5);
    expect(sessionProgress(600_000, 0)).toBe(1);
  });

  test("never leaves 0 to 1, and an empty session shows nothing", () => {
    expect(sessionProgress(600_000, 700_000)).toBe(0);
    expect(sessionProgress(600_000, -10)).toBe(1);
    expect(sessionProgress(0, 0)).toBe(0);
  });
});

describe("carriageFraction", () => {
  test("is 0 at the left margin and 1 at the right", () => {
    expect(carriageFraction(100, 100, 500)).toBe(0);
    expect(carriageFraction(500, 100, 500)).toBe(1);
    expect(carriageFraction(300, 100, 500)).toBe(0.5);
  });

  test("a caret outside the column stays on the rail", () => {
    expect(carriageFraction(40, 100, 500)).toBe(0);
    expect(carriageFraction(900, 100, 500)).toBe(1);
  });

  test("a column with no width leaves the carriage at the left", () => {
    expect(carriageFraction(300, 100, 100)).toBe(0);
    expect(carriageFraction(300, 500, 100)).toBe(0);
    expect(carriageFraction(300, Number.NaN, 100)).toBe(0);
  });
});
