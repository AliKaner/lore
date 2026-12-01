// Anchoring a spot in rendered prose to a quote of its words, so a note or
// bookmark still finds its place after small edits elsewhere in the text.
// Shared by passage notes and reading bookmarks.

export function surface(container: HTMLElement | null) {
  return container?.querySelector<HTMLElement>(".ProseMirror") ?? null;
}

// The text nodes of the page and, for each non-space character, where it is:
// quotes are matched ignoring spaces and line breaks.
export function textMap(root: HTMLElement) {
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

// Where a quote's words are: the occurrence whose preceding text matches what
// was before them when it was anchored, else the first.
export function locate(map: ReturnType<typeof textMap>, anchor: { quote: string; before: string }) {
  const q = squash(anchor.quote);
  if (!q) return null;
  const before = squash(anchor.before);
  let best = -1;
  for (let i = map.flat.indexOf(q); i >= 0; i = map.flat.indexOf(q, i + 1)) {
    if (best < 0) best = i;
    if (before && map.flat.slice(Math.max(0, i - before.length), i) === before) {
      best = i;
      break;
    }
  }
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
