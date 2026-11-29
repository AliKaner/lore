import { Extension } from "@tiptap/react";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";

// Song lyrics: chords written in brackets inside a line ("[Am]Gel [F]yanıma")
// and section labels on a line of their own ("[Nakarat]", "[Chorus]").
// Writing, chords show as small tags and labels as headings; reading, the
// chords float above the syllable they fall on, like a song sheet. Neither
// counts as syllables.

const NOTE = "(?:[A-G]|Do|Re|Mi|Fa|Sol|La|Si)";
const CHORD_BODY = `${NOTE}(?:#|b|♯|♭)?(?:m|maj|min|dim|aug|sus|add|M)?\\d{0,2}(?:sus\\d|add\\d{1,2})?(?:\\/${NOTE}(?:#|b|♯|♭)?)?`;
export const CHORD = new RegExp(`\\[(${CHORD_BODY})\\]`, "gu");

const SECTION_NAMES =
  "nakarat|ön nakarat|kıta|köprü|giriş|çıkış|ara|son|tekrar|solo|verse|pre-chorus|chorus|bridge|intro|outro|hook|refrain|interlude|rap";
export const SECTION = new RegExp(`^\\s*\\[\\s*(?:${SECTION_NAMES})(?:\\s*[0-9]+)?(?:\\s*[x×]\\s*[0-9]+)?\\s*\\]\\s*$`, "iu");

// Tried as typed and lowered the Turkish way, so both "KITA" and "BRIDGE" match.
export function isSectionLine(text: string) {
  return SECTION.test(text) || SECTION.test(text.toLocaleLowerCase("tr-TR"));
}

// Where the chord tokens are in a piece of text, as [start, end) pairs.
export function chordRanges(text: string): [number, number][] {
  return [...text.matchAll(CHORD)].map((m) => [m.index!, m.index! + m[0].length]);
}

// The line without its chords, as it is sung.
export function sung(text: string) {
  return text.replace(CHORD, "");
}

const lyricsKey = new PluginKey<DecorationSet>("lyrics");

function build(doc: PMNode, reading: boolean): DecorationSet {
  const marks: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    if (node.type.name === "paragraph" && isSectionLine(node.textContent)) {
      marks.push(Decoration.node(pos, pos + node.nodeSize, { class: "lyric-section" }));
      // Reading, the label shows without its brackets.
      if (reading) {
        const text = node.textContent;
        const open = text.indexOf("[");
        const close = text.lastIndexOf("]");
        if (open >= 0) marks.push(Decoration.inline(pos + 1 + open, pos + 2 + open, { class: "lyric-bracket" }));
        if (close > open) marks.push(Decoration.inline(pos + 1 + close, pos + 2 + close, { class: "lyric-bracket" }));
      }
      return false;
    }
    node.forEach((child, offset) => {
      if (!child.isText || !child.text) return;
      const at = pos + 1 + offset;
      for (const [from, to] of chordRanges(child.text)) {
        if (reading) {
          // The brackets go; the chord name sits above the line.
          marks.push(Decoration.inline(at + from, at + from + 1, { class: "lyric-bracket" }));
          marks.push(Decoration.inline(at + from + 1, at + to - 1, { class: "lyric-chord" }));
          marks.push(Decoration.inline(at + to - 1, at + to, { class: "lyric-bracket" }));
        } else {
          marks.push(Decoration.inline(at + from, at + to, { class: "lyric-chord" }));
        }
      }
    });
    return false;
  });
  return DecorationSet.create(doc, marks);
}

export const LyricsMarks = Extension.create<{ reading: boolean }>({
  name: "lyricsMarks",
  addOptions() {
    return { reading: false };
  },
  addProseMirrorPlugins() {
    const reading = this.options.reading;
    return [
      new Plugin<DecorationSet>({
        key: lyricsKey,
        state: {
          init: (_, { doc }) => build(doc, reading),
          apply: (tr, previous) => (tr.docChanged ? build(tr.doc, reading) : previous.map(tr.mapping, tr.doc)),
        },
        props: { decorations: (state) => lyricsKey.getState(state) ?? null },
      }),
    ];
  },
});
