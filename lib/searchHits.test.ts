import { describe, expect, test } from "vitest";
import { pickTop, toHits, type SearchHit } from "./searchHits";

const hit = (group: SearchHit["group"], id: string): SearchHit => ({ group, id, href: "/", title: id, label: null, note: null });

describe("pickTop", () => {
  test("takes one of each kind in turn, then keeps group order", () => {
    const hits = [
      hit("user", "u1"), hit("user", "u2"), hit("user", "u3"), hit("user", "u4"),
      hit("book", "b1"), hit("book", "b2"),
      hit("entity", "e1"),
    ];
    expect(pickTop(hits, 5).map((h) => h.id)).toEqual(["u1", "u2", "b1", "b2", "e1"]);
  });

  test("returns everything when there are fewer than the room", () => {
    expect(pickTop([hit("book", "b1")], 5).map((h) => h.id)).toEqual(["b1"]);
    expect(pickTop([], 5)).toEqual([]);
  });
});

describe("toHits", () => {
  test("lists people, writings, worlds and entries with their own links", () => {
    const hits = toHits({
      users: [{ _id: "u" as never, username: "ada", avatarStorageId: null }],
      books: [{ _id: "b" as never, title: "Kitap", kind: "book", visibility: "private", mine: true, author: "ada" }],
      worlds: [{ _id: "w" as never, title: "Dünya" }],
      entities: [{ _id: "e" as never, name: "Ay", kind: "character" }],
    });
    expect(hits.map((h) => h.href)).toEqual(["/profile/u", "/book/b", "/worlds/w", "/world/e"]);
    expect(hits[1].locked).toBe(true);
    expect(hits[1].note).toBeNull();
  });

  test("text rows link to the chapter, or to the project with the document open, and carry their snippet", () => {
    const snippet = [{ text: "fener", hit: true }];
    const hits = toHits(
      { users: [], books: [], worlds: [], entities: [] },
      [
        { kind: "chapter", chapterId: "c" as never, bookId: "b" as never, bookTitle: "Kitap", chapterTitle: "Liman", snippet, mine: false, adult: false },
        { kind: "doc", projectItemId: "d" as never, bookId: "p" as never, bookTitle: "Proje", chapterTitle: "Not", snippet: [], mine: true, adult: true },
      ],
    );
    expect(hits.map((h) => [h.group, h.href, h.title, h.note])).toEqual([
      ["text", "/book/b/chapter/c", "Liman", "Kitap"],
      ["text", "/book/p?doc=d", "Not", "Proje"],
    ]);
    expect(hits[0].snippet).toBe(snippet);
    expect(hits[1]).toMatchObject({ snippet: [], adult: true });
  });
});
