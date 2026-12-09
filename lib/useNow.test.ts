import { describe, expect, test } from "vitest";
import { timeAgo } from "@/lib/useNow";

const NOW = 1_800_000_000_000;
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ago = (ms: number, locale: "en" | "tr" = "en") => timeAgo(NOW - ms, NOW, locale);

describe("timeAgo", () => {
  test("no clock yet (server render, now = 0) shows nothing rather than a nonsense age", () => {
    expect(timeAgo(NOW, 0)).toBe("");
    expect(timeAgo(0, 0, "en")).toBe("");
  });

  test("under a minute is 'just now', in both directions and both languages", () => {
    for (const ms of [0, 1, 29 * SECOND, 59 * SECOND, 59_499]) {
      expect(ago(ms)).toBe("just now");
      expect(ago(-ms)).toBe("just now");
      expect(ago(ms, "tr")).toBe("az önce");
    }
  });

  test("each unit starts at its threshold", () => {
    expect(ago(MINUTE)).toBe("1 minute ago");
    expect(ago(59 * MINUTE)).toBe("59 minutes ago");
    expect(ago(HOUR)).toBe("1 hour ago");
    expect(ago(23 * HOUR)).toBe("23 hours ago");
    expect(ago(DAY)).toBe("yesterday");
    expect(ago(3 * DAY)).toBe("3 days ago");
    expect(ago(7 * DAY)).toBe("last week");
    expect(ago(14 * DAY)).toBe("2 weeks ago");
    expect(ago(30 * DAY)).toBe("last month");
    expect(ago(90 * DAY)).toBe("3 months ago");
    expect(ago(365 * DAY)).toBe("last year");
    expect(ago(3 * 365 * DAY)).toBe("3 years ago");
  });

  test("the future reads as 'in …', for scheduled things", () => {
    expect(ago(-2 * HOUR)).toBe("in 2 hours");
    expect(ago(-DAY)).toBe("tomorrow");
    expect(ago(-5 * MINUTE)).toBe("in 5 minutes");
  });

  test("Turkish uses Turkish words", () => {
    expect(ago(5 * MINUTE, "tr")).toBe("5 dakika önce");
    expect(ago(2 * HOUR, "tr")).toBe("2 saat önce");
    expect(ago(DAY, "tr")).toBe("dün");
    expect(ago(-2 * HOUR, "tr")).toBe("2 saat sonra");
  });

  test("the default language is Turkish", () => {
    expect(timeAgo(NOW - 2 * HOUR, NOW)).toBe("2 saat önce");
  });

  test("the unit never gets finer as the gap grows (no '3 minutes' after '2 hours')", () => {
    const rank = (text: string) => ["just now", "minute", "hour", "yesterday|day", "week", "month", "year"].findIndex((p) => new RegExp(p).test(text));
    let previous = 0;
    for (let ms = 0; ms < 5 * 365 * DAY; ms += 3 * HOUR + 7 * MINUTE) {
      const r = rank(ago(ms));
      expect(r, ago(ms)).toBeGreaterThanOrEqual(previous);
      previous = r;
    }
  });

  test("the age is rounded, not truncated: 89s is one minute, 91s is two", () => {
    expect(ago(89 * SECOND)).toBe("1 minute ago");
    expect(ago(91 * SECOND)).toBe("2 minutes ago");
  });
});
