// One colour for each of the (at most five) people at a writing table, so a
// name, a photo, a progress bar and a chat bubble can be told apart at a glance.
// All five carry white text at a readable contrast.
export const ROOM_COLORS = ["#2563eb", "#b45309", "#047857", "#7e22ce", "#be123c"] as const;

// The colour of `id`: by its place among the table's members (so five people
// never share one), or, for someone who has left but whose words are still in
// the chat, a steady pick from the id.
export function roomColor(id: string, members: readonly string[]): string {
  const place = members.indexOf(id);
  if (place >= 0) return ROOM_COLORS[place % ROOM_COLORS.length];
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return ROOM_COLORS[hash % ROOM_COLORS.length];
}
