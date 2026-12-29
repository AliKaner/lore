// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { Editor } from "@tiptap/react";
import SelectionMenu from "@/components/SelectionMenu";
import { textKit } from "@/lib/textBlocks";
import { HeldSelection } from "@/lib/editorExtensions";
import { renderApp } from "@/components/testing/render";

let editor: Editor;
afterEach(() => {
  cleanup();
  editor.destroy();
  localStorage.clear();
});

function open(content: string, pos: number) {
  const element = document.body.appendChild(document.createElement("div"));
  editor = new Editor({ element, extensions: [...textKit(), HeldSelection], content });
  vi.spyOn(editor.view, "posAtCoords").mockReturnValue({ pos, inside: -1 });
  renderApp(<SelectionMenu editor={editor} names={[]} />);
  fireEvent.contextMenu(editor.view.dom);
}

test("a right-click on an empty line places the chosen scene break there", async () => {
  open("<p>Anladım efendim.</p><p></p>", 19);
  fireEvent.click(await screen.findByRole("button", { name: /sahne ayracı ekle/iu }));
  fireEvent.click(screen.getByRole("button", { name: "⁂" }));
  expect(editor.getJSON().content?.map((n) => [n.type, n.attrs?.mark])).toEqual([["paragraph", undefined], ["horizontalRule", "⁂"], ["paragraph", undefined]]);
});

test("a subheading keeps the look chosen for it", async () => {
  open("<p></p>", 1);
  fireEvent.click(await screen.findByRole("button", { name: /ara başlık/iu }));
  fireEvent.click(screen.getByRole("button", { name: "Ortada" }));
  expect(editor.getHTML()).toContain('<h2 data-look="center">');
});
