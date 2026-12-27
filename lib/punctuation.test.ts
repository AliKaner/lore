// @vitest-environment jsdom
import { afterEach, describe, expect, test } from "vitest";
import { Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { fixPunctuation, PunctuationAid } from "@/lib/punctuation";
import { PoemBlock } from "@/lib/poetryExtension";

const fix = (before: string, typed: string, lang = "tr") => fixPunctuation(before, typed, lang);

describe("fixPunctuation", () => {
  test("starts a sentence with a capital, the Turkish way in Turkish", () => {
    expect(fix("", "i")).toEqual({ remove: 0, insert: "İ" });
    expect(fix("", "i", "en")).toEqual({ remove: 0, insert: "I" });
    expect(fix("Geldi. ", "s")).toEqual({ remove: 0, insert: "S" });
    expect(fix("Geldi mi? ", "ı")).toEqual({ remove: 0, insert: "I" });
    expect(fix("— ", "g")).toEqual({ remove: 0, insert: "G" });
  });

  test("leaves what doesn't start a sentence", () => {
    for (const before of ["Geldi, ", "3. ", "Elma vb. ", "Dr. ", "A. ", "Bekledi... ", "“Gel!” ", "— Gel! "]) {
      expect(fix(before, "d"), before).toBeNull();
    }
  });

  test("keeps marks against the word and puts the space after them", () => {
    expect(fix("Geldi ", ",")).toEqual({ remove: 1, insert: "," });
    expect(fix("Il dit ", "!", "fr")).toBeNull();
    expect(fix("Geldi,", "s")).toEqual({ remove: 0, insert: " s" });
    expect(fix("Geldi!", "s")).toEqual({ remove: 0, insert: " S" });
    expect(fix("booktions.", "c")).toBeNull();
    expect(fix("Geldi ", " ")).toEqual({ remove: 0, insert: "" });
  });
});

describe("PunctuationAid", () => {
  let editor: Editor;
  afterEach(() => editor.destroy());

  function type(text: string) {
    for (const char of text) {
      const { from, to } = editor.state.selection;
      const handled = editor.view.someProp("handleTextInput", (f) => f(editor.view, from, to, char, () => editor.state.tr));
      if (!handled) editor.view.dispatch(editor.state.tr.insertText(char));
    }
  }

  function start() {
    editor = new Editor({ extensions: [StarterKit, PunctuationAid] });
    editor.commands.setPunctuationAid({ enabled: true, lang: "tr" });
  }

  test("corrects as the writer types, and Backspace takes a correction back", () => {
    start();
    type("iyi ,güzel.  oldu");
    expect(editor.getText()).toBe("İyi, güzel. Oldu");
    editor.commands.clearContent();
    type("i");
    editor.view.someProp("handleKeyDown", (f) => f(editor.view, new KeyboardEvent("keydown", { key: "Backspace" })));
    expect(editor.getText()).toBe("i");
  });

  test("leaves the lines of a poem as they are", () => {
    editor = new Editor({ extensions: [StarterKit, PoemBlock, PunctuationAid] });
    editor.commands.setPunctuationAid({ enabled: true, lang: "tr" });
    editor.commands.insertPoem({ form: null });
    type("gel ");
    expect(editor.getText().trim()).toBe("gel");
  });

  test("does nothing when switched off", () => {
    start();
    editor.commands.setPunctuationAid({ enabled: false, lang: "tr" });
    type("iyi ,");
    expect(editor.getText()).toBe("iyi ,");
  });
});
