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
