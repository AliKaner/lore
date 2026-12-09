// The plain words of a text, kept next to it (`searchText` on chapters and
// project documents) so Convex's full-text index can look inside it, and the
// window of words around a match that the search results show.

// The most of a text that is indexed; the rest of a very long chapter is not
// searchable.
export const MAX_SEARCH_TEXT = 120_000;

type JsonNode = { type?: string; text?: string; content?: JsonNode[] };

// What a reader would read: words only. Author notes are marks whose note
// lives in an attribute, so it never gets in; a document-link chip has no
// text of its own; line and block ends become spaces.
export function searchTextOf(content: string): string {
  let text = "";
  try {
    const walk = (node: JsonNode) => {
      if (text.length > MAX_SEARCH_TEXT) return;
      if (node.type === "text") text += node.text ?? "";
      else if (node.type === "hardBreak") text += " ";
      else if (node.type === "docLink") return;
      node.content?.forEach(walk);
      if (node.content) text += " ";
    };
    walk(JSON.parse(content) as JsonNode);
  } catch {
    text = content.replace(/<[^<>]+>/g, " ");
  }
  text = text.replace(/\s+/gu, " ").trim().slice(0, MAX_SEARCH_TEXT);
  // Never end on half of a surrogate pair.
  const last = text.charCodeAt(text.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? text.slice(0, -1) : text;
}

export type SnippetPart = { text: string; hit: boolean };

const MAX_TERMS = 16;
const BEFORE = 60;
const AFTER = 130;

function termsOf(query: string): string[] {
  const words = query.split(/[^\p{L}\p{N}]+/u).filter((word) => word !== "");
  return [...new Set(words)].slice(0, MAX_TERMS).sort((a, b) => b.length - a.length);
}

// A short window of `text` around the first place a searched word starts,
// cut into pieces so the matched words can be highlighted. A match the index
// found through a typo has no exact place; the window then opens the text.
export function snippetOf(text: string, query: string): SnippetPart[] {
  const terms = termsOf(query);
  const escaped = terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const matcher =
    terms.length === 0 ? null : new RegExp(`(?<![\\p{L}\\p{N}])(?:${escaped.join("|")})[\\p{L}\\p{N}]*`, "giu");
  const first = matcher?.exec(text) ?? null;
  const at = first?.index ?? 0;

  let start = Math.max(0, at - BEFORE);
  if (start > 0) {
    const gap = text.indexOf(" ", start);
    start = gap === -1 || gap >= at ? start : gap + 1;
  }
  let end = Math.min(text.length, at + AFTER);
  if (end < text.length) {
    const gap = text.lastIndexOf(" ", end);
    end = gap > at ? gap : end;
  }
  const window = text.slice(start, end);

  const parts: SnippetPart[] = [];
  if (start > 0) parts.push({ text: "…", hit: false });
  let cursor = 0;
  if (matcher) {
    matcher.lastIndex = 0;
    for (let match = matcher.exec(window); match !== null; match = matcher.exec(window)) {
      if (match.index > cursor) parts.push({ text: window.slice(cursor, match.index), hit: false });
      parts.push({ text: match[0], hit: true });
      cursor = match.index + match[0].length;
    }
  }
  if (cursor < window.length) parts.push({ text: window.slice(cursor), hit: false });
  if (end < text.length) parts.push({ text: "…", hit: false });
  return parts;
}
