import type { Node as PMNode } from "@tiptap/pm/model";

const WORD_CHAR = /[\p{L}\p{M}\p{N}]/u;

// Every place a word or phrase stands in the text, written exactly so. It has
// to start a word; with `suffixed` it may run on ("Verm" in "Vermden"),
// otherwise it has to end one too.
export function findAll(doc: PMNode, query: string, suffixed = false) {
  const found: { from: number; to: number }[] = [];
  if (!query) return found;
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    // One character per document position, so an index is a position.
    let text = "";
    node.forEach((child) => {
      text += child.isText ? (child.text ?? "") : "￼".repeat(child.nodeSize);
    });
    for (let at = text.indexOf(query); at !== -1; at = text.indexOf(query, at + 1)) {
      const before = text[at - 1];
      const after = text[at + query.length];
      if (before && WORD_CHAR.test(before)) continue;
      if (!suffixed && after && WORD_CHAR.test(after)) continue;
      const from = pos + 1 + at;
      if (found.length && from < found[found.length - 1].to) continue;
      found.push({ from, to: from + query.length });
    }
    return false;
  });
  return found;
}
