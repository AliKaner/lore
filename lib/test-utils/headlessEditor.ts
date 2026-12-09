import { Editor, type AnyExtension, type Content, type JSONContent } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Paragraph from "@tiptap/extension-paragraph";
import Text from "@tiptap/extension-text";
import HardBreak from "@tiptap/extension-hard-break";
import Heading from "@tiptap/extension-heading";
import Code from "@tiptap/extension-code";

// A real tiptap editor on a detached element, for jsdom tests of extensions.
// Tests assert on editor state, plugin state and decoration sets.
const editors: Editor[] = [];

export function makeEditor(extensions: AnyExtension[], content?: Content): Editor {
  const editor = new Editor({
    element: document.createElement("div"),
    extensions: [Document, Paragraph, Text, HardBreak, Heading, Code, ...extensions],
    content,
  });
  editors.push(editor);
  return editor;
}

export function destroyEditors() {
  for (const editor of editors.splice(0)) editor.destroy();
}

export const doc = (...blocks: unknown[]): JSONContent => ({ type: "doc", content: blocks as JSONContent[] });
export const p = (...inline: unknown[]): JSONContent => ({ type: "paragraph", content: inline as JSONContent[] });
export const t = (text: string, marks?: { type: string; attrs?: object }[]) => ({ type: "text", text, ...(marks ? { marks } : {}) });
export const hb = () => ({ type: "hardBreak" });

// Document position at the end of `needle` (first occurrence) in the doc's text.
export function posAfter(editor: Editor, needle: string): number {
  let found = -1;
  editor.state.doc.descendants((node, pos) => {
    if (found >= 0 || !node.isText) return;
    const i = node.text!.indexOf(needle);
    if (i >= 0) found = pos + i + needle.length;
  });
  if (found < 0) throw new Error(`"${needle}" not in doc`);
  return found;
}

export function keydown(editor: Editor, key: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  const handled = editor.view.someProp("handleKeyDown", (f) => f(editor.view, event));
  return { handled: Boolean(handled), event };
}
