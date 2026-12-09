import { describe, expect, test } from "vitest";
import { AI_IMAGE_TEXT, aiSubjectForSlot } from "@/lib/aiImage";

describe("AI image button text", () => {
  test("every subject has its own label and a 'soon' tooltip", () => {
    const labels = Object.values(AI_IMAGE_TEXT).map((text) => text.label);
    expect(new Set(labels).size).toBe(labels.length);
    for (const { label, hint } of Object.values(AI_IMAGE_TEXT)) {
      expect(label.startsWith("AI ile ")).toBe(true);
      expect(hint.startsWith("Yakında: ")).toBe(true);
    }
  });

  test("a record's picture field picks its subject by key", () => {
    expect(aiSubjectForSlot("map")).toBe("map");
    expect(aiSubjectForSlot("plan")).toBe("plan");
    expect(aiSubjectForSlot("anything-else")).toBe("picture");
  });
});

describe("AI image button text (invariants)", () => {
  test("every subject a slot can name has text, for any key including inherited object names", () => {
    for (const key of ["map", "plan", "", "Map", "PLAN", " map", "constructor", "__proto__", "toString", "hasOwnProperty", "harita", "ı", "İ"]) {
      const subject = aiSubjectForSlot(key);
      expect(Object.hasOwn(AI_IMAGE_TEXT, subject), key).toBe(true);
    }
  });

  test("only 'map' and 'plan' are special, everything else is a plain picture", () => {
    const special = ["map", "plan"].filter((k) => aiSubjectForSlot(k) !== "picture");
    expect(special).toEqual(["map", "plan"]);
    expect(aiSubjectForSlot("cover")).toBe("picture");
    expect(aiSubjectForSlot("avatar")).toBe("picture");
  });

  test("labels and hints are distinct per subject and never empty", () => {
    const entries = Object.values(AI_IMAGE_TEXT);
    expect(new Set(entries.map((e) => e.hint)).size).toBe(entries.length);
    for (const { label, hint } of entries) {
      expect(label.trim()).not.toBe("");
      expect(hint.trim()).not.toBe("");
    }
  });
});
