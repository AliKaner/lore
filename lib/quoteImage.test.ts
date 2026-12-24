import { describe, expect, it } from "vitest";
import { cutQuote, postText, unquote, wrapLines } from "@/lib/quoteImage";

const measure = (s: string) => s.length;

describe("the quote picture", () => {
  it("takes off the marks a passage already has, and only those", () => {
    expect(unquote("“God bless you!”")).toBe("God bless you!");
    expect(unquote('"Evet."')).toBe("Evet.");
    expect(unquote("“Evet” dedi, “hayır”")).toBe("“Evet” dedi, “hayır”");
  });

  it("wraps words and cuts one longer than a line", () => {
    expect(wrapLines("bir iki üç dört", 7, measure)).toEqual(["bir iki", "üç dört"]);
    expect(wrapLines("abcdefgh ij", 3, measure)).toEqual(["abc", "def", "gh", "ij"]);
  });

  it("cuts a long passage at a word, keeping it a piece of the text", () => {
    expect(cutQuote("bir iki üçdört", 12)).toBe("bir iki");
    expect(cutQuote("bir iki", 12)).toBe("bir iki");
    expect(cutQuote("aaaaaaaa", 3)).toBe("aaa");
  });

  it("keeps a post within X's length with its link", () => {
    const text = postText("kelime ".repeat(80), "Bölüm VIII");
    expect(text.length + 24).toBeLessThanOrEqual(280);
    expect(text.endsWith("” — Bölüm VIII")).toBe(true);
  });
});
