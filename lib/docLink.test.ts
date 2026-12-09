// @vitest-environment node
import { describe, expect, test } from "vitest";
import { Schema } from "@tiptap/pm/model";
import { EditorState, NodeSelection } from "@tiptap/pm/state";
import { hrefOfEntity, originFor, rememberOrigin, removesChip, targetOfEntity, targetOfLink } from "@/lib/docLink";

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

const items = [
  { _id: "docaaaa1", entityId: null },
  { _id: "itemselin1", entityId: "entselin1" },
];

describe("where a link leads", () => {
  test("a document chip leads to its document, unless it was deleted", () => {
    expect(targetOfLink("#doc-docaaaa1", items)).toEqual({ type: "item", id: "docaaaa1" });
    expect(targetOfLink("#doc-gone0001", items)).toBeNull();
    expect(targetOfLink("https://example.com", items)).toBeNull();
  });

  test("an entity with a document in the project leads to that document", () => {
    expect(targetOfLink("#entity-entselin1", items)).toEqual({ type: "item", id: "itemselin1" });
    expect(targetOfEntity("entselin1", items)).toEqual({ type: "item", id: "itemselin1" });
  });

  test("an entity without one leads to the entity itself", () => {
    expect(targetOfLink("#entity-entbora1", items)).toEqual({ type: "entity", id: "entbora1" });
    expect(targetOfEntity("entbora1", items)).toEqual({ type: "entity", id: "entbora1" });
  });

  test("a mention is addressed to the document when there is one", () => {
    expect(hrefOfEntity("entselin1", items)).toBe("#doc-itemselin1");
    expect(hrefOfEntity("entbora1", items)).toBe("#entity-entbora1");
  });
});

describe("the way back", () => {
  test("is offered only on the page the reader was taken to", () => {
    rememberOrigin({ from: "docaaaa1", title: "Giriş", to: "itemselin1" });
    expect(originFor("itemselin1")).toEqual({ from: "docaaaa1", title: "Giriş", to: "itemselin1" });
    expect(originFor("itemother1")).toBeNull();
    rememberOrigin(null);
    expect(originFor("itemselin1")).toBeNull();
  });
});
