import { describe, expect, test } from "vitest";
import { ENTITY_KIND_ORDER } from "./entityKinds";
import {
  PROJECT_COLORS,
  PROJECT_ICONS,
  PROJECT_PRESETS,
  isProjectColor,
  isProjectIcon,
  isProjectPreset,
  projectRecordValidator,
  recordOfPreset,
} from "./projectStyle";

function literalsOf(validator: { kind: string; value?: unknown; members?: unknown[] }): string[] {
  if (validator.kind === "literal") return [String(validator.value)];
  expect(validator.kind).toBe("union");
  return (validator.members as (typeof validator)[]).flatMap(literalsOf);
}

describe("project style tables", () => {
  test("colours, icons and presets have no duplicates", () => {
    for (const list of [PROJECT_COLORS, PROJECT_ICONS, PROJECT_PRESETS]) expect(new Set(list).size).toBe(list.length);
  });

  test("the type guards accept every listed value and nothing else", () => {
    for (const c of PROJECT_COLORS) expect(isProjectColor(c)).toBe(true);
    for (const i of PROJECT_ICONS) expect(isProjectIcon(i)).toBe(true);
    for (const p of PROJECT_PRESETS) expect(isProjectPreset(p)).toBe(true);
    for (const bad of ["", "Rose", "constructor", "__proto__", "rose "]) {
      expect(isProjectColor(bad)).toBe(false);
      expect(isProjectIcon(bad)).toBe(false);
      expect(isProjectPreset(bad)).toBe(false);
    }
    // Namespaces don't leak into each other.
    expect(isProjectColor("user")).toBe(false);
    expect(isProjectIcon("rose")).toBe(false);
    expect(isProjectPreset("rose")).toBe(false);
  });

  test("a record is any entity kind or an event", () => {
    expect(literalsOf(projectRecordValidator).sort()).toEqual([...ENTITY_KIND_ORDER, "event"].sort());
  });

  test("record presets make a valid record; text-only presets make none", () => {
    const records = literalsOf(projectRecordValidator);
    const none = PROJECT_PRESETS.filter((p) => recordOfPreset(p) === null);
    expect(none.sort()).toEqual(["idea", "lore"]);
    for (const p of PROJECT_PRESETS) {
      const r = recordOfPreset(p);
      if (r !== null) expect(records).toContain(r);
    }
  });

  test("every entity kind and events can be made from some preset, once each", () => {
    const made = PROJECT_PRESETS.map(recordOfPreset).filter((r) => r !== null);
    expect([...made].sort()).toEqual([...ENTITY_KIND_ORDER, "event"].sort());
  });

  test("faction folders hold groups", () => {
    expect(recordOfPreset("faction")).toBe("group");
  });
});
