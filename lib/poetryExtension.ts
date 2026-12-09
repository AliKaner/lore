import { Extension, Node as TiptapNode, mergeAttributes } from "@tiptap/react";
import { Plugin, PluginKey, Selection, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { Fragment, type Node as PMNode, type ResolvedPos, type Schema } from "@tiptap/pm/model";
import { RHYME_LABEL, analyzeStanza, rhymeHead, schemeMisses, type Lang, type StanzaInfo } from "@/lib/poetry";
import { formById, schemeById, type PoemFormId } from "@/lib/poemForms";
import { POEM_NODE, verseOf } from "@/lib/verse";

/* ---------- The poem block ---------- */

// A poem inside any writing: a block of paragraphs where each paragraph is
// a line of verse and an empty one parts the stanzas. Enter makes the next
// line, Enter again leaves a blank (the next stanza) and once more leaves
// the poem; Shift+Enter leaves the blank at once; Backspace at the start
// of the first line takes the poem back to prose. `form` and `scheme` are
// the targets the poetry aid holds this poem to (see lib/poemForms.ts).
export type PoemAttrs = { form: PoemFormId | null; scheme: string | null };

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    poemBlock: {
      // Makes the blocks the selection touches a poem, or takes the poem the
      // caret is in back to prose.
      togglePoem: () => ReturnType;
      // A new, empty poem right under the caret's paragraph.
      insertPoem: (attrs?: Partial<PoemAttrs>) => ReturnType;
    };
  }
}

const poemDepth = ($pos: ResolvedPos) => {
  for (let depth = $pos.depth; depth > 0; depth--) if ($pos.node(depth).type.name === POEM_NODE) return depth;
  return -1;
};

const blank = (inline: PMNode[]) => inline.every((node) => node.isText && !node.text!.trim());

// A textblock as paragraphs, one per line (its hard breaks part them).
function paragraphsOf(block: PMNode, schema: Schema): PMNode[] {
  const lines: PMNode[] = [];
  let line: PMNode[] = [];
  block.forEach((child) => {
    if (child.type.name === "hardBreak") {
      lines.push(schema.nodes.paragraph.create(null, line));
      line = [];
    } else line.push(child);
  });
  lines.push(schema.nodes.paragraph.create(null, line));
  return lines;
}

// A poem as prose the way poetry writings keep verse: one paragraph per
// stanza, its lines parted by hard breaks.
function proseOf(poem: PMNode, schema: Schema): PMNode[] {
  const { paragraph, hardBreak } = schema.nodes;
  const out: PMNode[] = [];
  let stanza: PMNode[][] = [];
  const flush = () => {
    if (stanza.length > 0) out.push(paragraph.create(null, Fragment.fromArray(stanza.flatMap((line, i) => (i === 0 ? line : [hardBreak.create(), ...line])))));
    stanza = [];
  };
  poem.forEach((block) => {
    let line: PMNode[] = [];
    const end = () => {
      if (blank(line)) flush();
      else stanza.push(line);
      line = [];
    };
    block.forEach((child) => {
      if (child.type.name === "hardBreak") end();
      else line.push(child);
    });
    end();
  });
  flush();
  return out.length > 0 ? out : [paragraph.create()];
}

export const PoemBlock = TiptapNode.create({
  name: POEM_NODE,
  group: "block",
  content: "paragraph+",
  defining: true,
  priority: 1000,

  addAttributes() {
    return {
      form: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-form"),
        renderHTML: (attrs) => (attrs.form ? { "data-form": attrs.form } : {}),
      },
      scheme: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-scheme"),
        renderHTML: (attrs) => (attrs.scheme ? { "data-scheme": attrs.scheme } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-poem]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-poem": "", class: "poem-block" }), 0];
  },

  addCommands() {
    return {
      togglePoem:
        () =>
        ({ state, tr, dispatch }) => {
          const { $from, $to } = state.selection;
          const inside = poemDepth($from);
          if (inside > 0) {
            const from = $from.before(inside);
            const poem = $from.node(inside);
            if (dispatch) {
              tr.replaceWith(from, from + poem.nodeSize, proseOf(poem, state.schema));
              tr.setSelection(Selection.near(tr.doc.resolve(from + 1)));
              dispatch(tr);
            }
            return true;
          }
          const from = $from.depth === 0 ? $from.pos : $from.before(1);
          const to = $to.depth === 0 ? $to.pos : $to.after(1);
          const lines: PMNode[] = [];
          let stanzaBefore = false;
          state.doc.nodesBetween(from, to, (node) => {
            if (!node.isTextblock) return true;
            const own = paragraphsOf(node, state.schema);
            // A paragraph with line breaks is a stanza (as proseOf writes
            // them): a blank line keeps it apart from the one before or after.
            const stanza = own.length > 1;
            const last = lines[lines.length - 1];
            if (last && last.content.size > 0 && own[0].content.size > 0 && (stanza || stanzaBefore)) {
              lines.push(state.schema.nodes.paragraph.create());
            }
            lines.push(...own);
            stanzaBefore = stanza;
            return false;
          });
          if (lines.length === 0) return false;
          if (dispatch) {
            tr.replaceWith(from, to, this.type.create({ form: null, scheme: null }, lines));
            tr.setSelection(Selection.near(tr.doc.resolve(from + 1)));
            dispatch(tr);
          }
          return true;
        },
      insertPoem:
        (attrs) =>
        ({ state, tr, dispatch }) => {
          const { $from } = state.selection;
          if ($from.depth === 0) return false;
          const inside = poemDepth($from);
          const emptyParagraph = $from.depth === 1 && $from.parent.isTextblock && $from.parent.content.size === 0;
          const from = emptyParagraph ? $from.before(1) : inside > 0 ? $from.after(inside) : $from.after(1);
          const to = emptyParagraph ? $from.after(1) : from;
          if (dispatch) {
            tr.replaceWith(from, to, this.type.create({ form: null, scheme: null, ...attrs }, [state.schema.nodes.paragraph.create()]));
            tr.setSelection(TextSelection.create(tr.doc, from + 2));
            dispatch(tr);
          }
          return true;
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const { selection, schema } = editor.state;
        const { $from } = selection;
        const depth = poemDepth($from);
        if (!selection.empty || depth < 0 || $from.parent.type.name !== "paragraph" || $from.parent.content.size > 0) return false;
        // On an empty line: a blank (the next stanza) — unless it is the
        // second blank at the end, which leaves the poem.
        const poem = $from.node(depth);
        const index = $from.index(depth);
        const atEnd = index === poem.childCount - 1;
        const blankAbove = index > 0 && poem.child(index - 1).content.size === 0;
        if (!atEnd || (index > 0 && !blankAbove)) return editor.commands.splitBlock();
        const keep = poem.childCount - (blankAbove ? 2 : 1);
        if (keep === 0) return editor.commands.togglePoem();
        const poemEnd = $from.after(depth);
        return editor
          .chain()
          .command(({ tr }) => {
            tr.delete($from.before() - (blankAbove ? poem.child(index - 1).nodeSize : 0), $from.after());
            const at = tr.mapping.map(poemEnd);
            tr.insert(at, schema.nodes.paragraph.create());
            tr.setSelection(TextSelection.create(tr.doc, at + 1));
            return true;
          })
          .scrollIntoView()
          .run();
      },
      "Shift-Enter": ({ editor }) => {
        if (poemDepth(editor.state.selection.$from) < 0) return false;
        return editor.chain().splitBlock().splitBlock().run();
      },
      Backspace: ({ editor }) => {
        const { selection } = editor.state;
        const { $from } = selection;
        const depth = poemDepth($from);
        if (!selection.empty || depth < 0 || $from.parentOffset > 0 || $from.index(depth) > 0) return false;
        return editor.commands.togglePoem();
      },
    };
  },
});

/* ---------- The aid ---------- */

// While writing a poem: each line ends with its syllable count and rhyme
// letter, rhyming sounds are tinted by letter, redif is underlined, and
// every stanza closes with its scheme ("abab · çapraz uyak · 8 hece").
// Verse is found by lib/verse.ts: poem blocks anywhere, and the whole text
// in writings of poetry and lyrics (`whole`).

// `form` and `scheme` are what the text outside poem blocks is held to
// (those in a poem block come from the block): a form's syllables per
// line, and which lines should rhyme. Lines off them are flagged.
export type PoetrySettings = {
  enabled: boolean;
  lang: Lang;
  whole: boolean;
  form: PoemFormId | null;
  scheme: string | null;
};

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    poetryAid: { setPoetryAid: (settings: Partial<PoetrySettings>) => ReturnType };
  }
  interface Storage {
    poetryAid: PoetrySettings;
  }
}

export const poetryKey = new PluginKey<DecorationSet>("poetryAid");

// The poem's own language for the labels: Turkish poetics in Turkish,
// the English names in English.
const EN: Record<string, string> = {
  beyit: "couplet",
  "düz uyak": "couplets",
  "çapraz uyak": "alternate rhyme",
  "sarma uyak": "enclosed rhyme",
  "mani düzeni": "mani form",
  "rubai düzeni": "rubaiyat form",
  "tek uyak": "monorhyme",
  "yarım uyak": "half rhyme",
  "tam uyak": "full rhyme",
  "zengin uyak": "rich rhyme",
  "yalnız redif": "repeated ending",
};
const say = (lang: Lang, text: string) => (lang === "en" ? (EN[text] ?? text) : text);

const LETTER_CLASS = ["poem-a", "poem-b", "poem-c", "poem-d", "poem-e"];
const letterClass = (letter: string) => LETTER_CLASS[(letter.charCodeAt(0) - 97) % LETTER_CLASS.length];

// Reading a stanza again on every keystroke would repeat the work for the
// ones that haven't changed.
const analyses = new Map<string, StanzaInfo>();
function analyze(lang: Lang, lines: string[]) {
  const key = `${lang}\n${lines.join("\n")}`;
  let info = analyses.get(key);
  if (!info) {
    if (analyses.size > 500) analyses.clear();
    info = analyzeStanza(lang, lines);
    analyses.set(key, info);
  }
  return info;
}

function build(doc: PMNode, settings: PoetrySettings): DecorationSet {
  if (!settings.enabled) return DecorationSet.empty;
  const lang = settings.lang;
  const en = lang === "en";
  const marks: Decoration[] = [];
  const { stanzas, poems } = verseOf(doc, settings.whole);
  const totals = new Map<PMNode, { stanzas: number; lines: number }>();
  for (const stanza of stanzas) {
    const texts = stanza.lines.map((l) => l.text);
    const info = analyze(lang, texts);
    const targets = stanza.poem
      ? { form: stanza.poem.attrs.form as string | null, scheme: stanza.poem.attrs.scheme as string | null }
      : { form: settings.form, scheme: settings.scheme };
    const meter = formById(targets.form).meter(lang);
    const scheme = schemeById(targets.scheme)?.id ?? null;
    const misses = scheme ? schemeMisses(scheme, info) : [];
    if (stanza.poem) {
      const total = totals.get(stanza.poem) ?? { stanzas: 0, lines: 0 };
      total.stanzas++;
      total.lines += stanza.lines.length;
      totals.set(stanza.poem, total);
    }
    stanza.lines.forEach((line, i) => {
      const meta = info.lines[i];
      // Where the letters of the line end, before closing punctuation.
      let last = line.text.length - 1;
      while (last >= 0 && !/\p{L}/u.test(line.text[last])) last--;
      if (meta.letter && meta.rhyme && last >= 0) {
        const cls = letterClass(meta.letter);
        const redifLen = meta.rhyme.redif.replace(/\s/gu, "").length;
        const rhymeLen = [...meta.rhyme.rhyme].length;
        // English: a silent final "e" ("make") doesn't sound, so the rhyme ends before it.
        const word = /\p{L}+(?=[^\p{L}]*$)/u.exec(line.text.slice(0, last + 1))?.[0] ?? "";
        const silent = en && /[^aeiouy]e$/u.test(word) && word.length >= 3 && !meta.rhyme.redif ? 1 : 0;
        // Count letters back from the end: redif first, then the rhyme.
        const positions: number[] = [];
        for (let k = last - silent; k >= 0 && positions.length < redifLen + rhymeLen; k--) {
          if (/\p{L}/u.test(line.text[k])) positions.push(k);
        }
        positions.forEach((k, n) => {
          const from = line.map[k];
          if (from === undefined) return;
          marks.push(
            Decoration.inline(from, from + 1, {
              class: n < redifLen ? `poem-redif ${cls}` : `poem-rhyme ${cls}`,
            }),
          );
        });
      }
      const rhymeTip = meta.rhyme
        ? `${say(lang, RHYME_LABEL[meta.rhyme.kind])}${meta.rhyme.rhyme ? ` · -${meta.rhyme.rhyme}` : ""}${meta.rhyme.redif ? ` · ${en ? "refrain" : "redif"}: ${meta.rhyme.redif}` : ""}`
        : "";
      const target = meter?.length ? meter[i % meter.length] : null;
      const off = target !== null && meta.syllables > 0 && meta.syllables !== target;
      const miss = misses.includes(i);
      const tip = [
        rhymeTip,
        off ? `${meta.syllables} ${en ? "syllables, target" : "hece, hedef"}: ${target}` : "",
        miss && scheme
          ? en
            ? `Target ${scheme}: this line should rhyme with line ${rhymeHead(scheme, i) + 1}`
            : `Hedef ${scheme}: bu dize ${rhymeHead(scheme, i) + 1}. dizeyle uyaklı olmalı`
          : "",
      ]
        .filter(Boolean)
        .join(" · ");
      marks.push(
        Decoration.widget(
          line.end,
          () => {
            const span = document.createElement("span");
            span.className = "poem-meta";
            span.contentEditable = "false";
            span.title = tip;
            if (off) span.classList.add("poem-off");
            span.textContent = off ? `${meta.syllables}/${target}` : String(meta.syllables);
            if (meta.letter) {
              const chip = document.createElement("b");
              chip.className = letterClass(meta.letter);
              chip.textContent = meta.letter;
              span.appendChild(chip);
            }
            if (miss) {
              const chip = document.createElement("b");
              chip.className = "poem-miss";
              chip.textContent = "?";
              span.appendChild(chip);
            }
            return span;
          },
          { side: 1, key: `m${line.end}:${meta.syllables}:${meta.letter}:${miss}:${tip}:${target}`, ignoreSelection: true },
        ),
      );
    });
    if (stanza.lines.length > 1) {
      const end = stanza.lines[stanza.lines.length - 1].end;
      const [low, high] = info.range;
      const complete = scheme !== null && stanza.lines.length >= scheme.length;
      const summary = [
        info.scheme,
        info.name ? say(lang, info.name) : null,
        info.meter ? `${info.meter} ${en ? "syllables" : "hece"}` : low !== high ? `${low}–${high} ${en ? "syllables" : "hece"}` : null,
        complete ? `${en ? "target" : "hedef"} ${scheme} ${misses.length === 0 ? "✓" : "✗"}` : null,
      ]
        .filter(Boolean)
        .join(" · ");
      marks.push(
        Decoration.widget(
          end,
          () => {
            const div = document.createElement("span");
            div.className = "poem-stanza";
            div.contentEditable = "false";
            div.textContent = summary;
            return div;
          },
          { side: 2, key: `s${end}:${summary}`, ignoreSelection: true },
        ),
      );
    }
  }
  // Each poem block closes with how much it has.
  for (const { node, pos } of poems) {
    const total = totals.get(node);
    if (!total || total.lines < 2) continue;
    const text = en
      ? `${total.stanzas} ${total.stanzas === 1 ? "stanza" : "stanzas"} · ${total.lines} lines`
      : `${total.stanzas} kıta · ${total.lines} dize`;
    const end = pos + node.nodeSize - 1;
    marks.push(
      Decoration.widget(
        end,
        () => {
          const div = document.createElement("div");
          div.className = "poem-total";
          div.contentEditable = "false";
          div.textContent = text;
          return div;
        },
        { side: 1, key: `t${end}:${text}`, ignoreSelection: true },
      ),
    );
  }
  return DecorationSet.create(doc, marks);
}

export const PoetryAid = Extension.create({
  name: "poetryAid",
  addStorage(): PoetrySettings {
    return { enabled: false, lang: "tr", whole: false, form: null, scheme: null };
  },
  addCommands() {
    return {
      setPoetryAid:
        (settings) =>
        ({ tr, dispatch }) => {
          Object.assign(this.storage, settings);
          if (dispatch) tr.setMeta(poetryKey, true);
          return true;
        },
    };
  },
  addProseMirrorPlugins() {
    const settings = () => this.storage as PoetrySettings;
    return [
      new Plugin<DecorationSet>({
        key: poetryKey,
        state: {
          init: (_, { doc }) => build(doc, settings()),
          apply: (tr, previous) =>
            tr.docChanged || tr.getMeta(poetryKey) ? build(tr.doc, settings()) : previous.map(tr.mapping, tr.doc),
        },
        props: { decorations: (state) => poetryKey.getState(state) ?? null },
      }),
    ];
  },
});
