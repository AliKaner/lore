import { describe, expect, test } from "vitest";
import { levelInfo } from "@/lib/levels";

describe("levelInfo titles", () => {
  const table: [number, string][] = [
    [1, "Çırak Okuyucu"],
    [2, "Çırak Okuyucu"],
    [3, "Meraklı Okuyucu"],
    [5, "Meraklı Okuyucu"],
    [6, "Hikaye Avcısı"],
    [10, "Hikaye Avcısı"],
    [11, "Usta Okuyucu"],
    [20, "Usta Okuyucu"],
    [21, "Efsanevi Okuyucu"],
    [999, "Efsanevi Okuyucu"],
  ];
  test.each(table)("level %i is %s", (level, title) => {
    expect(levelInfo(level, 0).title).toBe(title);
  });

  test("a level below the first (0, negative) still gets the lowest title", () => {
    expect(levelInfo(0, 0).title).toBe("Çırak Okuyucu");
    expect(levelInfo(-4, 0).title).toBe("Çırak Okuyucu");
  });

  test("titles only ever step up with the level and each has a badge", () => {
    const seen: string[] = [];
    for (let level = 1; level <= 40; level++) {
      const { title, badge } = levelInfo(level, 0);
      expect(badge.length).toBeGreaterThan(0);
      if (seen[seen.length - 1] !== title) seen.push(title);
    }
    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
  });
});

describe("levelInfo progress", () => {
  test("progress is the xp inside the current hundred", () => {
    for (const [xp, into] of [[0, 0], [1, 1], [99, 99], [100, 0], [101, 1], [250, 50], [1234, 34]] as const) {
      const info = levelInfo(1, xp);
      expect(info.xpIntoLevel).toBe(into);
      expect(info.progressPercent).toBe(into);
      expect(info.xpForNextLevel).toBe(100);
    }
  });

  test("progress stays within 0-99 for any non-negative xp", () => {
    for (let xp = 0; xp < 1000; xp += 7) {
      const { progressPercent } = levelInfo(3, xp);
      expect(progressPercent).toBeGreaterThanOrEqual(0);
      expect(progressPercent).toBeLessThan(100);
    }
  });
});
