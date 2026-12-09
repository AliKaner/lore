import { describe, expect, test } from "vitest";
import { COUNTER_FROM, PICKER_EMOJI, chatSeenKey, insertAtCursor, showCounter, unreadCount } from "@/lib/chat";
import { ROOM_EMOJI, ROOM_MESSAGE_MAX } from "@/convex/roomChat";

describe("unreadCount", () => {
  const messages = [
    { isMe: false, createdAt: 10 },
    { isMe: true, createdAt: 20 },
    { isMe: false, createdAt: 30 },
    { isMe: false, createdAt: 40 },
  ];
  test("counts only other people's messages after the last seen time", () => {
    expect(unreadCount(messages, 0)).toBe(3);
    expect(unreadCount(messages, 10)).toBe(2);
    expect(unreadCount(messages, 30)).toBe(1);
    expect(unreadCount(messages, 40)).toBe(0);
  });
  test("is zero with no messages", () => {
    expect(unreadCount([], 0)).toBe(0);
  });
});

describe("showCounter", () => {
  test("appears near the limit, counting an emoji as one character", () => {
    expect(showCounter("a".repeat(COUNTER_FROM - 1))).toBe(false);
    expect(showCounter("a".repeat(COUNTER_FROM))).toBe(true);
    expect(showCounter("😀".repeat(COUNTER_FROM - 1))).toBe(false);
    expect(showCounter("😀".repeat(COUNTER_FROM))).toBe(true);
  });
});

describe("insertAtCursor", () => {
  test("inserts at the caret and moves it after the emoji", () => {
    expect(insertAtCursor("merhaba", "😀", 3, 3)).toEqual({ text: "mer😀haba", caret: 5 });
  });
  test("replaces a selection", () => {
    expect(insertAtCursor("abcdef", "🔥", 1, 4)).toEqual({ text: "a🔥ef", caret: 3 });
  });
  test("leaves the text alone when it would pass the limit", () => {
    const full = "a".repeat(ROOM_MESSAGE_MAX);
    expect(insertAtCursor(full, "😀", 5, 5)).toEqual({ text: full, caret: 5 });
    const almost = "a".repeat(ROOM_MESSAGE_MAX - 1);
    expect(insertAtCursor(almost, "😀", 0, 0).text).toHaveLength(ROOM_MESSAGE_MAX + 1);
  });
});

describe("constants", () => {
  test("the quick-bar has no duplicates and the picker has none either", () => {
    expect(new Set(ROOM_EMOJI).size).toBe(ROOM_EMOJI.length);
    expect(new Set(PICKER_EMOJI).size).toBe(PICKER_EMOJI.length);
  });
  test("a room's seen key is its own", () => {
    expect(chatSeenKey("ABC234")).not.toBe(chatSeenKey("XYZ789"));
  });
});
