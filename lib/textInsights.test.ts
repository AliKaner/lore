import { describe, expect, it } from "vitest";
import { textInsights } from "@/lib/textInsights";

describe("textInsights", () => {
  it("counts words, long sentences, and repeated words from editor JSON", () => {
    const content = JSON.stringify({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Deneme deneme deneme. Bu cümle kısa." }] }],
    });
    const result = textInsights(content);
    expect(result.words).toBe(6);
    expect(result.sentences).toBe(2);
    expect(result.repeats).toEqual([{ word: "deneme", count: 3 }]);
    expect(result.longSentences).toBe(0);
  });

  it("falls back to plain text when content is not JSON", () => {
    const result = textInsights("Bir iki üç dört.");
    expect(result.words).toBe(4);
    expect(result.sentences).toBe(1);
  });
});
