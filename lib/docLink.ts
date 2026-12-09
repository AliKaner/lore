import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Node, mergeAttributes } from "@tiptap/react";
import { Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import { recordIcon } from "@/components/ProjectIcon";
import type { ProjectRecord } from "@/convex/projectStyle";

// A link from one project document to another, drawn as a chip inside the
// text. Its address is kept as `#doc-<id>` (the server reads those to build the
// backlinks), or `#entity-<id>` for a character, place… of the world that has no
// document of its own in the project. The chip can't be deleted by typing —
// Backspace only selects it — it goes with a click on its ×.

// What each document is called now, so a renamed one shows its new name in every
// chip, and one that was deleted shows as gone. Filled by the project page.
type Listener = () => void;
let titles: ReadonlyMap<string, string> | null = null;
const listeners = new Set<Listener>();

export function setDocTitles(next: ReadonlyMap<string, string> | null) {
  titles = next;
  for (const listener of listeners) listener();
}

// What a chip stands for, by its address: the kind drawn as its icon and, for an
// entity, its current name. Filled by the document pane.
export type ChipInfo = { kind?: ProjectRecord; title?: string };
let chipInfo: ReadonlyMap<string, ChipInfo> | null = null;

export function setChipInfo(next: ReadonlyMap<string, ChipInfo> | null) {
  chipInfo = next;
  for (const listener of listeners) listener();
}

export const docIdOf = (href: string) => (href.startsWith("#doc-") ? href.slice(5) : "");
export const entityIdOf = (href: string) => (href.startsWith("#entity-") ? href.slice(8) : "");

// Where a link or a highlighted name leads: a document of the project, or an
// entity of the world that has none (it opens in the world panel).
export type LinkTarget = { type: "item"; id: string } | { type: "entity"; id: string };
type Placed = { _id: string; entityId?: string | null };

// An entity with a document in the project opens that document.
export function targetOfEntity(entityId: string, items: readonly Placed[]): LinkTarget {
  const item = items.find((candidate) => candidate.entityId === entityId);
  return item ? { type: "item", id: item._id } : { type: "entity", id: entityId };
}

// Null when the document the link points to is gone.
export function targetOfLink(href: string, items: readonly Placed[]): LinkTarget | null {
  const docId = docIdOf(href);
  if (docId) return items.some((item) => item._id === docId) ? { type: "item", id: docId } : null;
  const entityId = entityIdOf(href);
  return entityId ? targetOfEntity(entityId, items) : null;
}

// The address a mention of an entity gets: its document when it has one (so the
// backlinks and the map see it), else the entity itself.
export function hrefOfEntity(entityId: string, items: readonly Placed[]): string {
  const target = targetOfEntity(entityId, items);
  return target.type === "item" ? `#doc-${target.id}` : `#entity-${entityId}`;
}

// Where the reader came from when a link took them to a record, so that
// record's page can offer the way back.
type Origin = { from: string; title: string; to: string };
let origin: Origin | null = null;

export function rememberOrigin(next: Origin | null) {
  origin = next;
}

export const originFor = (to: string): Origin | null => (origin?.to === to ? origin : null);

const iconMarkup = new Map<ProjectRecord, string>();
function kindIcon(kind: ProjectRecord): string {
  let markup = iconMarkup.get(kind);
  if (markup === undefined) {
    markup = renderToStaticMarkup(createElement(recordIcon(kind), { size: "1em", "aria-hidden": true }));
    iconMarkup.set(kind, markup);
  }
  return markup;
}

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
      // A link you can tab to and open with Enter (the pane handles both).
      dom.tabIndex = 0;
      dom.setAttribute("role", "link");
      const icon = document.createElement("span");
      icon.className = "doc-link-icon";
      icon.setAttribute("aria-hidden", "true");
      const label = document.createElement("span");
      label.className = "doc-link-title";
      dom.append(icon, label);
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
        const info = chipInfo?.get(href);
        label.textContent = (id ? titles?.get(id) : info?.title) ?? saved;
        dom.className = `doc-link${id && titles && !titles.has(id) ? " doc-link-gone" : ""}`;
        dom.setAttribute("data-doc-link", href);
        icon.innerHTML = info?.kind ? kindIcon(info.kind) : "";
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
