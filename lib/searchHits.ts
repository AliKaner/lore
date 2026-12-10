import type { SearchResults, TextHit } from "@/convex/search";
import type { SnippetPart } from "@/convex/searchText";
import { ENTITY_KINDS } from "@/convex/entityKinds";
import { KINDS } from "@/lib/writingKinds";

// The search answer as one flat list of rows the box and the page draw, in
// the order people, writings, texts, worlds, entries.

export type SearchGroup = "user" | "book" | "text" | "world" | "entity";

export type SearchHit = {
  group: SearchGroup;
  id: string;
  href: string;
  title: string;
  // t() keys for the small line under the title, and a name that is not one.
  label: string | null;
  note: string | null;
  avatarStorageId?: SearchResults["users"][number]["avatarStorageId"];
  locked?: boolean;
  // Text rows: the words around the match (empty for a +18 writing the viewer
  // did not write) and whether the writing is +18, so the row can be blurred.
  snippet?: SnippetPart[];
  // Writings and text rows: the writing's markers.
  adult?: boolean;
  smut?: boolean;
};

export const GROUP_ORDER: SearchGroup[] = ["user", "book", "text", "world", "entity"];

export function toHits(results: SearchResults, texts: TextHit[] = []): SearchHit[] {
  return [
    ...results.users.map((user): SearchHit => ({
      group: "user",
      id: user._id,
      href: `/profile/${user._id}`,
      title: user.username,
      label: null,
      note: null,
      avatarStorageId: user.avatarStorageId,
    })),
    ...results.books.map((book): SearchHit => ({
      group: "book",
      id: book._id,
      href: `/book/${book._id}`,
      title: book.title,
      label: KINDS[book.kind].label,
      note: book.mine ? null : book.author,
      locked: book.visibility === "private",
      adult: book.adult,
      smut: book.smut,
    })),
    ...texts.map((hit): SearchHit => ({
      group: "text",
      id: hit.kind === "chapter" ? hit.chapterId : hit.projectItemId,
      href: hit.kind === "chapter" ? `/book/${hit.bookId}/chapter/${hit.chapterId}` : `/book/${hit.bookId}?doc=${hit.projectItemId}`,
      title: hit.chapterTitle,
      label: null,
      note: hit.bookTitle,
      snippet: hit.snippet,
      adult: hit.adult,
      smut: hit.smut,
    })),
    ...results.worlds.map((world): SearchHit => ({
      group: "world",
      id: world._id,
      href: `/worlds/${world._id}`,
      title: world.title,
      label: null,
      note: null,
    })),
    ...results.entities.map((entity): SearchHit => ({
      group: "entity",
      id: entity._id,
      href: `/world/${entity._id}`,
      title: entity.name,
      label: ENTITY_KINDS[entity.kind].label,
      note: null,
    })),
  ];
}

// The few rows the dropdown has room for: one from each kind in turn, so a
// crowd of matching people can't push every writing out. Shown in group order.
export function pickTop(hits: SearchHit[], count: number): SearchHit[] {
  const queues = GROUP_ORDER.map((group) => hits.filter((hit) => hit.group === group));
  const picked = new Set<SearchHit>();
  for (let round = 0; picked.size < count; round++) {
    let added = false;
    for (const queue of queues) {
      if (picked.size >= count) break;
      if (round < queue.length) {
        picked.add(queue[round]);
        added = true;
      }
    }
    if (!added) break;
  }
  return hits.filter((hit) => picked.has(hit));
}
