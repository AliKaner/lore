import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { act, screen } from "@testing-library/react";
import { Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import DocLinkMenu, { type DocRef } from "@/components/DocLinkMenu";
import { renderApp } from "@/components/testing/render";
import { DocLink } from "@/lib/docLink";

const docs: DocRef[] = [
  { id: "d1", title: "Harita notları" },
  { id: "d2", title: "Hikâye planı" },
];
const mentions: DocRef[] = [{ id: "e1", title: "Aras Kader", href: "/world/e1" }];

let editor: Editor;
beforeEach(() => {
  // jsdom has no layout; the menu only needs somewhere to put itself.
  Range.prototype.getClientRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] }) as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect(10, 10, 0, 16);
  document.elementFromPoint = () => null;
  editor = new Editor({ element: document.body.appendChild(document.createElement("div")), extensions: [StarterKit, DocLink], content: "<p></p>" });
});
afterEach(() => editor.destroy());

function type(text: string) {
  act(() => {
    editor.commands.focus("end");
    editor.commands.insertContent(text);
  });
}

describe("DocLinkMenu", () => {
  test("is not shown while ordinary text is typed", () => {
    renderApp(<DocLinkMenu editor={editor} docs={docs} />);
    type("merhaba dünya");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  test("'[[' lists the project's documents, and the text after it narrows them", () => {
    renderApp(<DocLinkMenu editor={editor} docs={docs} />);
    type("[[");
    expect(screen.getByRole("listbox", { name: "Belgeye bağla" })).toBeInTheDocument();
    expect(screen.getAllByRole("option")).toHaveLength(2);
    type("harita");
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Harita notları"]);
  });

  test("no match says so; no documents at all says there is nothing to link", () => {
    const view = renderApp(<DocLinkMenu editor={editor} docs={docs} />);
    type("[[zzz");
    expect(screen.getByText("Eşleşen belge yok.")).toBeInTheDocument();
    view.unmount();
    renderApp(<DocLinkMenu editor={editor} docs={[]} />);
    type("");
    expect(screen.getByText("Bağlanacak başka belge yok.")).toBeInTheDocument();
  });

  test("Enter puts the highlighted document in as a link chip, replacing what was typed", () => {
    renderApp(<DocLinkMenu editor={editor} docs={docs} />);
    type("[[hi");
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
    const json = editor.getJSON();
    const nodes = json.content?.[0].content ?? [];
    expect(nodes[0]).toMatchObject({ type: "docLink", attrs: { href: "#doc-d2", title: "Hikâye planı" } });
    expect(editor.getText()).not.toContain("[[");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  test("arrow keys move the highlight, wrapping around", () => {
    renderApp(<DocLinkMenu editor={editor} docs={docs} />);
    type("[[");
    const selected = () => screen.getAllByRole("option").findIndex((option) => option.getAttribute("aria-selected") === "true");
    expect(selected()).toBe(0);
    act(() => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true })));
    expect(selected()).toBe(1);
    act(() => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true })));
    expect(selected()).toBe(0);
  });

  test("Escape dismisses it for this trigger and typing on does not bring it back", () => {
    renderApp(<DocLinkMenu editor={editor} docs={docs} />);
    type("[[h");
    act(() => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    type("a");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  test("'@' offers the world's entries and links to the entry's own address", () => {
    renderApp(<DocLinkMenu editor={editor} docs={docs} mentions={mentions} />);
    type("Babası @ara");
    expect(screen.getByRole("listbox", { name: "Kayda bağla" })).toBeInTheDocument();
    act(() => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true })));
    const chip = editor.getJSON().content?.[0].content?.find((node) => node.type === "docLink") as { attrs?: Record<string, unknown> } | undefined;
    expect(chip?.attrs).toMatchObject({ href: "/world/e1", title: "Aras Kader" });
  });

  test("an '@' with nothing to offer is just a character", () => {
    renderApp(<DocLinkMenu editor={editor} docs={docs} mentions={mentions} />);
    type("e-posta @zzz");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  test("never opens in a read-only editor", () => {
    renderApp(<DocLinkMenu editor={editor} docs={docs} />);
    editor.setEditable(false);
    type("[[");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
});
