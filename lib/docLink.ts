import { Node, mergeAttributes } from "@tiptap/react";
import { Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";

// A link from one project document to another, drawn as a chip inside the
// text. Its address is kept as `#doc-<id>` (the server reads those to build the
// backlinks). The chip can't be deleted by typing — Backspace only selects it —
// it goes with a click on its ×.

// What each document is called now, so a renamed one shows its new name in every
// chip, and one that was deleted shows as gone. Filled by the project page.
type Listener = () => void;
let titles: ReadonlyMap<string, string> | null = null;
const listeners = new Set<Listener>();

export function setDocTitles(next: ReadonlyMap<string, string> | null) {
  titles = next;
  for (const listener of listeners) listener();
}

export const docIdOf = (href: string) => (href.startsWith("#doc-") ? href.slice(5) : "");

// Whether a transaction would take a chip out of the text (undo and the × excepted).
export function removesChip(tr: Transaction): boolean {
  if (!tr.docChanged || tr.getMeta("docLinkRemove") || tr.getMeta("history$")) return false;
  for (let i = 0; i < tr.steps.length; i++) {
    let hit = false;
    tr.steps[i].getMap().forEach((from, to) => {
      if (from === to) return;
      tr.docs[i].nodesBetween(from, to, (node) => {
        if (node.type.name === "docLink") hit = true;
        return !hit;
      });
    });
    if (hit) return true;
  }
  return false;
}

export const docLinkKey = new PluginKey("docLink");

export const DocLink = Node.create({
  name: "docLink",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return {
      href: { default: "", parseHTML: (element) => element.getAttribute("data-doc-link") ?? "" },
      title: { default: "", parseHTML: (element) => element.getAttribute("data-title") ?? "" },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-doc-link]" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, { class: "doc-link", "data-doc-link": node.attrs.href, "data-title": node.attrs.title }), node.attrs.title];
  },

  // Plain text (word counts, copying) gets nothing from a chip.
  renderText() {
    return "";
  },

  addNodeView() {
    return ({ node, editor }) => {
      const dom = document.createElement("span");
      dom.contentEditable = "false";
      const label = document.createElement("span");
      label.className = "doc-link-title";
      dom.appendChild(label);
      if (editor.isEditable) {
        const remove = document.createElement("span");
        remove.className = "doc-link-x";
        remove.setAttribute("data-doc-link-x", "");
        remove.setAttribute("role", "button");
        remove.textContent = "×";
        dom.appendChild(remove);
      }
      let href = node.attrs.href as string;
      let saved = node.attrs.title as string;
      const paint = () => {
        const id = docIdOf(href);
        const current = titles?.get(id);
        label.textContent = current ?? saved;
        dom.className = `doc-link${titles && !titles.has(id) ? " doc-link-gone" : ""}`;
        dom.setAttribute("data-doc-link", href);
        remove?.setAttribute("aria-label", "×");
      };
      const remove = dom.querySelector<HTMLElement>("[data-doc-link-x]");
      paint();
      listeners.add(paint);
      return {
        dom,
        update(next) {
          if (next.type.name !== "docLink") return false;
          href = next.attrs.href;
          saved = next.attrs.title;
          paint();
          return true;
        },
        stopEvent: () => false,
        ignoreMutation: () => true,
        destroy() {
          listeners.delete(paint);
        },
      };
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: docLinkKey,
        // Typing, deleting, cutting and pasting over a chip never remove it; undo does, as it is
        // taking back what was done, and so does the click on its ×.
        filterTransaction: (tr) => !removesChip(tr),
        props: {
          handleDOMEvents: {
            mousedown(view, event) {
              const target = event.target as HTMLElement | null;
              const x = target?.closest?.("[data-doc-link-x]");
              if (!x || !view.editable) return false;
              const chip = x.closest("[data-doc-link]");
              if (!chip) return false;
              event.preventDefault();
              let pos = view.posAtDOM(chip, 0);
              if (view.state.doc.nodeAt(pos)?.type.name !== "docLink") pos -= 1;
              if (view.state.doc.nodeAt(pos)?.type.name === "docLink") {
                view.dispatch(view.state.tr.delete(pos, pos + 1).setMeta("docLinkRemove", true));
              }
              return true;
            },
          },
        },
      }),
    ];
  },
});
