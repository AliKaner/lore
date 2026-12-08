// @vitest-environment node
import { describe, expect, test } from "vitest";
import { Schema } from "@tiptap/pm/model";
import { EditorState, NodeSelection } from "@tiptap/pm/state";
import { removesChip } from "@/lib/docLink";

const schema = new Schema({
  nodes: {
    doc: { content: "paragraph+" },
    paragraph: { content: "inline*", group: "block" },
    text: { group: "inline" },
    docLink: { group: "inline", inline: true, atom: true, attrs: { href: { default: "" }, title: { default: "" } } },
  },
});

// "Ada " + chip + " ve": the chip sits at position 5.
function state() {
  const chip = schema.nodes.docLink.create({ href: "#doc-abc1234", title: "Bora" });
  const para = schema.nodes.paragraph.create(null, [schema.text("Ada "), chip, schema.text(" ve")]);
  return EditorState.create({ doc: schema.nodes.doc.create(null, [para]) });
}

describe("doc link chip", () => {
  test("deleting or typing over it is refused", () => {
    const s = state();
    expect(removesChip(s.tr.delete(5, 6))).toBe(true);
    expect(removesChip(s.tr.replaceWith(1, 8, schema.text("x")))).toBe(true);
    const selected = s.apply(s.tr.setSelection(NodeSelection.create(s.doc, 5)));
    expect(removesChip(selected.tr.deleteSelection())).toBe(true);
  });

  test("text around it edits freely", () => {
    const s = state();
    expect(removesChip(s.tr.insertText("Hey ", 1))).toBe(false);
    expect(removesChip(s.tr.delete(1, 4))).toBe(false);
    expect(removesChip(s.tr.delete(6, 9))).toBe(false);
  });

  test("the × and undo may take it out", () => {
    const s = state();
    expect(removesChip(s.tr.delete(5, 6).setMeta("docLinkRemove", true))).toBe(false);
    expect(removesChip(s.tr.delete(5, 6).setMeta("history$", { redo: false }))).toBe(false);
  });
});
