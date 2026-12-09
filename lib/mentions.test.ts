import { describe, expect, test } from "vitest";
import { activeMention, findMentions, parseMentions, toDisplay, toStored } from "./mentions";

const aras = { _id: "k17aras000000000", name: "Aras" };
const arasKader = { _id: "k17araskader0000", name: "Aras Kader" };
const iskele = { _id: "k17iskele0000000", name: "İskele" };
const all = [aras, arasKader, iskele];

describe("mentions", () => {
  test("names become tokens and back", () => {
    const edited = "Babasını @Aras Kader öldürdü, @İskele'de.";
    const stored = toStored(edited, all);
    expect(stored).toBe(
      "Babasını @[k17araskader0000|Aras Kader] öldürdü, @[k17iskele0000000|İskele]'de.",
    );
    expect(toDisplay(stored, all)).toBe(edited);
  });

  test("longest name wins, word boundary required", () => {
    expect(findMentions("@Aras Kader", all)).toEqual([{ start: 0, end: 11, id: arasKader._id }]);
    expect(findMentions("@Aras geldi", all)).toEqual([{ start: 0, end: 5, id: aras._id }]);
    expect(findMentions("@Arasta", all)).toEqual([]);
    expect(findMentions("mail@Aras", all)).toEqual([]);
  });

  test("a rename shows the new name; a deleted entity keeps the old one", () => {
    const stored = "Kardeşi @[k17aras000000000|Aras].";
    expect(toDisplay(stored, [{ _id: aras._id, name: "Arasel" }])).toBe("Kardeşi @Arasel.");
    expect(toDisplay(stored, [])).toBe("Kardeşi @Aras.");
    expect(toStored("Kardeşi @Aras.", [])).toBe("Kardeşi @Aras.");
  });

  test("parse splits text and mentions", () => {
    expect(parseMentions("a @[k17aras000000000|Aras] b")).toEqual(["a ", { id: aras._id, name: "Aras" }, " b"]);
    expect(parseMentions("no mentions")).toEqual(["no mentions"]);
  });

  test("active query at the caret", () => {
    expect(activeMention("Selam @Ar", 9)).toEqual({ at: 6, query: "Ar" });
    expect(activeMention("Selam @Aras K", 13)).toEqual({ at: 6, query: "Aras K" });
    expect(activeMention("Selam @", 7)).toEqual({ at: 6, query: "" });
    expect(activeMention("mail@x", 6)).toBeNull();
    expect(activeMention("@a\nb", 4)).toBeNull();
    expect(activeMention("@ a", 3)).toBeNull();
  });
});

const ent = (id: string, name: string) => ({ _id: id, name });
const ID = "k17aras000000000";

describe("parseMentions: what counts as a token", () => {
  test.each([
    ["", []],
    ["düz", ["düz"]],
    [`@[${ID}|Aras]`, [{ id: ID, name: "Aras" }]],
    [`@[${ID}|Aras]@[${ID}|Aras]`, [{ id: ID, name: "Aras" }, { id: ID, name: "Aras" }]],
    [`a@[${ID}|Aras]b`, ["a", { id: ID, name: "Aras" }, "b"]],
    [`@[${ID}|]`, [{ id: ID, name: "" }]],
    [`@[${ID}|İ ğ 😀 ]`, [{ id: ID, name: "İ ğ 😀 " }]],
  ])("%j", (text, segments) => {
    expect(parseMentions(text)).toEqual(segments);
  });

  test.each([
    ["id too short", "@[abcdefg|Aras]"],
    ["id with capitals", "@[K17ARAS000000000|Aras]"],
    ["id with a dash", "@[k17-aras00000000|Aras]"],
    ["id too long", `@[${"a".repeat(65)}|Aras]`],
    ["name with a line break", `@[${ID}|Ar\nas]`],
    ["name longer than 200", `@[${ID}|${"x".repeat(201)}]`],
    ["no closing bracket", `@[${ID}|Aras`],
    ["no bar", `@[${ID}]`],
  ])("%s is kept as plain text", (_label, text) => {
    expect(parseMentions(text)).toEqual([text]);
  });

  test("the id and name length limits are inclusive", () => {
    expect(parseMentions(`@[${"a".repeat(8)}|x]`)).toHaveLength(1);
    expect(parseMentions(`@[${"a".repeat(64)}|${"x".repeat(200)}]`)).toEqual([{ id: "a".repeat(64), name: "x".repeat(200) }]);
  });

  test("joining the segments gives back every character of the text", () => {
    const text = `önce @[${ID}|Aras] sonra @[bad|x] ve @[${ID}|İskele]`;
    const rebuilt = parseMentions(text).map((s) => (typeof s === "string" ? s : `@[${s.id}|${s.name}]`)).join("");
    expect(rebuilt).toBe(text);
  });
});

describe("findMentions: boundaries", () => {
  const people = [ent("a1", "Aras"), ent("a2", "Aras Kader"), ent("i1", "İskele"), ent("c1", "C++"), ent("e1", "")];

  test("several mentions in a row are all found, in order, without overlap", () => {
    const text = "@Aras, @İskele ve @Aras Kader.";
    const found = findMentions(text, people);
    expect(found.map((r) => text.slice(r.start, r.end))).toEqual(["@Aras", "@İskele", "@Aras Kader"]);
    expect(found.map((r) => r.id)).toEqual(["a1", "i1", "a2"]);
  });

  test.each([
    ["@Aras", true],
    ["@Aras.", true],
    ["@Aras'ın", true],
    ["@Aras\n", true],
    ["@Aras1", false],
    ["@Aras_", false],
    ["@Arasığ", false],
    ["@ArasÇ", false],
    ["@aras", false],
    ["@ARAS", false],
    ["@Aras\u0301", true],
  ])("%j: a mention is %s", (text, found) => {
    expect(findMentions(text, people).some((r) => r.id === "a1")).toBe(found);
  });

  test("the case is exact, including Turkish İ and ı", () => {
    expect(findMentions("@İskele", people)).toHaveLength(1);
    expect(findMentions("@iskele", people)).toEqual([]);
    expect(findMentions("@Iskele", people)).toEqual([]);
  });

  test("the character before @ decides: a letter, digit or underscore blocks it; others allow it", () => {
    for (const before of ["a", "İ", "ğ", "5", "_"]) expect(findMentions(`${before}@Aras`, people), before).toEqual([]);
    for (const before of [" ", "(", "\n", "-", "😀", "@", "\""]) expect(findMentions(`${before}@Aras`, people), JSON.stringify(before)).toHaveLength(1);
  });

  test("names with symbols, and entities with an empty name", () => {
    expect(findMentions("@C++ var", people).map((r) => r.id)).toEqual(["c1"]);
    expect(findMentions("@C++x", people)).toEqual([]);
    expect(findMentions("@", people)).toEqual([]);
    expect(findMentions("@ boşluk", people)).toEqual([]);
  });

  test("no @, no entities, or no match is an empty list", () => {
    expect(findMentions("", people)).toEqual([]);
    expect(findMentions("Aras", people)).toEqual([]);
    expect(findMentions("@Aras", [])).toEqual([]);
  });

  test("two entities of one name: one wins, never both", () => {
    const twins = [ent("t1", "Ada"), ent("t2", "Ada")];
    expect(findMentions("@Ada", twins)).toHaveLength(1);
  });

  test("the entity list isn't reordered", () => {
    const list = [ent("a1", "Aras"), ent("a2", "Aras Kader")];
    findMentions("@Aras Kader", list);
    expect(list.map((e) => e._id)).toEqual(["a1", "a2"]);
  });

  test("ranges are sorted, disjoint and each is '@' + an entity's name, over many texts", () => {
    const pieces = ["@Aras", "@Aras Kader", "@İskele", " ", ", ", "@", "Aras", "ğ", "\n", "@@", "x"];
    let seed = 5;
    const next = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff);
    for (let n = 0; n < 300; n++) {
      const text = Array.from({ length: next() % 25 }, () => pieces[next() % pieces.length]).join("");
      const ranges = findMentions(text, people);
      let end = 0;
      for (const r of ranges) {
        expect(r.start).toBeGreaterThanOrEqual(end);
        expect(text[r.start]).toBe("@");
        expect(text.slice(r.start + 1, r.end)).toBe(people.find((e) => e._id === r.id)!.name);
        end = r.end;
      }
    }
  });
});

describe("toStored / toDisplay: round trips", () => {
  const people = [ent("k17aras000000000", "Aras"), ent("k17araskader0000", "Aras Kader"), ent("k17iskele0000000", "İskele"), ent("k17bracket000000", "A]B")];

  test("display → stored → display is the identity for any text built from known mentions and filler", () => {
    const pieces = ["@Aras", "@Aras Kader", "@İskele", "@A]B", " ", ". ", "ığ", "\n", "@", "mail@Aras", "@Arasta", "😀", "[", "]"];
    let seed = 9;
    const next = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff);
    for (let n = 0; n < 300; n++) {
      const text = Array.from({ length: next() % 25 }, () => pieces[next() % pieces.length]).join("");
      expect(toDisplay(toStored(text, people), people), JSON.stringify(text)).toBe(text);
    }
  });

  test("stored text parses back into exactly the mentions that were typed", () => {
    const stored = toStored("@Aras ve @İskele, @Aras Kader.", people);
    const mentions = parseMentions(stored).filter((s) => typeof s !== "string");
    expect(mentions).toEqual([
      { id: "k17aras000000000", name: "Aras" },
      { id: "k17iskele0000000", name: "İskele" },
      { id: "k17araskader0000", name: "Aras Kader" },
    ]);
  });

  test("a bracket in a name can't break the token", () => {
    const stored = toStored("@A]B geldi", people);
    expect(stored).toBe("@[k17bracket000000|AB] geldi");
    expect(parseMentions(stored)[0]).toEqual({ id: "k17bracket000000", name: "AB" });
  });

  test("text without mentions is untouched in both directions", () => {
    for (const text of ["", "düz metin", "e-posta@örnek", "@@", "[x|y]"]) {
      expect(toStored(text, people)).toBe(text);
      expect(toDisplay(text, people)).toBe(text);
    }
  });

  test("a renamed entity's old stored mentions show the new name, the stored id never changes", () => {
    const stored = toStored("Merhaba @Aras", people);
    const renamed = people.map((e) => (e._id === "k17aras000000000" ? { ...e, name: "Arasel" } : e));
    expect(toDisplay(stored, renamed)).toBe("Merhaba @Arasel");
    expect(toStored(toDisplay(stored, renamed), renamed)).toBe("Merhaba @[k17aras000000000|Arasel]");
  });
});

describe("activeMention: boundaries", () => {
  test("the caret right after @ and at the very start", () => {
    expect(activeMention("@", 1)).toEqual({ at: 0, query: "" });
    expect(activeMention("@", 0)).toBeNull();
    expect(activeMention("", 0)).toBeNull();
  });

  test("the caret in the middle: only the text up to it is the query", () => {
    expect(activeMention("@Aras Kader", 5)).toEqual({ at: 0, query: "Aras" });
    expect(activeMention("@a b", 2)).toEqual({ at: 0, query: "a" });
  });

  test("the nearest @ before the caret is the one", () => {
    expect(activeMention("@Aras @İs", 9)).toEqual({ at: 6, query: "İs" });
    // An @ may follow another @, as in findMentions.
    expect(activeMention("@@a", 3)).toEqual({ at: 1, query: "a" });
    // A caret before the only @ is not inside a mention.
    expect(activeMention("@Aras", 0)).toBeNull();
  });

  test("a letter, digit or underscore before @ means it is not a mention start", () => {
    for (const before of ["a", "ı", "9", "_"]) expect(activeMention(`${before}@x`, 3), before).toBeNull();
    expect(activeMention("(@x", 3)).toEqual({ at: 1, query: "x" });
  });

  test("two spaces, a leading space or a line break end it; one inner space is fine", () => {
    expect(activeMention("@a  b", 5)).toBeNull();
    expect(activeMention("@ a", 3)).toBeNull();
    expect(activeMention("@a\nb", 4)).toBeNull();
    expect(activeMention("@a b", 4)).toEqual({ at: 0, query: "a b" });
  });

  test("the @ may be at most 60 characters before the caret", () => {
    const query = "x".repeat(59);
    expect(activeMention(`@${query}`, 60)).toEqual({ at: 0, query });
    expect(activeMention(`@${query}x`, 61)).toBeNull();
    const far = `@${"x".repeat(100)}`;
    expect(activeMention(far, far.length)).toBeNull();
  });

  test("the query keeps Turkish letters as typed", () => {
    expect(activeMention("Selam @İş", 9)).toEqual({ at: 6, query: "İş" });
  });
});
