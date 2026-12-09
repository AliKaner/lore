// What a writing room's chat allows, shared by the server (to validate) and
// the room panel (to draw the quick-bar and the counter).

export const ROOM_MESSAGE_MAX = 300;

// The only bodies a message of kind "emoji" may have: a fixed set of
// one-tap reactions. Free text may still contain any emoji.
export const ROOM_EMOJI = ["👍", "❤️", "😂", "🎉", "🔥", "☕", "✍️", "👏", "😴", "🙌"] as const;

// Length as a writer sees it: an emoji is one character, not two UTF-16 units.
export function messageLength(text: string) {
  return Array.from(text).length;
}

export function isRoomEmoji(body: string) {
  return (ROOM_EMOJI as readonly string[]).includes(body);
}
