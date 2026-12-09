import type { Node as PMNode } from "@tiptap/pm/model";
import { chordRanges, isSectionLine } from "@/lib/lyrics";

// Where the verse is in a document, for the poetry aid.
//
// A poem block ("poem" node) is verse wherever it stands, in a story or an
// essay as much as in a poetry book: each paragraph is a line, a line break
// inside a paragraph is one too, and an empty line starts the next stanza.
// In writings of poetry and lyrics the whole text is verse (`whole`), the
// older way: a paragraph with line breaks is a stanza, and so is a run of
// one-line paragraphs between empty ones.

export const POEM_NODE = "poem";

// A line of verse: its text, where it ends in the document and the
// document position of each of its characters.
export type VerseLine = { text: string; end: number; map: number[] };
export type VerseStanza = { lines: VerseLine[]; poem: PMNode | null };
export type VersePoem = { node: PMNode; pos: number };

// The lines of a textblock, split at its hard breaks. `pos` is where the
// block starts.
function linesOf(block: PMNode, pos: number): VerseLine[] {
  const lines: VerseLine[] = [];
  let current: VerseLine = { text: "", end: pos + 1, map: [] };
  block.forEach((child, childOffset) => {
    const at = pos + 1 + childOffset;
    if (child.type.name === "hardBreak") {
      lines.push(current);
      current = { text: "", end: at + 1, map: [] };
      return;
    }
    if (child.isText && child.text) {
      // Chords ("[Am]") aren't sung: they don't count.
      const skip = chordRanges(child.text);
      for (let i = 0; i < child.text.length; i++) {
        if (skip.some(([from, to]) => i >= from && i < to)) continue;
        current.map.push(at + i);
        current.text += child.text[i];
      }
      current.end = at + child.text.length;
    }
  });
  lines.push(current);
  return lines;
}

function scan(parent: PMNode, base: number, poem: PMNode | null, stanzas: VerseStanza[]) {
  let run: VerseLine[] = [];
  const flush = () => {
    if (run.length > 0) stanzas.push({ lines: run, poem });
    run = [];
  };
  parent.forEach((block, offset) => {
    // Headings and song section labels ("[Nakarat]") stand between stanzas.
    if (!block.isTextblock || block.type.name === "heading" || isSectionLine(block.textContent)) {
      flush();
      return;
    }
    const lines = linesOf(block, base + offset);
    if (poem) {
      for (const line of lines) {
        if (line.text.trim()) run.push(line);
        else flush();
      }
      return;
    }
    const filled = lines.filter((l) => l.text.trim());
    if (filled.length === 0) flush();
    else if (lines.length > 1) {
      flush();
      stanzas.push({ lines: filled, poem });
    } else run.push(filled[0]);
  });
  flush();
}

export function verseOf(doc: PMNode, whole: boolean): { stanzas: VerseStanza[]; poems: VersePoem[] } {
  const stanzas: VerseStanza[] = [];
  const poems: VersePoem[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== POEM_NODE) return true;
    poems.push({ node, pos });
    scan(node, pos + 1, node, stanzas);
    return false;
  });
  if (whole) scan(doc, 0, null, stanzas);
  return { stanzas, poems };
}

// The stanza being written at a position: the lines of it above the line
// the caret is on (which may still be empty, right under a stanza), and
// the poem block it belongs to. Null where the caret is not in verse.
export function lineContext(doc: PMNode, pos: number, whole: boolean): { before: string[]; poem: PMNode | null } | null {
  const { stanzas } = verseOf(doc, whole);
  for (const stanza of stanzas) {
    const first = stanza.lines[0];
    const last = stanza.lines[stanza.lines.length - 1];
    if (pos >= (first.map[0] ?? first.end) && pos <= last.end) {
      const above = stanza.lines.filter((line) => line.end < pos);
      return { before: above.map((line) => line.text), poem: stanza.poem };
    }
  }
  const $pos = doc.resolve(pos);
  if ($pos.depth === 0 || !$pos.parent.isTextblock || $pos.parent.textContent.trim()) return null;
  const under = stanzas.find((stanza) => stanza.lines[stanza.lines.length - 1].end === $pos.before() - 1);
  return under ? { before: under.lines.map((line) => line.text), poem: under.poem } : null;
}
