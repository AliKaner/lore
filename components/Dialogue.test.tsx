// @vitest-environment jsdom
import { afterEach, expect, test } from "vitest";
import { Editor } from "@tiptap/core";
import { ReadingAids } from "@/lib/editorExtensions";
import { textKit } from "@/lib/textBlocks";

let editor: Editor;
afterEach(() => editor.destroy());

const lines = () => [...editor.view.dom.querySelectorAll("p.dialogue")].map((p) => p.textContent);

test("a paragraph that opens with a character's name and a colon is dialogue", () => {
  editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [...textKit(), ReadingAids],
    content:
      '<p>Sir Vern: "Ne, ne dövmesi var?"</p><p>Selin : Gitme.</p><p>Liman: sisli.</p><p>Sonra Selin: dedi.</p><p>Vern geldi.</p>',
  });
  editor.commands.setReadingAids({
    bionic: false,
    names: [
      { name: "Sir Vern", kind: "character" },
      { name: "Selin Aras", kind: "character" },
      { name: "Liman", kind: "place" },
    ],
  });
  expect(lines()).toEqual(['Sir Vern: "Ne, ne dövmesi var?"', "Selin : Gitme."]);
  const speaker = [...editor.view.dom.querySelector("p.dialogue")!.querySelectorAll(".dialogue-speaker")];
  expect(speaker.map((s) => s.textContent).join("")).toBe("Sir Vern:");

  // It follows the text as it is typed: no colon, no dialogue.
  editor.commands.deleteRange({ from: 9, to: 10 });
  expect(lines()).toEqual(["Selin : Gitme."]);
  editor.commands.insertContentAt(9, ":");
  expect(lines()).toHaveLength(2);
});

test("when the paragraph carries on after the quote, only what is said is marked", () => {
  editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [...textKit(), ReadingAids],
    content: '<p>Gelio: "Anlamak güç." Dedi Gelio. Sonra sustu.</p><p>Gelio: “Gidelim.”</p>',
  });
  editor.commands.setReadingAids({ bionic: false, names: [{ name: "Gelio", kind: "character" }] });
  const said = [...editor.view.dom.querySelectorAll(".dialogue-speech")].map((s) => s.textContent).join("");
  expect(said).toBe('Gelio: "Anlamak güç."');
  expect(lines()).toEqual(["Gelio: “Gidelim.”"]);
});
