// Anchoring a spot in rendered prose to a quote of its words, so a note or
// bookmark still finds its place after small edits elsewhere in the text.
// Shared by passage notes and reading bookmarks.

export function surface(container: HTMLElement | null) {
  return container?.querySelector<HTMLElement>(".ProseMirror") ?? null;
}

// The text of the page without spaces, and for each of its characters where
// it is: quotes are matched ignoring spaces and line breaks.
export interface TextMap {
  flat: string;
  at: { node: Text; offset: number }[];
}

export function textMap(root: HTMLElement): TextMap {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text);
  let flat = "";
  const at: { node: Text; offset: number }[] = [];
  for (const node of nodes) {
    const text = node.data;
    for (let i = 0; i < text.length; i++) {
      if (/\s/u.test(text[i])) continue;
      flat += text[i];
      at.push({ node, offset: i });
    }
  }
  return { flat, at };
}

export const squash = (s: string) => s.replace(/\s+/gu, "");

// Which occurrence of a squashed quote in the squashed text an anchor means:
// the one whose preceding text matches what was before the words when it was
// anchored, else the first. -1 when the words are not there at all.
export function pickOccurrence(flat: string, quote: string, before: string) {
  if (!quote) return -1;
  let best = -1;
  for (let i = flat.indexOf(quote); i >= 0; i = flat.indexOf(quote, i + 1)) {
    if (best < 0) best = i;
    if (before && flat.slice(Math.max(0, i - before.length), i) === before) return i;
  }
  return best;
}

// Where a quote's words are on the page.
export function locate(map: TextMap, anchor: { quote: string; before: string }) {
  const q = squash(anchor.quote);
  const best = pickOccurrence(map.flat, q, squash(anchor.before));
  if (best < 0) return null;
  const start = map.at[best];
  const end = map.at[best + q.length - 1];
  const range = document.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset + 1);
  return range;
}

const QUOTE_LEN = 24;
const BEFORE_LEN = 32;

// The anchor for a single point the reader clicked: the words starting
// there, and the words just before, in the same shape a selection-based
// anchor uses — so `locate` finds either one the same way.
export function anchorAtPoint(root: HTMLElement, point: Range): { quote: string; before: string } | null {
  const map = textMap(root);
  if (!map.flat) return null;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let index = 0;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = (n as Text).data;
    const isTarget = n === point.startContainer;
    const limit = isTarget ? Math.min(point.startOffset, text.length) : text.length;
    for (let i = 0; i < limit; i++) {
      if (!/\s/u.test(text[i])) index++;
    }
    if (isTarget) break;
  }
  index = Math.min(index, Math.max(0, map.flat.length - 1));
  const quote = map.flat.slice(index, index + QUOTE_LEN);
  const before = map.flat.slice(Math.max(0, index - BEFORE_LEN), index);
  return quote ? { quote, before } : null;
}

// The anchor for a whole range (a selection, or one line): its own text as
// the quote, and the words just before its start for disambiguation.
export function anchorForRange(root: HTMLElement, range: Range): { quote: string; before: string } | null {
  const quote = range.toString();
  if (!squash(quote)) return null;
  const point = anchorAtPoint(root, range);
  return point ? { quote, before: point.before } : null;
}

// The one visual line of text sitting at viewport height `y`, inside a
// block-level element (paragraph, heading, list item…) under it — not a
// whole wrapped paragraph, the single line a ruler would be pointing at.
export function lineRangeAtY(root: HTMLElement, y: number): Range | null {
  const box = root.getBoundingClientRect();
  const el = document.elementFromPoint(box.left + box.width / 2, y);
  if (!el || !root.contains(el)) return null;
  const block = el.closest("p, li, h1, h2, h3, h4, blockquote") as HTMLElement | null;
  if (!block || !root.contains(block)) return null;
  const whole = document.createRange();
  whole.selectNodeContents(block);
  const line = Array.from(whole.getClientRects()).find((r) => y >= r.top && y <= r.bottom && r.width > 0);
  if (!line) return null;
  const start = document.caretRangeFromPoint?.(line.left + 1, (line.top + line.bottom) / 2);
  const end = document.caretRangeFromPoint?.(line.right - 1, (line.top + line.bottom) / 2);
  if (!start || !end) return null;
  const range = document.createRange();
  range.setStart(start.startContainer, start.startOffset);
  range.setEnd(end.startContainer, end.startOffset);
  return range.collapsed ? null : range;
}

// The longest quote a note, underline or post-it keeps (the server cuts it
// there), so a longer selection cannot be anchored whole.
export const MAX_ANCHOR_CHARS = 400;

// The most specific of `marks` (the shortest words) lying under the point
// (x, y) of the viewport, if any: what a click or a hover on tinted words means.
export function markAtPoint<T extends { range: Range }>(marks: T[], x: number, y: number): T | null {
  let hit: T | null = null;
  let hitSize = Infinity;
  for (const mark of marks) {
    const under = Array.from(mark.range.getClientRects()).some(
      (r) => x >= r.left - 1 && x <= r.right + 1 && y >= r.top && y <= r.bottom,
    );
    if (!under) continue;
    const size = mark.range.toString().length;
    if (size < hitSize) {
      hit = mark;
      hitSize = size;
    }
  }
  return hit;
}
