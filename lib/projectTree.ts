import type { ProjectRecord } from "@/convex/projectStyle";

// The shape of a project's folders and documents on the screen: who is in
// which folder, what is showing, and where a dragged item would land.

export type TreeItem = {
  _id: string;
  parentId: string | null;
  type: "folder" | "doc";
  title: string;
  order: number;
  words: number;
  // How the writer dressed it up (see convex/projectStyle.ts).
  color?: string | null;
  icon?: string | null;
  preset?: string | null;
  // What a document is when it is a real record (a character, an event…)
  // rather than text.
  record?: ProjectRecord | null;
  // The entity of the writing's world it stands for, when it is one.
  entityId?: string | null;
};

export type Row = { item: TreeItem; depth: number };

export function childrenMap(items: TreeItem[]): Map<string | null, TreeItem[]> {
  const map = new Map<string | null, TreeItem[]>();
  for (const item of [...items].sort((a, b) => a.order - b.order)) {
    const list = map.get(item.parentId) ?? [];
    list.push(item);
    map.set(item.parentId, list);
  }
  return map;
}

// The rows on show, top to bottom: folders in `collapsed` hide what is inside.
export function visibleRows(items: TreeItem[], collapsed: ReadonlySet<string>): Row[] {
  const children = childrenMap(items);
  const rows: Row[] = [];
  const walk = (parentId: string | null, depth: number) => {
    for (const item of children.get(parentId) ?? []) {
      rows.push({ item, depth });
      if (item.type === "folder" && !collapsed.has(item._id)) walk(item._id, depth + 1);
    }
  };
  walk(null, 0);
  return rows;
}

// "Karakterler / Ada": where a document sits.
export function pathOf(items: TreeItem[], id: string): string {
  const byId = new Map(items.map((item) => [item._id, item]));
  const names: string[] = [];
  // `steps` stops a corrupt parent loop from spinning forever.
  let steps = 0;
  for (let at = byId.get(id)?.parentId ?? null; at && steps++ < items.length; at = byId.get(at)?.parentId ?? null) {
    names.unshift(byId.get(at)?.title ?? "");
  }
  return names.join(" / ");
}

// Whether `id` is `ancestorId` or lies somewhere inside it.
export function isInside(items: TreeItem[], ancestorId: string, id: string | null): boolean {
  const byId = new Map(items.map((item) => [item._id, item]));
  let steps = 0;
  for (let at = id; at && steps++ <= items.length; at = byId.get(at)?.parentId ?? null) {
    if (at === ancestorId) return true;
  }
  return false;
}

export type Zone = "before" | "after" | "into";

// Which part of a row the pointer is over: a folder can also be dropped into.
export function zoneOf(offset: number, height: number, isFolder: boolean): Zone {
  const ratio = height > 0 ? offset / height : 0.5;
  if (isFolder) return ratio < 0.25 ? "before" : ratio > 0.75 ? "after" : "into";
  return ratio < 0.5 ? "before" : "after";
}

export type Landing = { parentId: string | null; beforeId?: string };

// Where an item lands when dropped on `target` in `zone`, or null if that is
// not allowed (onto itself, or into its own folder).
export function landing(items: TreeItem[], dragId: string, target: TreeItem, zone: Zone): Landing | null {
  if (dragId === target._id) return null;
  if (zone === "into") {
    if (target.type !== "folder" || isInside(items, dragId, target._id)) return null;
    return { parentId: target._id };
  }
  if (isInside(items, dragId, target.parentId)) return null;
  if (zone === "before") return { parentId: target.parentId, beforeId: target._id };
  // After a row means before the next one that isn't the item itself.
  const siblings = (childrenMap(items).get(target.parentId) ?? []).filter((item) => item._id !== dragId);
  const next = siblings[siblings.findIndex((item) => item._id === target._id) + 1];
  return { parentId: target.parentId, beforeId: next?._id };
}
