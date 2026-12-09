// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Editor } from "@tiptap/core";
import type * as CompletionModule from "@/lib/completion";
import { SpellCheck, spellKey } from "@/lib/spellExtension";
import { destroyEditors, doc, makeEditor, p, posAfter, t } from "@/lib/test-utils/headlessEditor";

const mocks = vi.hoisted(() => ({
  wrong: new Set<string>(),
  common: new Set<string>(),
  own: [] as string[],
  check: vi.fn(),
  hasChecker: true,
  loadWords: vi.fn(),
}));

vi.mock("@/lib/completion", async (original) => {
  const actual = await original<typeof CompletionModule>();
  return { ...actual, loadWords: mocks.loadWords, isCommonWord: (_lang: string, word: string) => mocks.common.has(word) };
});
vi.mock("@/lib/spellClient", () => ({
  spellChecker: () => (mocks.hasChecker ? { check: mocks.check } : null),
  ownWords: () => mocks.own,
}));

beforeEach(() => {
  vi.useFakeTimers();
  mocks.wrong.clear();
  mocks.common.clear();
  mocks.own = [];
  mocks.hasChecker = true;
  mocks.loadWords.mockReset().mockResolvedValue(null);
  mocks.check.mockReset().mockImplementation(async (words: string[]) => words.filter((w) => mocks.wrong.has(w)));
});
afterEach(() => {
  destroyEditors();
  vi.useRealTimers();
});

type Settings = { enabled?: boolean; lang?: "tr" | "en" | null; names?: string[] };
const setup = (content: unknown, settings: Settings = {}) => {
  const editor = makeEditor([SpellCheck], content as never);
  editor.commands.setSpellCheck({ enabled: true, lang: "tr", names: [], ...settings });
  return editor;
};
const state = (editor: Editor) => spellKey.getState(editor.state)!;
const marked = (editor: Editor) =>
  state(editor)
    .decorations.find()
    .sort((a, b) => a.from - b.from)
    .map((d) => editor.state.doc.textBetween(d.from, d.to));
const specs = (editor: Editor) =>
  state(editor).decorations.find().map((d) => (d as unknown as { type: { spec: { word: string } } }).type.spec.word);
const run = (ms: number) => vi.advanceTimersByTimeAsync(ms);

// Marks every word of the text wrong by hand, so only the extraction rules decide
// what gets underlined.
function allWrong(editor: Editor) {
  for (const m of editor.state.doc.textBetween(0, editor.state.doc.content.size, " ").matchAll(/\p{L}+(?:['’]\p{L}+)*/gu)) {
    editor.storage.spellCheck.known.set(m[0].replace(/’/gu, "'"), false);
  }
  editor.commands.refreshSpelling();
}

describe("which words are underlined", () => {
  it("only words the checker has found wrong", () => {
    const editor = setup(doc(p(t("doğru yanlış bilinmeyen"))));
    editor.storage.spellCheck.known.set("doğru", true);
    editor.storage.spellCheck.known.set("yanlış", false);
    editor.commands.refreshSpelling();
    expect(marked(editor)).toEqual(["yanlış"]);
    expect(specs(editor)).toEqual(["yanlış"]);
  });

  it("skips one-letter words and words in capitals", () => {
    const editor = setup(doc(p(t("x ab ABC İSTANBUL Ab"))));
    allWrong(editor);
    expect(marked(editor)).toEqual(["ab", "Ab"]);
  });

  it("skips [chords] and [section] markers and words cut by a chord", () => {
    const editor = setup(doc(p(t("kelime [Am] [Nakarat] ya[G]nıma bol[Em] [C]son"))));
    allWrong(editor);
    expect(marked(editor)).toEqual(["kelime"]);
  });

  it("does not take an unclosed bracket as markup", () => {
    const editor = setup(doc(p(t("a [ açık köşeli ve kapalı"))));
    allWrong(editor);
    expect(marked(editor)).toEqual(["açık", "köşeli", "ve", "kapalı"]);
  });

  it("skips code-marked text", () => {
    const editor = setup(doc(p(t("metin "), t("kodparçası", [{ type: "code" }]))));
    allWrong(editor);
    expect(marked(editor)).toEqual(["metin"]);
  });

  it("skips character and place names, whole and by part, with Turkish suffixes after an apostrophe", () => {
    const editor = setup(doc(p(t("Selin Aras ARAS aras Selin'in İsmet'e Arasa"))), { names: ["Selin Aras", "İsmet"] });
    allWrong(editor);
    expect(marked(editor)).toEqual(["Arasa"]);
  });

  it("skips words the writer chose to ignore, regardless of case", () => {
    const editor = setup(doc(p(t("Yanlış yanlış başka"))));
    allWrong(editor);
    editor.commands.ignoreSpelling("YANLIŞ".toLocaleLowerCase("tr-TR"));
    expect(marked(editor)).toEqual(["başka"]);
  });

  it("skips the writer's own dictionary and words on the language's list", () => {
    mocks.own = ["Kendim"];
    mocks.common.add("ortak");
    const editor = setup(doc(p(t("kendim ortak yabancı"))));
    allWrong(editor);
    expect(marked(editor)).toEqual(["yabancı"]);
  });

  it("underlines the whole of a word with a curly apostrophe but checks it with a straight one", () => {
    const editor = setup(doc(p(t("can’t ok"))));
    allWrong(editor);
    expect(marked(editor)).toEqual(["can’t", "ok"]);
    expect(specs(editor)).toContain("can't");
  });

  it("marks nothing when turned off or without a language", () => {
    const off = setup(doc(p(t("yanlış"))), { enabled: false });
    allWrong(off);
    expect(marked(off)).toEqual([]);
    const none = setup(doc(p(t("yanlış"))), { lang: null });
    allWrong(none);
    expect(marked(none)).toEqual([]);
  });

  it("positions the underline right in every paragraph", () => {
    const editor = setup(doc(p(t("bir iki")), p(t("üç dört"))));
    allWrong(editor);
    const [first] = state(editor).decorations.find();
    expect(first.from).toBe(1);
    expect(marked(editor)).toEqual(["bir", "iki", "üç", "dört"]);
    expect(state(editor).decorations.find().map((d) => d.from)).toEqual([1, 5, 10, 13]);
  });
});

describe("the word being typed", () => {
  it("is not underlined while the caret is in it, and is once the caret leaves", () => {
    const editor = setup(doc(p(t("bir kelim"))));
    editor.commands.focus("end");
    editor.storage.spellCheck.known.set("kelime", false);
    editor.storage.spellCheck.known.set("bir", false);
    editor.view.dispatch(editor.state.tr.insertText("e"));
    expect(marked(editor)).toEqual(["bir"]);
    editor.commands.setTextSelection(2);
    expect(marked(editor)).toEqual(["bir", "kelime"]);
  });

  it("is underlined by a refresh that is not typing", () => {
    const editor = setup(doc(p(t("kelime"))));
    editor.commands.setTextSelection(3);
    editor.storage.spellCheck.known.set("kelime", false);
    editor.commands.refreshSpelling();
    expect(marked(editor)).toEqual(["kelime"]);
  });

  it("counts a caret right at either edge of the word as being in it", () => {
    const editor = setup(doc(p(t("kelime"))));
    editor.storage.spellCheck.known.set("kelimee", false);
    editor.commands.setTextSelection(7);
    editor.view.dispatch(editor.state.tr.insertText("e"));
    expect(marked(editor)).toEqual([]); // caret at the end
    editor.commands.setTextSelection(1);
    expect(marked(editor)).toEqual(["kelimee"]);
    editor.view.dispatch(editor.state.tr.insertText(" ab", 8));
    expect(marked(editor)).toEqual([]); // caret at the start, doc changed elsewhere
  });
});

describe("commands and state", () => {
  const word = { from: 1, to: 7, word: "kelime" };

  it("openSpell stores and clears the open word", () => {
    const editor = setup(doc(p(t("kelime"))));
    editor.commands.openSpell(word);
    expect(state(editor).open).toEqual(word);
    editor.commands.openSpell(null);
    expect(state(editor).open).toBeNull();
  });

  it("keeps the open word on selection-only changes and refreshes, clears it on doc changes", () => {
    const editor = setup(doc(p(t("kelime ve"))));
    editor.commands.openSpell(word);
    editor.commands.setTextSelection(4);
    expect(state(editor).open).toEqual(word);
    editor.commands.refreshSpelling();
    expect(state(editor).open).toEqual(word);
    editor.view.dispatch(editor.state.tr.insertText("x", 8));
    expect(state(editor).open).toBeNull();
  });

  it("ignoreSpelling closes the menu, takes the underline off and remembers the word lowercased", () => {
    const editor = setup(doc(p(t("Kelime kelime başka"))));
    allWrong(editor);
    editor.commands.openSpell({ from: 1, to: 7, word: "Kelime" });
    editor.commands.ignoreSpelling("Kelime");
    expect(state(editor).open).toBeNull();
    expect(marked(editor)).toEqual(["başka"]);
    expect([...editor.storage.spellCheck.ignored]).toContain("kelime");
  });

  it("ignores words with Turkish casing rules (I → ı)", () => {
    const editor = setup(doc(p(t("Irmak ırmak"))));
    allWrong(editor);
    editor.commands.ignoreSpelling("Irmak");
    expect(marked(editor)).toEqual([]);
  });

  it("setSpellCheck stores the settings, builds the name set, and adds the writer's own words to the ignored ones", () => {
    mocks.own = ["Benimki"];
    const editor = setup(doc(p(t("x"))), { names: ["Ayşe Hanım"] });
    const store = editor.storage.spellCheck;
    expect(store.enabled).toBe(true);
    expect(store.lang).toBe("tr");
    expect([...store.nameSet].sort()).toEqual(["ayşe", "ayşe hanım", "hanım"]);
    expect(store.ignored.has("benimki")).toBe(true);
  });

  it("switching language drops what was learned about words; the same language keeps it", () => {
    const editor = setup(doc(p(t("kelime"))));
    editor.storage.spellCheck.known.set("kelime", false);
    editor.commands.setSpellCheck({ enabled: true, lang: "tr", names: ["Ali"] });
    expect(editor.storage.spellCheck.known.get("kelime")).toBe(false);
    editor.commands.setSpellCheck({ enabled: true, lang: "en", names: [] });
    expect(editor.storage.spellCheck.known.size).toBe(0);
    expect(marked(editor)).toEqual([]);
  });

  it("turning it off removes the underlines", () => {
    const editor = setup(doc(p(t("kelime"))));
    allWrong(editor);
    expect(marked(editor)).toEqual(["kelime"]);
    editor.commands.setSpellCheck({ enabled: false, lang: "tr", names: [] });
    expect(marked(editor)).toEqual([]);
  });

  it("keeps underlines with the text through edits", () => {
    const editor = setup(doc(p(t("bir kelime"))));
    editor.storage.spellCheck.known.set("kelime", false);
    editor.commands.refreshSpelling();
    editor.commands.setTextSelection(1);
    editor.view.dispatch(editor.state.tr.insertText("çok ", 1));
    expect(marked(editor)).toEqual(["kelime"]);
    expect(state(editor).decorations.find()[0].from).toBe(posAfter(editor, "çok bir "));
  });
});

describe("clicking", () => {
  const click = (editor: Editor, pos: number) =>
    editor.view.someProp("handleClick", (f) => f(editor.view, pos, new MouseEvent("click")));

  it("opens the menu on an underlined word and closes it elsewhere, never swallowing the click", () => {
    const editor = setup(doc(p(t("güzel kelime"))));
    editor.storage.spellCheck.known.set("kelime", false);
    editor.commands.refreshSpelling();
    expect(click(editor, 10)).toBeFalsy();
    expect(state(editor).open).toEqual({ from: 7, to: 13, word: "kelime" });
    click(editor, 2);
    expect(state(editor).open).toBeNull();
  });

  it("opens it on the word's edges too", () => {
    const editor = setup(doc(p(t("güzel kelime"))));
    editor.storage.spellCheck.known.set("kelime", false);
    editor.commands.refreshSpelling();
    click(editor, 7);
    expect(state(editor).open?.word).toBe("kelime");
    editor.commands.openSpell(null);
    click(editor, 13);
    expect(state(editor).open?.word).toBe("kelime");
  });
});

describe("checking in the background", () => {
  it("asks about each new word once and underlines the ones reported wrong", async () => {
    mocks.wrong.add("yanlış");
    const editor = setup(doc(p(t("doğru yanlış doğru"))));
    await run(49);
    expect(mocks.check).not.toHaveBeenCalled();
    await run(1);
    expect(mocks.loadWords).toHaveBeenCalledWith("tr");
    expect(mocks.check).toHaveBeenCalledTimes(1);
    expect(mocks.check.mock.calls[0][0].sort()).toEqual(["doğru", "yanlış"]);
    expect(marked(editor)).toEqual(["yanlış"]);
    expect(editor.storage.spellCheck.known.get("doğru")).toBe(true);
  });

  it("does not ask again about words it has seen", async () => {
    mocks.wrong.add("yanlış");
    const editor = setup(doc(p(t("doğru yanlış"))));
    await run(50);
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    editor.view.dispatch(editor.state.tr.insertText(" yeni"));
    await run(700);
    expect(mocks.check).toHaveBeenCalledTimes(2);
    expect(mocks.check.mock.calls[1][0]).toEqual(["yeni"]);
  });

  it("waits for typing to pause: 700 ms after the last change", async () => {
    const editor = setup(doc(p(t("bir"))));
    await run(50);
    mocks.check.mockClear();
    editor.view.dispatch(editor.state.tr.insertText("a", 1));
    await run(500);
    editor.view.dispatch(editor.state.tr.insertText("b", 1));
    await run(699);
    expect(mocks.check).not.toHaveBeenCalled();
    await run(1);
    expect(mocks.check).toHaveBeenCalledTimes(1);
  });

  it("does not check on selection changes alone", async () => {
    const editor = setup(doc(p(t("bir iki"))));
    await run(50);
    mocks.check.mockClear();
    editor.commands.setTextSelection(3);
    await run(2000);
    expect(mocks.check).not.toHaveBeenCalled();
  });

  it("sends long lists in batches of 400", async () => {
    const letters = "abcdefghij";
    const word = (n: number) => [...String(n).padStart(3, "0")].map((d) => letters[Number(d)]).join("") + "xx";
    const text = Array.from({ length: 450 }, (_, i) => word(i)).join(" ");
    setup(doc(p(t(text))));
    await run(50);
    expect(mocks.check.mock.calls.map((c) => c[0].length)).toEqual([400, 50]);
  });

  it("changing the language mid-check discards the old answers", async () => {
    mocks.wrong.add("kelime");
    let release: (words: string[]) => void = () => {};
    mocks.check.mockImplementationOnce(() => new Promise<string[]>((resolve) => (release = resolve)));
    const editor = setup(doc(p(t("kelime"))));
    await run(50);
    editor.commands.setSpellCheck({ enabled: true, lang: "en", names: [] });
    release(["kelime"]);
    await run(0);
    expect(editor.storage.spellCheck.known.has("kelime")).toBe(false);
  });

  it("recovers when the word list or the worker is unavailable", async () => {
    mocks.hasChecker = false;
    const editor = setup(doc(p(t("kelime"))));
    await run(50);
    expect(mocks.check).not.toHaveBeenCalled();
    expect(marked(editor)).toEqual([]);
  });

  it("does not check when disabled", async () => {
    setup(doc(p(t("kelime"))), { enabled: false });
    await run(2000);
    expect(mocks.check).not.toHaveBeenCalled();
  });

  it("setSpellCheck asks again within 50 ms", async () => {
    mocks.wrong.add("kelime");
    const editor = makeEditor([SpellCheck], doc(p(t("kelime"))));
    await run(1000);
    expect(mocks.check).not.toHaveBeenCalled();
    editor.commands.setSpellCheck({ enabled: true, lang: "tr", names: [] });
    await run(50);
    expect(marked(editor)).toEqual(["kelime"]);
  });

  it("stops when the editor is destroyed", async () => {
    const editor = setup(doc(p(t("kelime"))));
    editor.destroy();
    await run(2000);
    expect(mocks.check).not.toHaveBeenCalled();
  });

  it("does not ask about words that would not be underlined anyway", async () => {
    const editor = setup(doc(p(t("a ABC [Am] Selin yeni"))), { names: ["Selin"] });
    await run(50);
    expect(mocks.check.mock.calls[0][0]).toEqual(["yeni"]);
    expect(editor.storage.spellCheck.known.size).toBe(1);
  });
});
