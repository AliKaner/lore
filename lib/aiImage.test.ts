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
