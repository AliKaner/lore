import { ROOM_MESSAGE_MAX, messageLength } from "@/convex/roomChat";

// Pure helpers for a writing room's chat. (Relative times come from
// lib/useNow.ts's timeAgo.)

// The counter appears this close to the limit.
export const COUNTER_FROM = ROOM_MESSAGE_MAX - 60;

// The picker for emoji inside a text: wider than the one-tap quick-bar.
export const PICKER_EMOJI = [
  "😀", "😄", "😅", "🙂", "😉", "😍", "🥰", "😎",
  "🤔", "😬", "😢", "😭", "😡", "🥱", "😴", "🤯",
  "👍", "👎", "👏", "🙌", "🙏", "💪", "✌️", "👋",
  "❤️", "💔", "🔥", "✨", "🎉", "⭐", "🌙", "☀️",
  "☕", "🍵", "🍪", "🍫", "📖", "✍️", "📚", "🦉",
];

export function showCounter(text: string) {
  return messageLength(text) >= COUNTER_FROM;
}

// How many messages from other people came after the last one the writer
// saw (a timestamp, 0 if never).
export function unreadCount(messages: readonly { isMe: boolean; createdAt: number }[], seenAt: number) {
  let n = 0;
  for (const message of messages) if (!message.isMe && message.createdAt > seenAt) n++;
  return n;
}

// Where the last-seen time of a room's chat is kept on this device.
export function chatSeenKey(code: string) {
  return `booktion:oda-sohbet:${code}`;
}

// `insert` put over the selection (start..end, in UTF-16 units as an input
// reports them) of `text`, and the caret to put after it. Unchanged if the
// result would pass the limit.
export function insertAtCursor(text: string, insert: string, start: number, end: number) {
  const next = text.slice(0, start) + insert + text.slice(end);
  if (messageLength(next) > ROOM_MESSAGE_MAX) return { text, caret: end };
  return { text: next, caret: start + insert.length };
}
