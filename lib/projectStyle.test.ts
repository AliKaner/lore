// @vitest-environment node
import { describe, expect, test } from "vitest";
import { EN } from "@/lib/i18n/en";
import { ENTITY_KIND_ORDER } from "@/convex/entityKinds";
import { recordOfPreset } from "@/convex/projectStyle";
import { COLOR_INFO, ICON_COMPONENTS, PRESET_INFO, PROJECT_COLORS, PROJECT_ICONS, PROJECT_PRESETS, RECORD_KINDS, presetOf, templateHtml } from "@/lib/projectStyle";
import type { TreeItem } from "@/lib/projectTree";

const folder = (id: string, parentId: string | null, preset: string | null = null): TreeItem => ({ _id: id, parentId, type: "folder", title: id, order: 1, words: 0, preset });

describe("project style", () => {
  test("every colour, icon and kind is drawn and has English wording", () => {
    for (const id of PROJECT_COLORS) {
      expect(COLOR_INFO[id].hex).toMatch(/^#[0-9a-f]{6}$/u);
      expect(EN[COLOR_INFO[id].label], COLOR_INFO[id].label).toBeDefined();
    }
    for (const id of PROJECT_ICONS) expect(ICON_COMPONENTS[id], id).toBeDefined();
    for (const id of PROJECT_PRESETS) {
      const info = PRESET_INFO[id];
      expect(ICON_COMPONENTS[info.icon]).toBeDefined();
      expect(COLOR_INFO[info.color]).toBeDefined();
      for (const text of [info.label, info.hint, ...(info.headings ?? [])]) expect(EN[text], text).toBeDefined();
    }
  });

  test("a template is the kind's headings, each with room to write", () => {
    const html = templateHtml("lore", (key) => key.toUpperCase());
    expect(html.startsWith("<h2>ÖZET</h2><p></p>")).toBe(true);
    expect(html.match(/<h2>/gu)).toHaveLength(PRESET_INFO.lore.headings?.length ?? 0);
    // A kind whose documents are records has no template.
    expect(templateHtml("character", (key) => key)).toBe("");
  });

  test("a kind's documents are records of the world's own kinds, or text", () => {
    expect(recordOfPreset("character")).toBe("character");
    expect(recordOfPreset("faction")).toBe("group");
    expect(recordOfPreset("event")).toBe("event");
    expect(recordOfPreset("creature")).toBe("creature");
    expect(recordOfPreset("quest")).toBe("quest");
    expect(recordOfPreset("lore")).toBeNull();
    expect(recordOfPreset("idea")).toBeNull();
    // Every record kind can be made from the project page.
    expect([...RECORD_KINDS].sort()).toEqual([...ENTITY_KIND_ORDER, "event"].sort());
  });

  test("a document takes the kind of the nearest folder above it that has one", () => {
    const items = [folder("a", null, "character"), folder("b", "a"), folder("c", "b", "place"), folder("d", null)];
    expect(presetOf(items, "b")).toBe("character");
    expect(presetOf(items, "c")).toBe("place");
    expect(presetOf(items, "d")).toBeNull();
    expect(presetOf(items, null)).toBeNull();
  });
});

import { isProjectColor, isProjectIcon, isProjectPreset, projectRecordValidator } from "@/convex/projectStyle";
import { colorHex, iconFor, isPreset } from "@/lib/projectStyle";

const NOT_IN_ANY_LIST = ["", " ", "Rose", "ROSE", "rose ", "gül", "İ", "constructor", "__proto__", "toString", "hasOwnProperty", "valueOf", "0", "length"];

describe("convex/projectStyle: lists", () => {
  test("no colour, icon or kind appears twice, and all are lowercase ASCII words", () => {
    for (const list of [PROJECT_COLORS, PROJECT_ICONS, PROJECT_PRESETS]) {
      expect(new Set(list).size).toBe(list.length);
      for (const id of list) expect(id).toMatch(/^[a-z]+$/u);
    }
  });

  test("each guard accepts its own list and nothing else, including inherited object names", () => {
    for (const id of PROJECT_COLORS) expect(isProjectColor(id)).toBe(true);
    for (const id of PROJECT_ICONS) expect(isProjectIcon(id)).toBe(true);
    for (const id of PROJECT_PRESETS) expect(isProjectPreset(id)).toBe(true);
    for (const value of NOT_IN_ANY_LIST) {
      expect(isProjectColor(value), value).toBe(false);
      expect(isProjectIcon(value), value).toBe(false);
      expect(isProjectPreset(value), value).toBe(false);
    }
    // A colour name is not an icon, and a kind is not a colour.
    expect(isProjectIcon("rose")).toBe(false);
    expect(isProjectColor("map")).toBe(false);
    expect(isProjectPreset("user")).toBe(false);
  });

  test("a kind that makes records makes a different record each, and the rest are text kinds", () => {
    const records = PROJECT_PRESETS.map((p) => recordOfPreset(p)).filter((r) => r !== null);
    expect(new Set(records).size).toBe(records.length);
    expect(records).toHaveLength(11);
    for (const preset of PROJECT_PRESETS) {
      // A text kind starts from headings; a record kind has none.
      expect(recordOfPreset(preset) === null, preset).toBe((PRESET_INFO[preset].headings?.length ?? 0) > 0);
    }
  });

  test("the record validator takes the world's kinds and 'event'", () => {
    const literals = new Set<string>();
    const collect = (validator: { kind: string; value?: unknown; members?: unknown[] }) => {
      if (validator.kind === "literal") literals.add(String(validator.value));
      for (const member of (validator.members ?? []) as (typeof validator)[]) collect(member);
    };
    collect(projectRecordValidator as never);
    expect([...literals].sort()).toEqual([...ENTITY_KIND_ORDER, "event"].sort());
  });
});

describe("lib/projectStyle: lookups", () => {
  test("colorHex gives the colour's hex, and null for anything that is not one", () => {
    for (const id of PROJECT_COLORS) expect(colorHex(id)).toBe(COLOR_INFO[id].hex);
    for (const value of [...NOT_IN_ANY_LIST, null, undefined]) expect(colorHex(value), String(value)).toBeNull();
  });

  test("iconFor gives the icon, and null for anything that is not one", () => {
    for (const id of PROJECT_ICONS) expect(iconFor(id)).toBe(ICON_COMPONENTS[id]);
    for (const value of [...NOT_IN_ANY_LIST, null, undefined]) expect(iconFor(value), String(value)).toBeNull();
  });

  test("isPreset only accepts kinds", () => {
    for (const id of PROJECT_PRESETS) expect(isPreset(id)).toBe(true);
    for (const value of [...NOT_IN_ANY_LIST, null, undefined]) expect(isPreset(value), String(value)).toBe(false);
  });

  test("colours and icons are all distinct, so two choices never look the same", () => {
    const hexes = PROJECT_COLORS.map((c) => COLOR_INFO[c].hex);
    expect(new Set(hexes).size).toBe(hexes.length);
    expect(new Set(PROJECT_ICONS.map((i) => ICON_COMPONENTS[i])).size).toBe(PROJECT_ICONS.length);
  });
});

describe("templateHtml: more", () => {
  test("every text kind gives one heading-plus-room pair per heading, and record kinds give nothing", () => {
    for (const preset of PROJECT_PRESETS) {
      const html = templateHtml(preset, (k) => k);
      const headings = PRESET_INFO[preset].headings ?? [];
      expect(html.match(/<h2>/gu)?.length ?? 0, preset).toBe(headings.length);
      expect(html.match(/<p><\/p>/gu)?.length ?? 0, preset).toBe(headings.length);
    }
  });

  test("translated wording cannot inject markup", () => {
    const html = templateHtml("idea", () => `<img src=x onerror=alert(1)> & "q"`);
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt; &amp; \"q\"");
  });

  test("the headings go through the translator one by one, in order", () => {
    const asked: string[] = [];
    templateHtml("lore", (key) => (asked.push(key), key));
    expect(asked).toEqual(PRESET_INFO.lore.headings);
  });
});

describe("presetOf: more", () => {
  const f = (id: string, parentId: string | null, preset: string | null = null) => folder(id, parentId, preset);

  test("an unknown folder id or a preset string that is not a kind gives nothing", () => {
    const items = [f("a", null, "constructor"), f("b", "a", "")];
    expect(presetOf(items, "zzz")).toBeNull();
    expect(presetOf(items, "b")).toBeNull();
    expect(presetOf([], "a")).toBeNull();
  });

  test("a nested kind overrides one above, and a kind-less folder in between is skipped", () => {
    const items = [f("a", null, "place"), f("b", "a"), f("c", "b"), f("d", "c", "event")];
    expect(presetOf(items, "c")).toBe("place");
    expect(presetOf(items, "d")).toBe("event");
  });

  test("a parent loop ends instead of spinning, and still finds a kind inside the loop", () => {
    const loop = [f("p", "q"), f("q", "p")];
    expect(presetOf(loop, "p")).toBeNull();
    const withKind = [f("p", "q", "idea"), f("q", "p")];
    expect(presetOf(withKind, "q")).toBe("idea");
  });

  test("a deep chain finds the kind at the very top", () => {
    const items = [f("n0", null, "lore"), ...Array.from({ length: 500 }, (_, i) => f(`n${i + 1}`, `n${i}`))];
    expect(presetOf(items, "n500")).toBe("lore");
  });
});
