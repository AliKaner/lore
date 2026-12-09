import { describe, expect, test } from "vitest";
import { AVERAGE_WPM, FLOW_WPM, readingTime } from "@/lib/readingTime";

// A `t` that exposes which message and variables were chosen.
const t = (text: string, vars?: Record<string, string | number>) => `${text}|${vars ? JSON.stringify(vars) : ""}`;
const num = (n: number) => n.toFixed(1);
const read = (words: number, wpm = AVERAGE_WPM) => readingTime(words, wpm, t, num);

describe("readingTime", () => {
  test("anything under a minute reads as about a minute, including no words", () => {
    expect(read(0)).toBe("~1 dk|");
    expect(read(1)).toBe("~1 dk|");
    expect(read(AVERAGE_WPM - 1)).toBe("~1 dk|");
  });

  test("minutes are rounded to the nearest whole minute", () => {
    expect(read(AVERAGE_WPM)).toBe('~{n} dk|{"n":1}');
    expect(read(AVERAGE_WPM * 1.49)).toBe('~{n} dk|{"n":1}');
    expect(read(AVERAGE_WPM * 1.5)).toBe('~{n} dk|{"n":2}');
    expect(read(AVERAGE_WPM * 45)).toBe('~{n} dk|{"n":45}');
  });

  test("an hour or more switches to hours with one decimal", () => {
    expect(read(AVERAGE_WPM * 60)).toBe('~{n} saat|{"n":"1.0"}');
    expect(read(AVERAGE_WPM * 90)).toBe('~{n} saat|{"n":"1.5"}');
    expect(read(AVERAGE_WPM * 600)).toBe('~{n} saat|{"n":"10.0"}');
  });

  test("minutes that round up to 60 are an hour, never '~60 dk'", () => {
    for (const minutes of [59.5, 59.7, 59.99]) {
      const result = read(AVERAGE_WPM * minutes);
      expect(result).toContain("~{n} saat");
    }
    expect(read(AVERAGE_WPM * 59.4)).toBe('~{n} dk|{"n":59}');
  });

  test("the unit switches from minutes to hours once and never back as the text grows", () => {
    let sawHours = false;
    let lastMinutes = 0;
    for (let words = 0; words <= 40_000; words += 137) {
      const out = read(words, FLOW_WPM);
      if (out.includes("saat")) sawHours = true;
      else {
        expect(sawHours).toBe(false);
        const minutes = /"n":(\d+)/u.exec(out)?.[1];
        if (minutes) {
          expect(Number(minutes)).toBeGreaterThanOrEqual(lastMinutes);
          lastMinutes = Number(minutes);
        }
      }
    }
    expect(sawHours).toBe(true);
  });

  test("flow reading is faster than the average pace for the same text", () => {
    expect(FLOW_WPM).toBeGreaterThan(AVERAGE_WPM);
    expect(read(90_000, FLOW_WPM)).toBe('~{n} saat|{"n":"3.3"}');
    expect(read(90_000)).toBe('~{n} saat|{"n":"6.8"}');
  });
});
