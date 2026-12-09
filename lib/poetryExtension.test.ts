// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { PoemBlock, PoetryAid, poetryKey } from "@/lib/poetryExtension";
import { destroyEditors, doc, hb, keydown, makeEditor, p, posAfter, t } from "@/lib/test-utils/headlessEditor";

afterEach(() => destroyEditors());

const poem = (attrs: { form?: string | null; scheme?: string | null }, ...lines: string[]) => ({
  type: "poem",
  attrs: { form: null, scheme: null, ...attrs },
  content: lines.map((line) => p(...(line ? [t(line)] : []))),
});
const make = (content: unknown) => makeEditor([PoemBlock, PoetryAid], content as never);

// The document as plain structure: poem blocks as arrays of their lines.
const shape = (node: PMNode): unknown[] =>
  node.content.content.map((child) =>
    child.type.name === "poem"
      ? child.content.content.map((line) => line.textContent)
      : child.type.name === "paragraph"
        ? child.textBetween(0, child.content.size, "\n", "\n")
        : child.type.name,
  );

describe("poem block commands", () => {
  it("insertPoem replaces an empty paragraph with an empty poem and puts the caret in it", () => {
    const editor = make(doc(p(t("önce")), p()));
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    expect(editor.commands.insertPoem()).toBe(true);
    expect(shape(editor.state.doc)).toEqual(["önce", [""]]);
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
    expect(editor.state.selection.$from.node(1).type.name).toBe("poem");
  });

  it("insertPoem goes under a paragraph that has text, with the form and scheme asked for", () => {
    const editor = make(doc(p(t("metin")), p(t("devam"))));
    editor.commands.setTextSelection(3);
    editor.commands.insertPoem({ form: "haiku", scheme: "aa" });
    expect(shape(editor.state.doc)).toEqual(["metin", [""], "devam"]);
    const node = editor.state.doc.child(1);
    expect(node.attrs).toEqual({ form: "haiku", scheme: "aa" });
    expect(editor.state.selection.$from.node(1)).toBe(node);
  });

  it("insertPoem inside a poem starts the next poem after it", () => {
    const editor = make(doc(poem({}, "bir", "iki")));
    editor.commands.setTextSelection(3);
    editor.commands.insertPoem();
    expect(shape(editor.state.doc)).toEqual([["bir", "iki"], [""]]);
  });

  it("togglePoem turns the paragraph at the caret into a poem, one line per hard-break part", () => {
    const editor = make(doc(p(t("a"), hb(), t("b"), hb(), t("c")), p(t("sonra"))));
    editor.commands.setTextSelection(2);
    expect(editor.commands.togglePoem()).toBe(true);
    expect(shape(editor.state.doc)).toEqual([["a", "b", "c"], "sonra"]);
    expect(editor.state.doc.child(0).attrs).toEqual({ form: null, scheme: null });
  });

  it("togglePoem takes every block the selection touches", () => {
    const editor = make(doc(p(t("ilk")), p(t("orta")), p(t("son")), p(t("dışarıda"))));
    editor.commands.setTextSelection({ from: 2, to: 13 });
    editor.commands.togglePoem();
    expect(shape(editor.state.doc)).toEqual([["ilk", "orta", "son"], "dışarıda"]);
  });

  it("togglePoem on an empty paragraph makes a one-line empty poem", () => {
    const editor = make(doc(p()));
    editor.commands.togglePoem();
    expect(shape(editor.state.doc)).toEqual([[""]]);
  });

  it("togglePoem inside a poem gives back prose: a paragraph per stanza, lines parted by hard breaks", () => {
    const editor = make(doc(poem({}, "a", "b", "", "c", "d", "", "", "e"), p(t("sonra"))));
    editor.commands.setTextSelection(2);
    editor.commands.togglePoem();
    expect(shape(editor.state.doc)).toEqual(["a\nb", "c\nd", "e", "sonra"]);
    expect(editor.state.selection.$from.parent.textContent).toBe("ab");
  });

  it("togglePoem on a poem with nothing in it leaves one empty paragraph", () => {
    const editor = make(doc(poem({}, "", "")));
    editor.commands.setTextSelection(2);
    editor.commands.togglePoem();
    expect(shape(editor.state.doc)).toEqual([""]);
  });

  it("turns stanzas of prose into a poem and back without losing the stanza breaks", () => {
    const editor = make(doc(p(t("a"), hb(), t("b")), p(t("c"), hb(), t("d"))));
    editor.commands.setTextSelection({ from: 1, to: editor.state.doc.content.size - 1 });
    editor.commands.togglePoem();
    expect(shape(editor.state.doc)).toEqual([["a", "b", "", "c", "d"]]);
    editor.commands.setTextSelection(2);
    editor.commands.togglePoem();
    expect(shape(editor.state.doc)).toEqual(["a\nb", "c\nd"]);
  });

  it("does not add blank lines between ordinary one-line paragraphs", () => {
    const editor = make(doc(p(t("a")), p(t("b")), p(), p(t("c"))));
    editor.commands.setTextSelection({ from: 1, to: editor.state.doc.content.size - 1 });
    editor.commands.togglePoem();
    expect(shape(editor.state.doc)).toEqual([["a", "b", "", "c"]]);
  });
});

describe("poem block keyboard", () => {
  it("Enter on a line makes the next line; Enter on that empty line leaves a blank; once more leaves the poem", () => {
    const editor = make(doc(poem({}, "bir"), p(t("sonra"))));
    editor.commands.setTextSelection(5);
    expect(keydown(editor, "Enter").handled).toBe(true);
    expect(shape(editor.state.doc)).toEqual([["bir", ""], "sonra"]);

    keydown(editor, "Enter");
    expect(shape(editor.state.doc)).toEqual([["bir", "", ""], "sonra"]);
    // The caret is on the new line (the next stanza's first).
    expect(editor.state.selection.$from.index(1)).toBe(2);

    keydown(editor, "Enter");
    expect(shape(editor.state.doc)).toEqual([["bir"], "", "sonra"]);
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
    expect(editor.state.selection.$from.depth).toBe(1);
    expect(editor.state.selection.$from.parent.content.size).toBe(0);
  });

  it("Enter on an empty line in the middle of a poem splits and does not leave it", () => {
    const editor = make(doc(poem({}, "bir", "", "iki")));
    editor.commands.setTextSelection(7); // the blank line
    expect(editor.state.selection.$from.parent.content.size).toBe(0);
    keydown(editor, "Enter");
    expect(shape(editor.state.doc)).toEqual([["bir", "", "", "iki"]]);
  });

  it("Enter on the only, empty line of a poem takes the poem back to prose", () => {
    const editor = make(doc(poem({}, "")));
    editor.commands.setTextSelection(2);
    keydown(editor, "Enter");
    expect(shape(editor.state.doc)).toEqual([""]);
  });

  it("leaving a poem keeps its form and scheme", () => {
    const editor = make(doc(poem({ form: "haiku" }, "a", "b", ""), p(t("x"))));
    editor.commands.setTextSelection(editor.state.doc.child(0).nodeSize - 2);
    keydown(editor, "Enter"); // a second blank starts the next stanza…
    expect(shape(editor.state.doc)).toEqual([["a", "b", "", ""], "x"]);
    keydown(editor, "Enter"); // …and one more leaves the poem, dropping both blanks
    expect(shape(editor.state.doc)).toEqual([["a", "b"], "", "x"]);
    expect(editor.state.doc.child(0).attrs.form).toBe("haiku");
  });

  it("Enter in the middle of a line and in prose is left to the editor's own handling", () => {
    const editor = make(doc(poem({}, "iki sözcük"), p(t("düz"))));
    editor.commands.setTextSelection(6);
    keydown(editor, "Enter");
    expect(shape(editor.state.doc)).toEqual([["iki ", "sözcük"], "düz"]);
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    keydown(editor, "Enter");
    expect(shape(editor.state.doc)).toEqual([["iki ", "sözcük"], "düz", ""]);
  });

  it("Enter with a range selected is not taken over", () => {
    const editor = make(doc(poem({}, "ab", "")));
    editor.commands.setTextSelection({ from: 2, to: 4 });
    keydown(editor, "Enter");
    expect(editor.state.doc.child(0).childCount).not.toBe(1);
  });

  it("Shift+Enter in a poem leaves a blank at once", () => {
    const editor = make(doc(poem({}, "bir", "iki")));
    editor.commands.setTextSelection(5);
    expect(keydown(editor, "Enter", { shiftKey: true }).handled).toBe(true);
    expect(shape(editor.state.doc)).toEqual([["bir", "", "", "iki"]]);
    expect(editor.state.selection.$from.index(1)).toBe(2);
  });

  it("Shift+Enter in prose still makes a hard break", () => {
    const editor = make(doc(p(t("ab"))));
    editor.commands.setTextSelection(2);
    keydown(editor, "Enter", { shiftKey: true });
    expect(shape(editor.state.doc)).toEqual(["a\nb"]);
  });

  it("Backspace at the start of the first line takes the poem back to prose", () => {
    const editor = make(doc(p(t("önce")), poem({}, "bir", "iki")));
    editor.commands.setTextSelection(7);
    expect(editor.state.selection.$from.parentOffset).toBe(0);
    expect(keydown(editor, "Backspace").handled).toBe(true);
    expect(shape(editor.state.doc)).toEqual(["önce", "bir\niki"]);
  });

  it("Backspace elsewhere in a poem edits as usual and keeps the poem", () => {
    const editor = make(doc(poem({}, "bir", "iki")));
    editor.commands.setTextSelection(7); // start of the second line
    keydown(editor, "Backspace");
    expect(shape(editor.state.doc)).toEqual([["biriki"]]);
    editor.commands.setTextSelection(4); // inside the first line
    expect(keydown(editor, "Backspace").handled).toBe(false); // the browser deletes the letter
    expect(shape(editor.state.doc)).toEqual([["biriki"]]);
    editor.commands.setTextSelection({ from: 2, to: 4 });
    keydown(editor, "Backspace");
    expect(shape(editor.state.doc)).toEqual([["riki"]]);
  });

  it("Backspace in prose joins paragraphs as usual", () => {
    const editor = make(doc(p(t("a")), p(t("b"))));
    editor.commands.setTextSelection(4);
    keydown(editor, "Backspace");
    expect(shape(editor.state.doc)).toEqual(["ab"]);
  });

  it("ignores keyboard helpers when the caret is outside any poem", () => {
    const editor = make(doc(p(t("düz")), poem({}, "şiir")));
    editor.commands.setTextSelection(2);
    keydown(editor, "Enter");
    expect(shape(editor.state.doc)).toEqual(["d", "üz", ["şiir"]]);
  });
});

describe("poem block HTML", () => {
  it("parses div[data-poem] with its form and scheme", () => {
    const editor = makeEditor([PoemBlock], `<div data-poem data-form="haiku" data-scheme="aa"><p>bir</p><p>iki</p></div>`);
    const node = editor.state.doc.child(0);
    expect(node.type.name).toBe("poem");
    expect(node.attrs).toEqual({ form: "haiku", scheme: "aa" });
    expect(shape(editor.state.doc)).toEqual([["bir", "iki"]]);
  });

  it("parses missing attributes as null and does not take a plain div for a poem", () => {
    const editor = makeEditor([PoemBlock], `<div data-poem><p>bir</p></div><div><p>düz</p></div>`);
    expect(editor.state.doc.child(0).attrs).toEqual({ form: null, scheme: null });
    expect(shape(editor.state.doc)).toEqual([["bir"], "düz"]);
  });

  it("renders data-form and data-scheme only when set", () => {
    const bare = makeEditor([PoemBlock], doc(poem({}, "bir")) as never);
    expect(bare.getHTML()).toBe(`<div data-poem="" class="poem-block"><p>bir</p></div>`);
    const full = makeEditor([PoemBlock], doc(poem({ form: "quatrain", scheme: "abab" }, "bir")) as never);
    const html = full.getHTML();
    expect(html).toContain('data-form="quatrain"');
    expect(html).toContain('data-scheme="abab"');
    expect(makeEditor([PoemBlock], html).state.doc.child(0).attrs).toEqual({ form: "quatrain", scheme: "abab" });
  });

  it("round-trips through HTML", () => {
    const editor = makeEditor([PoemBlock], doc(poem({ form: "free" }, "a", "", "b"), p(t("düz"))) as never);
    const again = makeEditor([PoemBlock], editor.getHTML());
    expect(again.getJSON()).toEqual(editor.getJSON());
  });
});

describe("poetry aid", () => {
  const QUATRAIN = ["Bahar geldi dağlar güldü", "Kuşlar kondu dallarında", "Sevgi çiçek gibi güldü", "Gönül açtı yapraklarında"];

  // The widgets: where, which kind, and what they show.
  function widgets(editor: Editor) {
    const set = poetryKey.getState(editor.state)!;
    return set
      .find()
      .filter((d) => "toDOM" in (d as unknown as { type: object }).type)
      .sort((a, b) => a.from - b.from)
      .map((d) => {
        const node = (d as unknown as { type: { toDOM: (v: unknown, g: () => number) => HTMLElement } }).type.toDOM(editor.view, () => d.from);
        return {
          pos: d.from,
          kind: node.className.split(" ")[0],
          off: node.classList.contains("poem-off"),
          count: node.className.startsWith("poem-meta") ? node.firstChild?.textContent : null,
          letter: node.querySelector("b:not(.poem-miss)")?.textContent ?? null,
          missed: node.querySelector(".poem-miss") !== null,
          text: node.textContent,
        };
      });
  }
  const meta = (editor: Editor) => widgets(editor).filter((w) => w.kind === "poem-meta");
  const letters = (editor: Editor, kind: "poem-rhyme" | "poem-redif") =>
    poetryKey
      .getState(editor.state)!
      .find()
      .filter((d) => (d as unknown as { type: { attrs?: { class?: string } } }).type.attrs?.class?.startsWith(kind))
      .sort((a, b) => a.from - b.from)
      .map((d) => editor.state.doc.textBetween(d.from, d.to))
      .join("");
  const on = (content: unknown, settings: Parameters<Editor["commands"]["setPoetryAid"]>[0] = {}) => {
    const editor = make(content);
    editor.commands.setPoetryAid({ enabled: true, ...settings });
    return editor;
  };

  it("is silent until enabled, and again once disabled", () => {
    const editor = make(doc(poem({}, ...QUATRAIN)));
    expect(poetryKey.getState(editor.state)!.find()).toEqual([]);
    editor.commands.setPoetryAid({ enabled: true });
    expect(poetryKey.getState(editor.state)!.find().length).toBeGreaterThan(0);
    editor.commands.setPoetryAid({ enabled: false });
    expect(poetryKey.getState(editor.state)!.find()).toEqual([]);
  });

  it("stores the settings it is given and keeps the rest", () => {
    const editor = make(doc(p()));
    editor.commands.setPoetryAid({ enabled: true, lang: "en" });
    editor.commands.setPoetryAid({ whole: true });
    expect(editor.storage.poetryAid).toEqual({ enabled: true, lang: "en", whole: true, form: null, scheme: null });
  });

  it("puts a syllable count and rhyme letter at the end of every line", () => {
    const editor = on(doc(poem({ form: "quatrain", scheme: "abab" }, ...QUATRAIN.slice(0, 3), "Gönül açtı yaprağında")));
    const lines = meta(editor);
    expect(lines.map((w) => w.count)).toEqual(["8", "8", "8", "8"]);
    expect(lines.map((w) => w.letter)).toEqual(["a", "b", "a", "b"]);
    expect(lines.map((w) => w.off)).toEqual([false, false, false, false]);
    // Each widget sits at the end of its own line.
    expect(lines.map((w) => w.pos)).toEqual(QUATRAIN.slice(0, 3).concat("Gönül açtı yaprağında").map((l) => posAfter(editor, l)));
  });

  it("closes the stanza with its scheme and the poem with its size", () => {
    const editor = on(doc(poem({ form: "quatrain", scheme: "abab" }, ...QUATRAIN)));
    const [stanza] = widgets(editor).filter((w) => w.kind === "poem-stanza");
    expect(stanza.text).toContain("abab");
    expect(stanza.pos).toBe(posAfter(editor, QUATRAIN[3]));
    const [total] = widgets(editor).filter((w) => w.kind === "poem-total");
    expect(total.text).toBe("1 kıta · 4 dize");
    expect(total.pos).toBe(editor.state.doc.child(0).nodeSize - 1);
  });

  it("counts stanzas separately and totals them", () => {
    const editor = on(doc(poem({}, "Bahar geldi", "Dağlar güldü", "", "Kuşlar kondu", "Dallarda")));
    expect(widgets(editor).filter((w) => w.kind === "poem-stanza").length).toBe(2);
    expect(widgets(editor).find((w) => w.kind === "poem-total")?.text).toBe("2 kıta · 4 dize");
  });

  it("speaks English in English", () => {
    const editor = on(doc(poem({}, "The sun is bright", "The sky is blue")), { lang: "en" });
    expect(widgets(editor).find((w) => w.kind === "poem-total")?.text).toBe("1 stanza · 2 lines");
  });

  it("flags lines that miss the form's syllable target, showing count/target", () => {
    const editor = on(doc(poem({ form: "quatrain" }, ...QUATRAIN.slice(0, 3), "Gönül açtı yaprakların da")));
    const lines = meta(editor);
    expect(lines.map((w) => w.off)).toEqual([false, false, false, true]);
    expect(lines[3].count).toBe("9/8");
  });

  it("follows a haiku's 5-7-5 targets line by line", () => {
    const editor = on(doc(poem({ form: "haiku" }, "Eski bir gölde", "Kurbağa atlar suya", "Sesi duyuldu")));
    expect(meta(editor).map((w) => w.count)).toEqual(["5", "7", "5"]);
    expect(meta(editor).every((w) => !w.off)).toBe(true);
  });

  it("marks a line that should rhyme with an earlier one under the target scheme", () => {
    const editor = on(doc(poem({ scheme: "abab" }, ...QUATRAIN.slice(0, 3), "Gönül açtı bir şeyler")));
    const lines = meta(editor);
    expect(lines.map((w) => w.missed)).toEqual([false, false, false, true]);
    expect(widgets(editor).find((w) => w.kind === "poem-stanza")?.text).toMatch(/✗/u);
    const fine = on(doc(poem({ scheme: "abab" }, ...QUATRAIN)));
    expect(meta(fine).some((w) => w.missed)).toBe(false);
    expect(widgets(fine).find((w) => w.kind === "poem-stanza")?.text).toMatch(/✓/u);
  });

  it("tints the rhyme and the redif letters at the end of the line", () => {
    const editor = on(doc(poem({}, "Bahar geldi dağlar güldü", "Sevgi çiçek gibi güldü")));
    expect(letters(editor, "poem-redif")).toBe("güldügüldü");
    const rhymed = on(doc(poem({}, "Kuşlar kondu dallarında", "Gönül açtı yapraklarında")));
    expect(letters(rhymed, "poem-rhyme")).toBe("larınların")
    expect(letters(rhymed, "poem-redif")).toBe("dada");
  });

  it("ignores trailing punctuation when tinting the end of a line", () => {
    const editor = on(doc(poem({}, "Bahar geldi dağlar güldü.", "Sevgi çiçek gibi güldü!")));
    expect(letters(editor, "poem-redif")).toBe("güldügüldü");
  });

  it("holds text outside poem blocks to the writing's own form, and poem blocks to their own", () => {
    const content = doc(p(t(QUATRAIN[0]), hb(), t("kısa")), poem({ form: "free" }, "kısa", "dize"));
    const editor = on(content, { whole: true, form: "quatrain" });
    // Prose: counts and flags (8 is on target; "kısa" is two syllables).
    const lines = meta(editor);
    expect(lines.map((w) => [w.count, w.off])).toEqual([
      ["8", false],
      ["2/8", true],
      ["2", false],
      ["2", false],
    ]);
  });

  it("only reads poem blocks unless the whole text is verse", () => {
    const content = doc(p(t("Bahar geldi dağlar güldü"), hb(), t("Sevgi çiçek gibi güldü")));
    expect(meta(on(content))).toEqual([]);
    expect(meta(on(content, { whole: true })).length).toBe(2);
  });

  it("reads again after every edit and keeps each widget at its line's end", () => {
    const editor = on(doc(poem({}, "Bahar geldi", "Dağlar güldü")));
    expect(meta(editor).map((w) => w.count)).toEqual(["4", "4"]);
    editor.view.dispatch(editor.state.tr.insertText(" yine", posAfter(editor, "Bahar geldi")));
    expect(meta(editor).map((w) => w.count)).toEqual(["6", "4"]);
    expect(meta(editor)[0].pos).toBe(posAfter(editor, "Bahar geldi yine"));
  });

  it("shows nothing for a single line's stanza summary", () => {
    const editor = on(doc(poem({}, "Bahar geldi")));
    expect(widgets(editor).map((w) => w.kind)).toEqual(["poem-meta"]);
  });
});
