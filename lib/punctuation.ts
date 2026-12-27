import { Extension } from "@tiptap/react";
import { closeHistory } from "@tiptap/pm/history";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { POEM_NODE } from "@/lib/verse";

// Small help with punctuation while typing: a capital at the start of a
// sentence, no space before a mark, one after it, and no double spaces.
// Backspace right after a correction takes it back.

export type Fix = {
  // How many characters before the cursor go away with the correction.
  remove: number;
  // What stands there instead of them and of what was typed.
  insert: string;
};

// Words whose full stop doesn't end a sentence.
const ABBREVIATIONS = new Set([
  "vb", "vs", "vd", "örn", "bkz", "yy", "no", "sf", "çev", "haz", "dr", "prof", "doç", "yrd", "av", "sn", "st", "mr", "mrs", "ms", "etc",
]);

const OPENERS = String.raw`["“«'‘(\-–—\s]*`;

function startsSentence(before: string) {
  if (new RegExp(`^${OPENERS}$`, "u").test(before)) return true;
  const end = new RegExp(`([.!?])(["”»'’)]*)\\s+${OPENERS}$`, "u").exec(before);
  if (!end) return false;
  const [, mark, closers] = end;
  // «"Gel!" dedi» and «— Gel! dedi» carry on in small letters.
  if (mark !== "." && (closers !== "" || /^\s*[-–—]/u.test(before))) return false;
  if (mark !== ".") return true;
  const head = before.slice(0, end.index);
  // An ellipsis, a number («3. bölüm»), an initial or an abbreviation.
  if (/[.\d]$/u.test(head)) return false;
  const word = /(\p{L}+)$/u.exec(head)?.[1];
  return !word || (word.length > 1 && !ABBREVIATIONS.has(word.toLocaleLowerCase("tr")));
}

export function fixPunctuation(before: string, typed: string, lang: string): Fix | null {
  if (/^\p{Ll}$/u.test(typed)) {
    const space = /\p{L}[,;!?]$/u.test(before) ? " " : "";
    const capital = startsSentence(before + space) ? typed.toLocaleUpperCase(lang) : typed;
    return space || capital !== typed ? { remove: 0, insert: space + capital } : null;
  }
  if (/^[,.;:!?]$/u.test(typed)) {
    // French sets a space before the two-part marks.
    if (lang === "fr" && /[;:!?]/u.test(typed)) return null;
    return /[\p{L}\p{N}"”»)'’] $/u.test(before) ? { remove: 1, insert: typed } : null;
  }
  if (typed === " " && /\S $/u.test(before)) return { remove: 0, insert: "" };
  return null;
}

type Options = { enabled: boolean; lang: string };

declare module "@tiptap/react" {
  interface Commands<ReturnType> {
    punctuationAid: {
      setPunctuationAid: (options: Options) => ReturnType;
    };
  }
}

// What the last correction replaced, while nothing else has happened since.
type Last = { from: number; to: number; original: string } | null;

const punctuationKey = new PluginKey<Last>("punctuationAid");

export const PunctuationAid = Extension.create<object, Options>({
  name: "punctuationAid",
  addStorage() {
    return { enabled: false, lang: "tr" };
  },
  addCommands() {
    return {
      setPunctuationAid: (options) => () => {
        Object.assign(this.storage, options);
        return true;
      },
    };
  },
  addProseMirrorPlugins() {
    const storage = this.storage;
    return [
      new Plugin<Last>({
        key: punctuationKey,
        state: {
          init: () => null,
          apply: (tr, last) => tr.getMeta(punctuationKey) ?? (tr.docChanged || tr.selectionSet ? null : last),
        },
        props: {
          handleTextInput(view, from, to, text) {
            if (!storage.enabled || view.composing || from !== to) return false;
            const $from = view.state.doc.resolve(from);
            const parent = $from.parent;
            // Poems and code keep what was typed; so does a new line inside a paragraph.
            const inPoem = Array.from({ length: $from.depth + 1 }, (_, depth) => $from.node(depth)).some((node) => node.type.name === POEM_NODE);
            if (parent.type.spec.code || inPoem) return false;
            const before = parent.textBetween(0, $from.parentOffset, undefined, (leaf) => (leaf.type.name === "hardBreak" ? "\n" : "￼"));
            if (before.endsWith("\n")) return false;
            const fix = fixPunctuation(before, text, storage.lang);
            if (!fix) return false;
            // Typed first, corrected second, so that undo brings the typing back.
            view.dispatch(view.state.tr.insertText(text, from, to));
            const start = from - fix.remove;
            const tr = closeHistory(view.state.tr).insertText(fix.insert, start, from + text.length);
            tr.setMeta(punctuationKey, { from: start, to: start + fix.insert.length, original: before.slice(before.length - fix.remove) + text });
            view.dispatch(tr.scrollIntoView());
            return true;
          },
          handleKeyDown(view, event) {
            const last = punctuationKey.getState(view.state);
            if (event.key !== "Backspace" || !last || view.state.selection.head !== last.to) return false;
            view.dispatch(view.state.tr.insertText(last.original, last.from, last.to));
            return true;
          },
        },
      }),
    ];
  },
});
