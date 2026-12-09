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

import { messageLength } from "@/convex/roomChat";

describe("chat: limits", () => {
  test("the counter starts before the limit, and the picker emoji are each one character", () => {
    expect(COUNTER_FROM).toBeGreaterThan(0);
    expect(COUNTER_FROM).toBeLessThan(ROOM_MESSAGE_MAX);
    for (const emoji of ["😀", "👍"]) expect(messageLength(emoji)).toBe(1);
  });

  test("showCounter is false for nothing and true at and past the limit", () => {
    expect(showCounter("")).toBe(false);
    expect(showCounter("a".repeat(ROOM_MESSAGE_MAX))).toBe(true);
    expect(showCounter("a".repeat(ROOM_MESSAGE_MAX + 50))).toBe(true);
  });

  test("showCounter counts Turkish letters one each, whatever their UTF-16 size", () => {
    expect(showCounter("ğ".repeat(COUNTER_FROM - 1))).toBe(false);
    expect(showCounter("İ".repeat(COUNTER_FROM))).toBe(true);
  });
});

describe("insertAtCursor: boundaries", () => {
  test("filling the message exactly to the limit is allowed; one more is not", () => {
    const base = "a".repeat(ROOM_MESSAGE_MAX - 1);
    expect(messageLength(insertAtCursor(base, "😀", base.length, base.length).text)).toBe(ROOM_MESSAGE_MAX);
    const full = "a".repeat(ROOM_MESSAGE_MAX);
    expect(insertAtCursor(full, "😀", 0, 0).text).toBe(full);
  });

  test("a full message can still swap a selection for an emoji", () => {
    const full = "a".repeat(ROOM_MESSAGE_MAX);
    const out = insertAtCursor(full, "😀", 10, 12);
    expect(messageLength(out.text)).toBe(ROOM_MESSAGE_MAX - 1);
    expect(out.caret).toBe(12);
  });

  test("at the start, at the end and in an empty text", () => {
    expect(insertAtCursor("abc", "🔥", 0, 0)).toEqual({ text: "🔥abc", caret: 2 });
    expect(insertAtCursor("abc", "🔥", 3, 3)).toEqual({ text: "abc🔥", caret: 5 });
    expect(insertAtCursor("", "🔥", 0, 0)).toEqual({ text: "🔥", caret: 2 });
  });

  test("the caret lands right after the inserted text, in UTF-16 units the input understands", () => {
    for (const emoji of PICKER_EMOJI) {
      const out = insertAtCursor("ab", emoji, 1, 1);
      expect(out.text.slice(out.caret)).toBe("b");
      expect(out.text.slice(1, out.caret)).toBe(emoji);
    }
  });

  test("Turkish text around the caret is kept intact", () => {
    expect(insertAtCursor("İğdır ışık", "🌙", 5, 6)).toEqual({ text: "İğdır🌙ışık", caret: 7 });
  });
});

describe("unreadCount (more)", () => {
  test("messages from other people at exactly the seen time are read", () => {
    expect(unreadCount([{ isMe: false, createdAt: 50 }], 50)).toBe(0);
    expect(unreadCount([{ isMe: false, createdAt: 51 }], 50)).toBe(1);
  });

  test("one's own messages never count, and the order of the list does not matter", () => {
    const mine = Array.from({ length: 5 }, (_, i) => ({ isMe: true, createdAt: 100 + i }));
    expect(unreadCount(mine, 0)).toBe(0);
    const mixed = [{ isMe: false, createdAt: 5 }, { isMe: true, createdAt: 9 }, { isMe: false, createdAt: 3 }];
    expect(unreadCount(mixed, 0)).toBe(unreadCount([...mixed].reverse(), 0));
  });

  test("only falls as the seen time grows", () => {
    const msgs = Array.from({ length: 20 }, (_, i) => ({ isMe: i % 3 === 0, createdAt: i * 10 }));
    let last = Infinity;
    for (let seen = 0; seen <= 200; seen += 7) {
      const n = unreadCount(msgs, seen);
      expect(n).toBeLessThanOrEqual(last);
      last = n;
    }
  });
});

describe("chatSeenKey", () => {
  test("keeps each room's code apart, case included, and is stable", () => {
    expect(chatSeenKey("abc")).not.toBe(chatSeenKey("ABC"));
    expect(chatSeenKey("ABC234")).toBe(chatSeenKey("ABC234"));
    expect(chatSeenKey("")).not.toBe(chatSeenKey("x"));
  });
});
