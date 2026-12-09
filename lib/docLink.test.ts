// @vitest-environment node
import { describe, expect, test } from "vitest";
import { Schema } from "@tiptap/pm/model";
import { EditorState, NodeSelection, type Plugin } from "@tiptap/pm/state";
import { DocLink, docIdOf, entityIdOf, hrefOfEntity, originFor, rememberOrigin, removesChip, targetOfEntity, targetOfLink } from "@/lib/docLink";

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

describe("addresses", () => {
  test.each([
    ["#doc-abc12345", "abc12345", ""],
    ["#entity-xyz98765", "", "xyz98765"],
    ["#doc-", "", ""],
    ["#entity-", "", ""],
    ["", "", ""],
    ["#doc", "", ""],
    ["doc-abc", "", ""],
    [" #doc-abc", "", ""],
    ["#DOC-abc", "", ""],
    ["https://example.com/#doc-abc", "", ""],
    ["#doc-#entity-x", "#entity-x", ""],
  ])("%j → document %j, entity %j", (href, doc, entity) => {
    expect(docIdOf(href)).toBe(doc);
    expect(entityIdOf(href)).toBe(entity);
  });

  test("a document address never reads as an entity one and the other way round", () => {
    for (const id of ["abc12345", "İğ", "a#b", "😀"]) {
      expect(entityIdOf(`#doc-${id}`)).toBe("");
      expect(docIdOf(`#entity-${id}`)).toBe("");
      expect(docIdOf(`#doc-${id}`)).toBe(id);
      expect(entityIdOf(`#entity-${id}`)).toBe(id);
    }
  });
});

describe("where a link leads: edge cases", () => {
  test("empty ids and foreign hrefs lead nowhere", () => {
    for (const href of ["#doc-", "#entity-", "", "#", "#other-1", "mailto:a@b.c"]) expect(targetOfLink(href, items), href).toBeNull();
  });

  test("with no items a document link is gone and an entity link still leads to the entity", () => {
    expect(targetOfLink("#doc-docaaaa1", [])).toBeNull();
    expect(targetOfLink("#entity-entx0001", [])).toEqual({ type: "entity", id: "entx0001" });
    expect(targetOfEntity("entx0001", [])).toEqual({ type: "entity", id: "entx0001" });
  });

  test("a document's own id is not mistaken for an entity id, and an entity id is not a document id", () => {
    expect(targetOfLink("#doc-entselin1", items)).toBeNull();
    expect(targetOfLink("#entity-itemselin1", items)).toEqual({ type: "entity", id: "itemselin1" });
  });

  test("when several documents show one entity, the first one in the list opens", () => {
    const twice = [{ _id: "first001", entityId: "e1" }, { _id: "second01", entityId: "e1" }];
    expect(targetOfEntity("e1", twice)).toEqual({ type: "item", id: "first001" });
    expect(hrefOfEntity("e1", twice)).toBe("#doc-first001");
  });

  test("items without an entity never match an empty entity id by accident", () => {
    expect(targetOfEntity("", [{ _id: "d1", entityId: null }, { _id: "d2" }])).toEqual({ type: "entity", id: "" });
  });

  test("a mention's address leads back to where it was meant to, for every item", () => {
    for (const item of items) {
      const entity = item.entityId ?? "entnone01";
      expect(targetOfLink(hrefOfEntity(entity, items), items)).toEqual(targetOfEntity(entity, items));
    }
  });
});

describe("the way back: replacing", () => {
  test("a newer origin replaces the older one", () => {
    rememberOrigin({ from: "a", title: "A", to: "x" });
    rememberOrigin({ from: "b", title: "B", to: "y" });
    expect(originFor("x")).toBeNull();
    expect(originFor("y")?.from).toBe("b");
    rememberOrigin(null);
  });
});

describe("chip removal: more transactions", () => {
  test("a transaction that changes nothing never counts", () => {
    const s = state();
    expect(removesChip(s.tr)).toBe(false);
    expect(removesChip(s.tr.setSelection(NodeSelection.create(s.doc, 5)))).toBe(false);
  });

  test("inserting right next to the chip, or replacing its neighbours' text, keeps it", () => {
    const s = state();
    expect(removesChip(s.tr.insertText("x", 5))).toBe(false);
    expect(removesChip(s.tr.insertText("x", 6))).toBe(false);
    expect(removesChip(s.tr.replaceWith(1, 5, schema.text("Bora")))).toBe(false);
  });

  test("deleting a range that only partly overlaps the chip still removes it", () => {
    const s = state();
    expect(removesChip(s.tr.delete(4, 6))).toBe(true);
    expect(removesChip(s.tr.delete(5, 8))).toBe(true);
    expect(removesChip(s.tr.delete(1, 9))).toBe(true);
  });

  test("a later step of a multi-step transaction is checked too, against the document it sees", () => {
    const s = state();
    const tr = s.tr.insertText("xx", 1).delete(7, 8); // the chip moved to 7
    expect(tr.steps).toHaveLength(2);
    expect(removesChip(tr)).toBe(true);
    const harmless = s.tr.insertText("xx", 1).delete(1, 3);
    expect(removesChip(harmless)).toBe(false);
  });

  test("the × and undo may take it even when other text goes with it", () => {
    const s = state();
    expect(removesChip(s.tr.delete(1, 9).setMeta("docLinkRemove", true))).toBe(false);
    expect(removesChip(s.tr.delete(1, 9).setMeta("history$", { redo: true }))).toBe(false);
  });

  test("a document without chips is never refused", () => {
    const bare = EditorState.create({ doc: schema.nodes.doc.create(null, [schema.nodes.paragraph.create(null, [schema.text("düz metin İğ")])]) });
    expect(removesChip(bare.tr.delete(1, 13))).toBe(false);
  });
});

describe("the DocLink node", () => {
  const plugins = (DocLink.config.addProseMirrorPlugins as unknown as () => Plugin[]).call({});
  const filtered = () => EditorState.create({ doc: state().doc, plugins });

  test("the editor's plugin drops a transaction that would delete the chip, and lets the rest through", () => {
    const s = filtered();
    const refused = s.applyTransaction(s.tr.delete(5, 6));
    expect(refused.transactions).toHaveLength(0);
    expect(refused.state.doc.eq(s.doc)).toBe(true);

    const typed = s.applyTransaction(s.tr.insertText("Hey ", 1));
    expect(typed.transactions).toHaveLength(1);
    expect(typed.state.doc.textContent.startsWith("Hey Ada")).toBe(true);

    const removedByX = s.applyTransaction(s.tr.delete(5, 6).setMeta("docLinkRemove", true));
    expect(removedByX.state.doc.textContent).toBe("Ada  ve");
  });

  test("a chip is kept as plain text for word counts and copying", () => {
    const renderText = DocLink.config.renderText as unknown as () => string;
    expect(renderText()).toBe("");
  });

  test("its address and title are read from the data attributes, defaulting to empty", () => {
    const attributes = (DocLink.config.addAttributes as unknown as () => Record<string, { parseHTML: (el: { getAttribute: (n: string) => string | null }) => string }>).call({});
    const element = (values: Record<string, string>) => ({ getAttribute: (name: string) => values[name] ?? null });
    expect(attributes.href.parseHTML(element({ "data-doc-link": "#doc-abc1234", "data-title": "Bora" }))).toBe("#doc-abc1234");
    expect(attributes.title.parseHTML(element({ "data-doc-link": "#doc-abc1234", "data-title": "Bora" }))).toBe("Bora");
    expect(attributes.href.parseHTML(element({}))).toBe("");
    expect(attributes.title.parseHTML(element({}))).toBe("");
  });

  test("it serialises to a span carrying the address and the title as its text", () => {
    const render = DocLink.config.renderHTML as unknown as (p: { node: { attrs: Record<string, string> }; HTMLAttributes: Record<string, string> }) => unknown[];
    const [tag, attrs, text] = render({ node: { attrs: { href: "#entity-e1", title: "Selin" } }, HTMLAttributes: {} }) as [string, Record<string, string>, string];
    expect(tag).toBe("span");
    expect(attrs["data-doc-link"]).toBe("#entity-e1");
    expect(attrs["data-title"]).toBe("Selin");
    expect(text).toBe("Selin");
  });
});
