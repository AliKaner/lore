import type { Node as PMNode } from "@tiptap/pm/model";

// What part of a document an edit touched, so a long text is only reworked
// where it changed: the top-level blocks around the difference, as positions
// in the new document. Null when nothing differs.
export function changedBlocks(before: PMNode, after: PMNode): { from: number; to: number } | null {
  const start = before.content.findDiffStart(after.content);
  if (start === null) return null;
  const end = before.content.findDiffEnd(after.content)!;
  // With repeated text the two searches can cross.
  const to = end.b + Math.max(0, start - Math.min(end.a, end.b));
  return blocksAround(after, start, to);
}

// The top-level blocks a range lies in.
export function blocksAround(doc: PMNode, from: number, to: number) {
  const size = doc.content.size;
  const $from = doc.resolve(Math.max(0, Math.min(from, size)));
  const $to = doc.resolve(Math.max(0, Math.min(to, size)));
  return { from: $from.depth ? $from.before(1) : $from.pos, to: $to.depth ? $to.after(1) : $to.pos };
}
