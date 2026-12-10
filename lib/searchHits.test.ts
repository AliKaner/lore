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
      books: [{ _id: "b" as never, title: "Kitap", kind: "book", visibility: "private", mine: true, adult: false, smut: false, author: "ada" }],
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
        { kind: "chapter", chapterId: "c" as never, bookId: "b" as never, bookTitle: "Kitap", chapterTitle: "Liman", snippet, mine: false, adult: false, smut: false },
        { kind: "doc", projectItemId: "d" as never, bookId: "p" as never, bookTitle: "Proje", chapterTitle: "Not", snippet: [], mine: true, adult: true, smut: false },
      ],
    );
    expect(hits.map((h) => [h.group, h.href, h.title, h.note])).toEqual([
      ["text", "/book/b/chapter/c", "Liman", "Kitap"],
      ["text", "/book/p?doc=d", "Not", "Proje"],
    ]);
    expect(hits[0].snippet).toBe(snippet);
    expect(hits[1]).toMatchObject({ snippet: [], adult: true });
  });

  test("a +18 or smut writing's markers ride along on its row and on its text rows", () => {
    const hits = toHits(
      { users: [], books: [{ _id: "b" as never, title: "K", kind: "book", visibility: "public", mine: false, adult: true, smut: true, author: "ada" }], worlds: [], entities: [] },
      [{ kind: "chapter", chapterId: "c" as never, bookId: "b" as never, bookTitle: "K", chapterTitle: "L", snippet: [], mine: false, adult: true, smut: true }],
    );
    expect(hits.map((h) => [h.adult, h.smut])).toEqual([[true, true], [true, true]]);
  });
});

describe("pickTop (invariants)", () => {
  const groups: SearchHit["group"][] = ["user", "book", "text", "world", "entity"];
  // A deterministic spread of crowds: how many rows each group has.
  const crowds = [[0, 0, 0, 0, 0], [9, 0, 0, 0, 0], [1, 1, 1, 1, 1], [3, 0, 4, 0, 2], [0, 0, 0, 0, 7], [5, 5, 5, 5, 5]];
  const build = (sizes: number[]) => sizes.flatMap((n, g) => Array.from({ length: n }, (_, i) => hit(groups[g], `${groups[g]}${i}`)));

  test("never more than asked, never invents or repeats rows, keeps the original order", () => {
    for (const sizes of crowds) {
      const hits = build(sizes);
      for (const count of [0, 1, 2, 5, 100]) {
        const top = pickTop(hits, count);
        const total = sizes.reduce((a, b) => a + b, 0);
        expect(top).toHaveLength(Math.min(count, total));
        expect(new Set(top).size).toBe(top.length);
        const positions = top.map((h) => hits.indexOf(h));
        expect(positions).toEqual([...positions].sort((a, b) => a - b));
      }
    }
  });

  test("a crowd of one kind cannot push another kind out while there is room", () => {
    const top = pickTop(build([9, 1, 0, 0, 1]), 3);
    expect(top.map((h) => h.group).sort()).toEqual(["book", "entity", "user"]);
  });

  test("a count of zero or below picks nothing", () => {
    expect(pickTop(build([2, 2, 2, 2, 2]), 0)).toEqual([]);
    expect(pickTop(build([2, 2, 2, 2, 2]), -3)).toEqual([]);
  });
});

describe("toHits (rows)", () => {
  const empty = { users: [], books: [], worlds: [], entities: [] };

  test("rows come in the order people, writings, texts, worlds, entries", () => {
    const hits = toHits(
      {
        users: [{ _id: "u" as never, username: "ada", avatarStorageId: null }],
        books: [{ _id: "b" as never, title: "K", kind: "book", visibility: "public", mine: false, adult: false, smut: false, author: "ada" }],
        worlds: [{ _id: "w" as never, title: "D" }],
        entities: [{ _id: "e" as never, name: "Ay", kind: "character" }],
      },
      [{ kind: "chapter", chapterId: "c" as never, bookId: "b" as never, bookTitle: "K", chapterTitle: "L", snippet: [], mine: false, adult: false, smut: false }],
    );
    expect(hits.map((h) => h.group)).toEqual(["user", "book", "text", "world", "entity"]);
  });

  test("another writer's writing names its author; one's own does not; only private is locked", () => {
    const hits = toHits({
      ...empty,
      books: [
        { _id: "a" as never, title: "A", kind: "book", visibility: "public", mine: false, adult: false, smut: false, author: "ada" },
        { _id: "b" as never, title: "B", kind: "book", visibility: "public", mine: true, adult: false, smut: false, author: "ben" },
        { _id: "c" as never, title: "C", kind: "book", visibility: "private", mine: false, adult: false, smut: false, author: "cem" },
      ],
    });
    expect(hits.map((h) => h.note)).toEqual(["ada", null, "cem"]);
    expect(hits.map((h) => h.locked)).toEqual([false, false, true]);
  });

  test("nothing in, nothing out; the texts default to none", () => {
    expect(toHits(empty)).toEqual([]);
  });

  test("a title with Turkish and markup characters is carried through untouched", () => {
    const [hit] = toHits({ ...empty, worlds: [{ _id: "w" as never, title: "İğdır <b>&ı" }] });
    expect(hit.title).toBe("İğdır <b>&ı");
  });
});
