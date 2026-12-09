// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Bold from "@tiptap/extension-bold";
import { TextSelection } from "@tiptap/pm/state";
import type { Decoration } from "@tiptap/pm/view";
import type { Editor } from "@tiptap/core";
import type * as CompletionModule from "@/lib/completion";
import type { Node as PMNode } from "@tiptap/pm/model";
import {
  AuthorNote,
  AuthorNoteHidden,
  HeldSelection,
  Pagination,
  ReadingAids,
  WordCompletion,
  bionicSplit,
  collectNotes,
  completionKey,
  flowWords,
  heldSelectionKey,
  paginationKey,
  readingAidsKey,
  sentenceRangeAt,
  wordRangeAt,
  type NameEntry,
} from "@/lib/editorExtensions";
import { destroyEditors, doc, hb, keydown, makeEditor, p, t } from "@/lib/test-utils/headlessEditor";

// Word list for completion; the real loader fetches it over the network.
vi.mock("@/lib/completion", async (original) => {
  const actual = await original<typeof CompletionModule>();
  const index = actual.buildIndex(["bertaraf", "kitaplık", "kitapçı", "merhaba", "merdiven"]);
  return { ...actual, loadedWords: (lang: string) => (lang === "tr" ? index : null) };
});

afterEach(() => {
  destroyEditors();
  window.localStorage.clear();
});

type InlineSpec = { type: { attrs: Record<string, string> } };
const attrsOf = (d: Decoration) => (d as unknown as InlineSpec).type.attrs;
const sorted = (decorations: Decoration[]) => [...decorations].sort((a, b) => a.from - b.from || a.to - b.to);

// What each reading-aid decoration covers.
function covered(editor: Editor, only?: "name" | "bionic") {
  const set = readingAidsKey.getState(editor.state)!;
  return sorted(set.find())
    .filter((d) => !only || attrsOf(d).class.startsWith(only === "name" ? "name-mark" : "bionic"))
    .map((d) => ({ text: editor.state.doc.textBetween(d.from, d.to, "|", "|"), attrs: attrsOf(d), from: d.from }));
}

const entry = (name: string, kind: NameEntry["kind"], id = name): NameEntry => ({ name, kind, id });
const names = (editor: Editor) => covered(editor, "name").map((c) => [c.text, c.attrs["data-entity-id"]]);

describe("collectNotes", () => {
  const note = (value: string) => [{ type: "authorNote", attrs: { note: value } }];
  const make = (...blocks: unknown[]) => makeEditor([AuthorNote, Bold], doc(...blocks));

  it("merges adjacent text runs that carry the same note, even when other marks split them", () => {
    const editor = make(p(t("Güzel ", note("n1")), t("gün", [...note("n1"), { type: "bold" }]), t(" sonra")));
    expect(collectNotes(editor.state.doc)).toEqual([{ note: "n1", excerpt: "Güzel gün", from: 1 }]);
  });

  it("keeps different notes apart, with the position where each starts", () => {
    const editor = make(p(t("ab", note("x")), t("cd", note("y")), t("ef")));
    expect(collectNotes(editor.state.doc)).toEqual([
      { note: "x", excerpt: "ab", from: 1 },
      { note: "y", excerpt: "cd", from: 3 },
    ]);
  });

  it("does not merge the same note when plain text lies between, or across paragraphs", () => {
    const editor = make(p(t("ab", note("x")), t("--"), t("cd", note("x"))), p(t("ef", note("x"))));
    const notes = collectNotes(editor.state.doc);
    expect(notes.map((n) => n.excerpt)).toEqual(["ab", "cd", "ef"]);
    for (const n of notes) expect(editor.state.doc.textBetween(n.from, n.from + n.excerpt.length)).toBe(n.excerpt);
  });

  it("is empty when no text carries a note", () => {
    expect(collectNotes(make(p(t("düz yazı"))).state.doc)).toEqual([]);
  });
});

describe("AuthorNote HTML", () => {
  it("parses data-note into the mark attribute and renders it back", () => {
    const editor = makeEditor([AuthorNote], `<p>a <span data-note="Kaynağı kontrol et">iddia</span> b</p>`);
    expect(collectNotes(editor.state.doc)).toEqual([{ note: "Kaynağı kontrol et", excerpt: "iddia", from: 3 }]);
    const reloaded = makeEditor([AuthorNote], editor.getHTML());
    expect(collectNotes(reloaded.state.doc)).toEqual(collectNotes(editor.state.doc));
  });

  it("survives quotes and markup characters in the note", () => {
    const text = `"çift" & <tek> 'tırnak'`;
    const editor = makeEditor([AuthorNote], doc(p(t("x", [{ type: "authorNote", attrs: { note: text } }]))));
    const reloaded = makeEditor([AuthorNote], editor.getHTML());
    expect(collectNotes(reloaded.state.doc)[0].note).toBe(text);
  });

  it("renders without the note for readers' preview (AuthorNoteHidden) but keeps it in the document", () => {
    const content = doc(p(t("iddia", [{ type: "authorNote", attrs: { note: "gizli" } }])));
    const editor = makeEditor([AuthorNoteHidden], content);
    expect(editor.getHTML()).not.toContain("gizli");
    expect(editor.getHTML()).not.toContain("data-note");
    expect(collectNotes(editor.state.doc)[0].note).toBe("gizli");
  });
});

describe("bionicSplit", () => {
  it.each([
    [1, 1],
    [2, 1],
    [3, 1],
    [4, 2],
    [5, 3],
    [6, 3],
    [7, 4],
    [10, 5],
  ])("a word of %i letters is bold for its first %i", (length, bold) => {
    expect(bionicSplit(length)).toBe(bold);
  });
});

describe("ReadingAids names", () => {
  const withNames = (content: unknown, list: NameEntry[]) => {
    const editor = makeEditor([ReadingAids, Bold], content as never);
    editor.commands.setReadingAids({ names: list, bionic: false });
    return editor;
  };

  it("marks nothing without names or bionic", () => {
    const editor = makeEditor([ReadingAids], doc(p(t("Selin geldi"))));
    expect(readingAidsKey.getState(editor.state)!.find()).toEqual([]);
  });

  it("lets names of four letters or more take Turkish suffixes, but only marks the name itself", () => {
    const editor = withNames(doc(p(t("Limanlar ve Liman'da, Kaliman değil"))), [entry("Liman", "place")]);
    expect(names(editor)).toEqual([
      ["Liman", "Liman"],
      ["Liman", "Liman"],
    ]);
    // "Kaliman" has the name inside a word: no.
    expect(covered(editor, "name").map((c) => c.from)).toEqual([1, 13]);
  });

  it("requires names shorter than four letters to stand alone", () => {
    const editor = withNames(doc(p(t("Ada, Adalar ve ada."))), [entry("Ada", "place")]);
    expect(covered(editor, "name").map((c) => c.from)).toEqual([1, 16]);
    expect(names(editor).length).toBe(2);
  });

  it("prefers the longest name where two overlap and still marks the short one elsewhere", () => {
    const editor = withNames(doc(p(t("Kara Kule yıkıldı. Kara bulut."))), [
      entry("Kara", "place", "short"),
      entry("Kara Kule", "building", "long"),
    ]);
    expect(names(editor)).toEqual([
      ["Kara Kule", "long"],
      ["Kara", "short"],
    ]);
  });

  it("marks a character's first name alone, but not a place's, and not first names under three letters", () => {
    const editor = withNames(doc(p(t("Selin geldi. Sevgi ve Al Can ve Al da."))), [
      entry("Selin Aras", "character", "selin"),
      entry("Sevgi Burcu", "place", "burcu"),
      entry("Al Can", "character", "al"),
    ]);
    expect(names(editor)).toEqual([
      ["Selin", "selin"],
      ["Al Can", "al"],
    ]);
  });

  it("prefers the full name over the first name where both fit", () => {
    const editor = withNames(doc(p(t("Selin Aras yürüdü"))), [entry("Selin Aras", "character", "selin")]);
    expect(names(editor)).toEqual([["Selin Aras", "selin"]]);
  });

  it("folds Turkish capitals: İ→i and I→ı", () => {
    const editor = withNames(doc(p(t("istanbul'a ve ISPARTA ve ıspartada"))), [
      entry("İstanbul", "place", "ist"),
      entry("Isparta", "place", "isp"),
    ]);
    expect(names(editor)).toEqual([
      ["istanbul", "ist"],
      ["ISPARTA", "isp"],
      ["ısparta", "isp"],
    ]);
  });

  it("does not match i with ı (Irmak is not irmak)", () => {
    const editor = withNames(doc(p(t("irmak ırmak"))), [entry("Irmak", "place")]);
    expect(covered(editor, "name").map((c) => c.text)).toEqual(["ırmak"]);
  });

  it("ignores empty, blank and one-letter names", () => {
    const editor = withNames(doc(p(t("a b  c"))), [entry("", "place"), entry("   ", "place"), entry("a", "place")]);
    expect(covered(editor, "name")).toEqual([]);
  });

  it("finds a name that spans formatting boundaries and puts the mark over the whole of it", () => {
    const editor = withNames(doc(p(t("Sel", [{ type: "bold" }]), t("in Aras geldi"))), [entry("Selin Aras", "character", "s")]);
    expect(covered(editor, "name")).toMatchObject([{ text: "Selin Aras", from: 1 }]);
  });

  it("keeps positions right after a hard break and never lets a name span a line break", () => {
    const editor = withNames(doc(p(t("Selin"), hb(), t("Aras gitti"))), [
      entry("Selin Aras", "character", "full"),
      entry("Aras", "place", "aras"),
    ]);
    const found = covered(editor, "name");
    expect(found.map((c) => [c.attrs["data-entity-id"], c.from])).toEqual([
      ["full", 1],
      ["aras", 7],
    ]);
    expect(editor.state.doc.textBetween(7, 11)).toBe("Aras");
  });

  it("marks in every textblock, including nested ones", () => {
    const editor = withNames(
      doc({ type: "heading", attrs: { level: 2 }, content: [t("Liman")] }, p(t("Liman"))),
      [entry("Liman", "place")],
    );
    expect(covered(editor, "name").length).toBe(2);
  });

  it("carries the entity details onto the mark: id, title and openable", () => {
    const editor = withNames(doc(p(t("Liman"))), [{ name: "Liman", kind: "place", id: "e1", detail: "Kuzey", openable: true }]);
    const [mark] = covered(editor, "name");
    expect(mark.attrs["data-entity-id"]).toBe("e1");
    expect(mark.attrs.title).toBe("Liman — Kuzey");
    expect(mark.attrs).toHaveProperty("data-openable");
    const plain = withNames(doc(p(t("Liman"))), [{ name: "Liman", kind: "place" }]);
    const [bare] = covered(plain, "name");
    expect(bare.attrs.title).toBe("Liman");
    expect(bare.attrs).not.toHaveProperty("data-entity-id");
    expect(bare.attrs).not.toHaveProperty("data-openable");
  });

  it("setReadingAids updates the marks on the same editor, keeping the selection", () => {
    const editor = makeEditor([ReadingAids], doc(p(t("Selin geldi"))));
    editor.commands.setTextSelection(5);
    const view = editor.view;
    editor.commands.setReadingAids({ names: [entry("Selin", "place", "s")], bionic: false });
    expect(editor.view).toBe(view);
    expect(editor.state.selection.from).toBe(5);
    expect(names(editor)).toEqual([["Selin", "s"]]);
    editor.commands.setReadingAids({ names: [], bionic: false });
    expect(covered(editor)).toEqual([]);
    expect(editor.storage.readingAids).toEqual({ names: [], bionic: false });
  });

  it("re-reads the names when text is typed", () => {
    const editor = withNames(doc(p(t("Sel"))), [entry("Selin", "place", "s")]);
    expect(covered(editor)).toEqual([]);
    editor.commands.setTextSelection(4);
    editor.commands.insertContent("in");
    expect(names(editor)).toEqual([["Selin", "s"]]);
  });
});

describe("ReadingAids bionic", () => {
  const bionic = (content: unknown) => {
    const editor = makeEditor([ReadingAids], content as never);
    editor.commands.setReadingAids({ names: [], bionic: true });
    return covered(editor, "bionic").map((c) => c.text);
  };

  it("bolds the first half of every word, one decoration per word", () => {
    expect(bionic(doc(p(t("Çok güzel bir gün"))))).toEqual(["Ç", "güz", "b", "g"]);
  });

  it("handles Turkish letters and digits as word characters", () => {
    expect(bionic(doc(p(t("şükür 2024 İİİİ"))))).toEqual(["şük", "20", "İİ"]);
  });

  it("splits at apostrophes and punctuation, not inside the word", () => {
    expect(bionic(doc(p(t("Ali'nin, evi!"))))).toEqual(["A", "n", "e"]);
  });

  it("skips text with no words and works per paragraph", () => {
    expect(bionic(doc(p(t("— ... !")), p(t("abcd"))))).toEqual(["ab"]);
  });

  it("covers a word that spans formatting", () => {
    const editor = makeEditor([ReadingAids, Bold], doc(p(t("ab", [{ type: "bold" }]), t("cdef"))));
    editor.commands.setReadingAids({ names: [], bionic: true });
    expect(covered(editor, "bionic").map((c) => c.text)).toEqual(["abc"]);
  });

  it("marks names and bionic together", () => {
    const editor = makeEditor([ReadingAids], doc(p(t("Selin geldi"))));
    editor.commands.setReadingAids({ names: [entry("Selin", "place")], bionic: true });
    expect(covered(editor, "name").length).toBe(1);
    expect(covered(editor, "bionic").length).toBe(2);
  });
});

describe("HeldSelection", () => {
  const held = (editor: Editor) => heldSelectionKey.getState(editor.state);
  const painted = (editor: Editor) => {
    const plugin = heldSelectionKey.get(editor.state)!;
    const set = plugin.props.decorations!.call(plugin, editor.state) as unknown as { find(): Decoration[] };
    return set.find().map((d) => [d.from, d.to]);
  };
  const make = () => makeEditor([HeldSelection], doc(p(t("Merhaba dünya"))));

  it("starts with nothing held", () => {
    const editor = make();
    expect(held(editor)).toBeNull();
    expect(painted(editor)).toEqual([]);
  });

  it("holds a range and paints it, then clears it", () => {
    const editor = make();
    editor.commands.holdSelection({ from: 1, to: 8 });
    expect(held(editor)).toEqual({ from: 1, to: 8 });
    expect(painted(editor)).toEqual([[1, 8]]);
    editor.commands.holdSelection(null);
    expect(held(editor)).toBeNull();
    expect(painted(editor)).toEqual([]);
  });

  it("paints nothing for an empty range", () => {
    const editor = make();
    editor.commands.holdSelection({ from: 3, to: 3 });
    expect(painted(editor)).toEqual([]);
  });

  it("follows the text through edits before and inside the range", () => {
    const editor = make();
    editor.commands.holdSelection({ from: 9, to: 14 });
    editor.view.dispatch(editor.state.tr.insertText("Ey! ", 1));
    expect(held(editor)).toEqual({ from: 13, to: 18 });
    expect(editor.state.doc.textBetween(13, 18)).toBe("dünya");
    editor.view.dispatch(editor.state.tr.insertText("X", 15));
    expect(held(editor)).toEqual({ from: 13, to: 19 });
  });

  it("is not moved by edits after the range, and survives selection changes", () => {
    const editor = make();
    editor.commands.holdSelection({ from: 1, to: 8 });
    editor.view.dispatch(editor.state.tr.insertText("!", 14));
    editor.commands.setTextSelection(3);
    expect(held(editor)).toEqual({ from: 1, to: 8 });
  });

  it("collapses when the held text is deleted", () => {
    const editor = make();
    editor.commands.holdSelection({ from: 1, to: 8 });
    editor.view.dispatch(editor.state.tr.delete(1, 8));
    expect(held(editor)).toEqual({ from: 1, to: 1 });
    expect(painted(editor)).toEqual([]);
  });
});

describe("wordRangeAt", () => {
  const editor = () => makeEditor([], doc(p(t("Merhaba, dünya!")), p(), p(t("çağrı 42")))).state.doc;
  // paragraph 1 text starts at 1; "Merhaba" = 1..8, "dünya" = 10..15

  it("returns the word under or next to the position", () => {
    const d = editor();
    expect(wordRangeAt(d, 4)).toEqual({ from: 1, to: 8 });
    expect(wordRangeAt(d, 1)).toEqual({ from: 1, to: 8 });
    expect(wordRangeAt(d, 8)).toEqual({ from: 1, to: 8 });
    expect(wordRangeAt(d, 10)).toEqual({ from: 10, to: 15 });
    expect(wordRangeAt(d, 15)).toEqual({ from: 10, to: 15 });
  });

  it("takes the nearest word, left first, when the click lands on a comma or space", () => {
    const d = editor();
    expect(wordRangeAt(d, 9)).toEqual({ from: 1, to: 8 }); // between "," and " "
    expect(wordRangeAt(d, 16)).toEqual({ from: 10, to: 15 }); // after "!"
  });

  it("takes the word to the right when nothing is on the left", () => {
    const d = makeEditor([], doc(p(t(" x")))).state.doc;
    expect(wordRangeAt(d, 1)).toEqual({ from: 2, to: 3 });
  });

  it("knows Turkish letters and digits as parts of words", () => {
    const d = editor();
    expect(wordRangeAt(d, 22)).toEqual({ from: 20, to: 25 });
    expect(wordRangeAt(d, 28)).toEqual({ from: 26, to: 28 });
  });

  it("is null in an empty paragraph, on punctuation alone, and outside textblocks", () => {
    const d = editor();
    expect(wordRangeAt(d, 18)).toBeNull(); // the empty paragraph
    expect(wordRangeAt(d, 0)).toBeNull(); // the doc itself
    expect(wordRangeAt(makeEditor([], doc(p(t("... !")))).state.doc, 3)).toBeNull();
  });

  it("treats a hard break as a word boundary and reports real positions after it", () => {
    const d = makeEditor([], doc(p(t("ab"), hb(), t("cd")))).state.doc;
    expect(wordRangeAt(d, 5)).toEqual({ from: 4, to: 6 });
    expect(wordRangeAt(d, 2)).toEqual({ from: 1, to: 3 });
  });

  it("joins a word split by formatting", () => {
    const d = makeEditor([Bold], doc(p(t("Sel", [{ type: "bold" }]), t("in")))).state.doc;
    expect(wordRangeAt(d, 3)).toEqual({ from: 1, to: 6 });
  });
});

describe("sentenceRangeAt", () => {
  const text = (blocks: string[]) => makeEditor([], doc(...blocks.map((b) => p(t(b))))).state.doc;
  const slice = (d: PMNode, r: { from: number; to: number } | null) => (r ? d.textBetween(r.from, r.to) : null);

  it("returns the sentence around the caret without the space before it, including its closing mark", () => {
    const d = text(["Bir. İki söz! Üç?"]);
    const at = d.textContent.indexOf("söz") + 2;
    expect(slice(d, sentenceRangeAt(d, at, at))).toBe("İki söz!");
  });

  it("starts at the beginning of the paragraph and ends at its end when there are no marks", () => {
    const d = text(["Noktasız bir cümle"]);
    expect(sentenceRangeAt(d, 5, 5)).toEqual({ from: 1, to: 19 });
  });

  it("takes closing quotes and brackets with the sentence", () => {
    const d = text([`Dedi: "Gel." Sonra gitti.`]);
    expect(slice(d, sentenceRangeAt(d, 10, 10))).toBe(`Dedi: "Gel."`);
    expect(slice(d, sentenceRangeAt(d, 20, 20))).toBe("Sonra gitti.");
  });

  it("treats an ellipsis (dots or …) as one ending", () => {
    const d = text(["Bekle... Sonra… Son"]);
    expect(slice(d, sentenceRangeAt(d, 3, 3))).toBe("Bekle...");
    expect(slice(d, sentenceRangeAt(d, 12, 12))).toBe("Sonra…");
    expect(slice(d, sentenceRangeAt(d, 18, 18))).toBe("Son");
  });

  it("covers every sentence a selection touches", () => {
    const d = text(["Bir. İki. Üç. Dört."]);
    expect(slice(d, sentenceRangeAt(d, 7, 11))).toBe("İki. Üç.");
  });

  it("stays inside its own paragraph", () => {
    const d = text(["Birinci satır", "İkinci satır"]);
    const second = 16;
    expect(slice(d, sentenceRangeAt(d, second, second))).toBe("İkinci satır");
  });

  it("is null across paragraphs and outside a textblock", () => {
    const d = text(["Bir.", "İki."]);
    expect(sentenceRangeAt(d, 2, 8)).toBeNull();
    expect(sentenceRangeAt(d, 0, 0)).toBeNull();
  });
});

describe("flowWords", () => {
  const json = (...blocks: unknown[]) => JSON.stringify(doc(...blocks));

  it("lists words in reading order and flags each paragraph's last word", () => {
    expect(flowWords(json(p(t("Bir iki")), p(t("üç"))))).toEqual([
      { text: "Bir", paragraphEnd: false },
      { text: "iki", paragraphEnd: true },
      { text: "üç", paragraphEnd: true },
    ]);
  });

  it("counts headings as paragraphs and reaches paragraphs nested in lists and quotes", () => {
    const words = flowWords(
      json(
        { type: "heading", attrs: { level: 1 }, content: [t("Başlık")] },
        { type: "blockquote", content: [p(t("alıntı"))] },
        { type: "bulletList", content: [{ type: "listItem", content: [p(t("madde bir"))] }] },
      ),
    );
    expect(words.map((w) => [w.text, w.paragraphEnd])).toEqual([
      ["Başlık", true],
      ["alıntı", true],
      ["madde", false],
      ["bir", true],
    ]);
  });

  it("splits at hard breaks without ending the paragraph", () => {
    expect(flowWords(json(p(t("a"), hb(), t("b"))))).toEqual([
      { text: "a", paragraphEnd: false },
      { text: "b", paragraphEnd: true },
    ]);
  });

  it("joins formatted runs into one word and ignores extra whitespace and empty paragraphs", () => {
    const words = flowWords(
      json(p(t("Sel", [{ type: "bold" }]), t("in   \n\t geldi ")), p(), p(t("   "))),
    );
    expect(words).toEqual([
      { text: "Selin", paragraphEnd: false },
      { text: "geldi", paragraphEnd: true },
    ]);
  });

  it("falls back to HTML for older content", () => {
    expect(flowWords("<h2>Başlık</h2><p>Bir <b>iki</b></p><ul><li>üç</li></ul>")).toEqual([
      { text: "Başlık", paragraphEnd: true },
      { text: "Bir", paragraphEnd: false },
      { text: "iki", paragraphEnd: true },
      { text: "üç", paragraphEnd: true },
    ]);
  });

  it("treats plain text and broken JSON as text, and empty content as nothing", () => {
    expect(flowWords("")).toEqual([]);
    expect(flowWords("   ")).toEqual([]);
    expect(flowWords('{"type":"doc","content":[')).toEqual([
      { text: '{"type":"doc","content":[', paragraphEnd: true },
    ]);
    expect(flowWords("iki satır\nyazı").map((w) => w.text)).toEqual(["iki", "satır", "yazı"]);
  });

  it("reads a document without paragraphs as empty", () => {
    expect(flowWords(json())).toEqual([]);
  });
});

describe("Pagination", () => {
  const geometry = { marginTop: 40, marginBottom: 30, marginX: 50, gap: 20 };
  const make = () => makeEditor([Pagination], doc(p(t("bir")), p(t("iki")), p(t("üç"))));
  // paragraphs start at 0, 5, 10
  const gaps = (editor: Editor) => {
    const set = paginationKey.getState(editor.state)!;
    return sorted(set.find()).map((d) => {
      const spec = (d as unknown as { type: { toDOM: (view: unknown, getPos: () => number) => HTMLElement } }).type;
      const node = spec.toDOM(editor.view, () => d.from);
      return { pos: d.from, number: node.querySelector(".page-number")?.textContent, node };
    });
  };

  it("starts with no gaps", () => {
    expect(gaps(make())).toEqual([]);
  });

  it("makes one gap per break, at its position, labelled with its page number", () => {
    const editor = make();
    editor.commands.setPageBreaks(
      [
        { pos: 5, blank: 12, page: 1 },
        { pos: 10, blank: 0, page: 2 },
      ],
      geometry,
    );
    expect(gaps(editor).map((g) => [g.pos, g.number])).toEqual([
      [5, "1"],
      [10, "2"],
    ]);
  });

  it("leaves the blank space and the bottom margin below the page, never negative", () => {
    const editor = make();
    editor.commands.setPageBreaks([{ pos: 5, blank: 12, page: 1 }], geometry);
    expect((gaps(editor)[0].node.querySelector(".page-gap-end") as HTMLElement).style.height).toBe("42px");
    editor.commands.setPageBreaks([{ pos: 5, blank: -100, page: 1 }], geometry);
    expect((gaps(editor)[0].node.querySelector(".page-gap-end") as HTMLElement).style.height).toBe("0px");
  });

  it("replaces earlier gaps on every call and clears them when geometry is null", () => {
    const editor = make();
    editor.commands.setPageBreaks([{ pos: 5, blank: 1, page: 1 }, { pos: 10, blank: 1, page: 2 }], geometry);
    editor.commands.setPageBreaks([{ pos: 10, blank: 1, page: 1 }], geometry);
    expect(gaps(editor).map((g) => g.pos)).toEqual([10]);
    editor.commands.setPageBreaks([{ pos: 10, blank: 1, page: 1 }], null);
    expect(gaps(editor)).toEqual([]);
  });

  it("moves gaps with the text when it is edited", () => {
    const editor = make();
    editor.commands.setPageBreaks([{ pos: 10, blank: 1, page: 1 }], geometry);
    editor.view.dispatch(editor.state.tr.insertText("xx", 1));
    expect(gaps(editor).map((g) => g.pos)).toEqual([12]);
  });

  it("does not change the document", () => {
    const editor = make();
    const before = editor.getJSON();
    editor.commands.setPageBreaks([{ pos: 5, blank: 1, page: 1 }], geometry);
    expect(editor.getJSON()).toEqual(before);
  });
});

describe("WordCompletion", () => {
  const enable = (editor: Editor, extra: Partial<{ enabled: boolean; lang: "tr" | "en" | null; names: string[] }> = {}) =>
    editor.commands.setCompletion({ enabled: true, lang: "tr", names: [], ...extra });
  const suggestion = (editor: Editor) => completionKey.getState(editor.state);
  const type = (editor: Editor, text: string) => {
    for (const ch of text) editor.view.dispatch(editor.state.tr.insertText(ch));
  };
  const make = (text = "") => {
    const editor = makeEditor([WordCompletion], doc(p(...(text ? [t(text)] : []))));
    editor.commands.focus("end");
    return editor;
  };
  const ghost = (editor: Editor) => {
    const plugin = completionKey.get(editor.state)!;
    const set = plugin.props.decorations!.call(plugin, editor.state) as unknown as { find(): Decoration[] } | null;
    const found = set?.find() ?? [];
    return found.map((d) => {
      const node = (d as unknown as { type: { toDOM: (v: unknown, g: () => number) => HTMLElement } }).type.toDOM(editor.view, () => d.from);
      return { pos: d.from, text: node.firstChild?.textContent, hint: node.querySelector("kbd")?.textContent ?? null };
    });
  };

  it("suggests the rest of a word from the word list as the writer types, at the caret", () => {
    const editor = make("kit");
    enable(editor);
    type(editor, "a");
    expect(suggestion(editor)).toEqual({ pos: 5, text: "plık" });
    expect(ghost(editor)).toMatchObject([{ pos: 5, text: "plık" }]);
  });

  it("needs three letters typed", () => {
    const editor = make("ki");
    enable(editor);
    type(editor, "t");
    expect(suggestion(editor)).toEqual({ pos: 4, text: "aplık" });
    const short = make("k");
    enable(short);
    type(short, "i");
    expect(suggestion(short)).toBeNull();
  });

  it("keeps the case the writer typed", () => {
    const editor = make("KİT");
    enable(editor);
    type(editor, "A");
    expect(suggestion(editor)?.text).toBe("PLIK");
  });

  it("offers nothing when disabled or without a language", () => {
    const off = make("kit");
    enable(off, { enabled: false });
    type(off, "a");
    expect(suggestion(off)).toBeNull();
    const noLang = make("kit");
    enable(noLang, { lang: null });
    type(noLang, "a");
    expect(suggestion(noLang)).toBeNull();
    const en = make("kit");
    enable(en, { lang: "en" });
    type(en, "a");
    expect(suggestion(en)).toBeNull();
  });

  it("offers nothing in the middle of a word", () => {
    const editor = make("kitb");
    enable(editor);
    editor.commands.setTextSelection(4);
    editor.view.dispatch(editor.state.tr.insertText("a"));
    expect(suggestion(editor)).toBeNull();
  });

  it("only suggests while typing forward: not when pasting, deleting or moving the caret", () => {
    const editor = make("kit");
    enable(editor);
    editor.view.dispatch(editor.state.tr.insertText("a").setMeta("paste", true));
    expect(suggestion(editor)).toBeNull();
    type(editor, "p");
    expect(suggestion(editor)?.text).toBe("lık");
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 2)));
    expect(suggestion(editor)).toBeNull();
    editor.commands.focus("end");
    type(editor, "l");
    expect(suggestion(editor)?.text).toBe("ık");
    editor.view.dispatch(editor.state.tr.delete(editor.state.selection.from - 1, editor.state.selection.from));
    expect(suggestion(editor)).toBeNull();
    // A big insertion (a pasted word) is not typing either.
    editor.view.dispatch(editor.state.tr.insertText("kita"));
    expect(suggestion(editor)).toBeNull();
  });

  it("drops the suggestion when the next letter no longer fits", () => {
    const editor = make("kit");
    enable(editor);
    type(editor, "a");
    expect(suggestion(editor)).not.toBeNull();
    type(editor, "z");
    expect(suggestion(editor)).toBeNull();
  });

  it("Tab takes the suggestion, learns the hint, and clears it", () => {
    const editor = make("kit");
    enable(editor);
    type(editor, "a");
    expect(ghost(editor)[0].hint).toBe("Tab");
    const { handled, event } = keydown(editor, "Tab");
    expect(handled).toBe(true);
    expect(event.defaultPrevented).toBe(true);
    expect(editor.getText()).toBe("kitaplık");
    expect(suggestion(editor)).toBeNull();
    expect(editor.state.selection.from).toBe(9);
    // The hint is shown only until the first acceptance.
    type(editor, " mer");
    expect(ghost(editor)[0]).toMatchObject({ text: "haba", hint: null });
  });

  it("→ at the end of the line takes it too, but not inside the line", () => {
    const end = make("kit");
    enable(end);
    type(end, "a");
    expect(keydown(end, "ArrowRight").handled).toBe(true);
    expect(end.getText()).toBe("kitaplık");

    const inside = makeEditor([WordCompletion], doc(p(t("kit ve"))));
    inside.commands.setTextSelection(4);
    enable(inside);
    inside.view.dispatch(inside.state.tr.insertText("a"));
    expect(suggestion(inside)).not.toBeNull();
    expect(keydown(inside, "ArrowRight").handled).toBe(false);
    expect(inside.getText()).toBe("kita ve");
  });

  it("Escape dismisses without changing the text", () => {
    const editor = make("kit");
    enable(editor);
    type(editor, "a");
    expect(keydown(editor, "Escape").handled).toBe(true);
    expect(suggestion(editor)).toBeNull();
    expect(editor.getText()).toBe("kita");
  });

  it("leaves other keys, modified Tab and Shift+Tab alone", () => {
    const editor = make("kit");
    enable(editor);
    type(editor, "a");
    expect(keydown(editor, "x").handled).toBe(false);
    expect(keydown(editor, "Tab", { shiftKey: true }).handled).toBe(false);
    expect(keydown(editor, "Tab", { ctrlKey: true }).handled).toBe(false);
    expect(keydown(editor, "Escape", { metaKey: true }).handled).toBe(false);
    expect(suggestion(editor)).not.toBeNull();
    expect(editor.getText()).toBe("kita");
  });

  it("ignores keys when there is no suggestion", () => {
    const editor = make("kit");
    enable(editor);
    expect(keydown(editor, "Tab").handled).toBe(false);
    expect(keydown(editor, "Escape").handled).toBe(false);
  });

  it("puts the writer's own words (names first) ahead of the word list", () => {
    const editor = make("Be");
    enable(editor, { names: ["Berrin Aksoy"] });
    // "Ber" is the prefix of the character's name and of the list's "bertaraf"
    type(editor, "r");
    expect(suggestion(editor)).toEqual({ pos: 4, text: "rin" });
  });

  it("uses words the writer repeats", () => {
    const editor = makeEditor([WordCompletion], doc(p(t("gökyüzü gökyüzü gök"))));
    editor.commands.focus("end");
    enable(editor);
    editor.view.dispatch(editor.state.tr.insertText("y"));
    expect(suggestion(editor)?.text).toBe("üzü");
  });

  it("setCompletion applies new names at once and drops the visible suggestion", () => {
    const editor = make("Be");
    enable(editor, { names: ["Berrin"] });
    type(editor, "r");
    expect(suggestion(editor)?.text).toBe("rin");
    enable(editor, { names: ["Bergüzar"] });
    expect(suggestion(editor)).toBeNull();
    editor.view.dispatch(editor.state.tr.delete(editor.state.selection.from - 1, editor.state.selection.from));
    type(editor, "r");
    expect(suggestion(editor)?.text).toBe("güzar");
  });

  it("also completes inside a heading", () => {
        const editor = makeEditor([WordCompletion], doc({ type: "heading", attrs: { level: 1 }, content: [t("kit")] }));
    editor.commands.focus("end");
    enable(editor);
    type(editor, "a");
    expect(suggestion(editor)?.text).toBe("plık");
  });
});

beforeEach(() => {
  window.localStorage.clear();
});
