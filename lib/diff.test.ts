import { describe, expect, test } from "vitest";
import { changeCount, diffChapters, diffWords, paragraphs, type ParagraphDiff, type Piece } from "./diff";

const doc = (...paras: string[]) =>
  JSON.stringify({ type: "doc", content: paras.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })) });

describe("diff", () => {
  test("words added and removed", () => {
    expect(diffWords("Selin kapıyı açtı.", "Selin sessizce kapıyı açtı.")).toEqual([
      { text: "Selin ", kind: "same" },
      { text: "sessizce ", kind: "added" },
      { text: "kapıyı açtı.", kind: "same" },
    ]);
    expect(diffWords("eski metin", "yeni metin")).toEqual([
      { text: "eski", kind: "removed" },
      { text: "yeni", kind: "added" },
      { text: " metin", kind: "same" },
    ]);
  });

  test("paragraphs from a chapter", () => {
    expect(paragraphs(doc("Bir.", "İki."))).toEqual(["Bir.", "İki."]);
  });

  test("unchanged paragraphs stay whole", () => {
    const diff = diffChapters(doc("Aynı.", "Değişen bir cümle.", "Son."), doc("Aynı.", "Değişen yeni bir cümle.", "Son.", "Eklenen."));
    expect(diff[0]).toEqual([{ text: "Aynı.", kind: "same" }]);
    expect(diff[1].some((p) => p.kind === "added" && p.text.includes("yeni"))).toBe(true);
    expect(diff[3]).toEqual([{ text: "Eklenen.", kind: "added" }]);
    expect(changeCount(diff)).toEqual({ added: 2, removed: 0 });
  });
});

// A seeded generator keeps the property tests deterministic.
function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) & 0x7fffffff);
}
const words = ["ağ", "ışık", "İz", "ömür", "şu", "çağ", "a", "😀", "1", "ve", "bir"];
const gaps = [" ", " ", " ", "  ", "\n", "\t", "\u00a0"];
const sentence = (next: () => number, max = 12) =>
  Array.from({ length: next() % max }, () => words[next() % words.length] + gaps[next() % gaps.length]).join("");
const text = (pieces: Piece[], ...kinds: Piece["kind"][]) => pieces.filter((p) => kinds.includes(p.kind)).map((p) => p.text).join("");

describe("diffWords: properties", () => {
  test("keeping the same and removed pieces gives the old text; the same and added ones give the new, over many pairs", () => {
    const next = rng(1);
    for (let n = 0; n < 400; n++) {
      const before = sentence(next);
      const after = sentence(next);
      const diff = diffWords(before, after);
      expect(text(diff, "same", "removed"), JSON.stringify([before, after])).toBe(before);
      expect(text(diff, "same", "added"), JSON.stringify([before, after])).toBe(after);
      // Neighbouring pieces always differ in kind and none is empty.
      diff.forEach((piece, i) => {
        expect(piece.text).not.toBe("");
        if (i > 0) expect(piece.kind).not.toBe(diff[i - 1].kind);
      });
    }
  });

  test("identical text is one unchanged piece; nothing is one empty diff", () => {
    const next = rng(2);
    for (let n = 0; n < 100; n++) {
      const same = sentence(next);
      expect(diffWords(same, same)).toEqual(same ? [{ text: same, kind: "same" }] : []);
    }
  });

  test("an empty side is all added or all removed", () => {
    expect(diffWords("", "")).toEqual([]);
    expect(diffWords("", "yeni metin")).toEqual([{ text: "yeni metin", kind: "added" }]);
    expect(diffWords("eski metin", "")).toEqual([{ text: "eski metin", kind: "removed" }]);
    expect(diffWords("  ", "")).toEqual([{ text: "  ", kind: "removed" }]);
  });

  test("a pure insertion or deletion touches only that word", () => {
    expect(diffWords("a b c", "a b X c").filter((p) => p.kind !== "same").map((p) => [p.kind, p.text.trim()])).toEqual([["added", "X"]]);
    expect(diffWords("a b X c", "a b c").filter((p) => p.kind !== "same").map((p) => [p.kind, p.text.trim()])).toEqual([["removed", "X"]]);
  });

  test("Turkish letters are told apart: i / İ and ı / I are different words", () => {
    expect(diffWords("iz", "İz").map((p) => p.kind)).toEqual(["removed", "added"]);
    expect(diffWords("ışık", "Işık").map((p) => p.kind)).toEqual(["removed", "added"]);
    expect(diffWords("öğe ğ", "öğe ğ")).toEqual([{ text: "öğe ğ", kind: "same" }]);
  });

  test("whitespace is part of the text: a changed gap shows, and the round trip holds", () => {
    const diff = diffWords("a b", "a  b");
    expect(diff.some((p) => p.kind !== "same")).toBe(true);
    expect(text(diff, "same", "added")).toBe("a  b");
  });

  test("emoji and astral characters stay whole", () => {
    const diff = diffWords("😀 a", "😀 b");
    expect(text(diff, "same", "removed")).toBe("😀 a");
    expect(text(diff, "same", "added")).toBe("😀 b");
  });

  test("past 400000 token pairs a paragraph is shown as replaced; at the limit it is still diffed", () => {
    // "w " repeated: 2 tokens per word.
    const side = (words: number, last = "w") => "w ".repeat(words - 1) + last;
    const atLimit = diffWords(side(500), side(200, "x")); // 1000 × 400 tokens = 400000
    expect(atLimit.length).toBeGreaterThan(2);
    const over = diffWords(side(500), side(201, "x")); // 1000 × 402 tokens
    expect(over).toEqual([
      { text: side(500), kind: "removed" },
      { text: side(201, "x"), kind: "added" },
    ]);
    expect(diffWords(side(500), "")).toEqual([{ text: side(500), kind: "removed" }]);
  });

  test("a very long unchanged paragraph pair still returns quickly and completely", () => {
    const long = "kelime ".repeat(20000).trim();
    const diff = diffWords(long, long + " yeni");
    expect(text(diff, "same", "added")).toBe(long + " yeni");
    expect(text(diff, "same", "removed")).toBe(long);
  });
});

describe("paragraphs", () => {
  const node = (type: string, content?: unknown[], extra: object = {}) => ({ type, ...(content ? { content } : {}), ...extra });
  const t = (text: string) => ({ type: "text", text });
  const json = (...content: unknown[]) => JSON.stringify(node("doc", content));

  test("headings and paragraphs are paragraphs; nested ones (lists, quotes) are found in order", () => {
    const content = json(
      node("heading", [t("Başlık")]),
      node("blockquote", [node("paragraph", [t("alıntı")])]),
      node("bulletList", [node("listItem", [node("paragraph", [t("madde")])])]),
      node("poem", [node("paragraph", [t("dize")])]),
    );
    expect(paragraphs(content)).toEqual(["Başlık", "alıntı", "madde", "dize"]);
  });

  test("marks split a text into runs but not a paragraph; a hard break is a newline inside it", () => {
    const content = json(node("paragraph", [t("bir "), { type: "text", text: "kalın", marks: [{ type: "bold" }] }, node("hardBreak"), t("iki")]));
    expect(paragraphs(content)).toEqual(["bir kalın\niki"]);
  });

  test("a blank paragraph is kept after a written one but runs of blanks and leading blanks collapse", () => {
    const para = (s: string) => node("paragraph", s ? [t(s)] : []);
    expect(paragraphs(json(para(""), para("a"), para(""), para(""), para("b")))).toEqual(["a", "", "b"]);
    expect(paragraphs(json(para(""), para("  "), para("")))).toEqual([]);
  });

  test("an empty document and an empty string have no paragraphs", () => {
    expect(paragraphs(json())).toEqual([]);
    expect(paragraphs(JSON.stringify({ type: "doc" }))).toEqual([]);
    expect(paragraphs("")).toEqual([]);
  });

  test("old HTML chapters: block ends make paragraphs, tags go, blanks are dropped", () => {
    expect(paragraphs("<h2>Başlık</h2><p>bir <b>kalın</b></p>\n<ul><li>x</li><li> </li></ul>")).toEqual(["Başlık", "bir kalın", "x"]);
  });

  test("a huge document keeps all paragraphs", () => {
    const content = json(...Array.from({ length: 5000 }, (_, i) => node("paragraph", [t(`p${i}`)])));
    expect(paragraphs(content)).toHaveLength(5000);
  });
});

describe("diffChapters: properties", () => {
  const chapterOf = (paras: string[]) => doc(...paras);
  const side = (diff: ParagraphDiff[], ...kinds: Piece["kind"][]) =>
    diff.map((para) => text(para, ...kinds)).filter((p) => p !== "");

  test("the old paragraphs are the same + removed pieces, the new ones the same + added, over many chapter pairs", () => {
    const next = rng(3);
    const para = () => {
      const s = sentence(next, 6).trim();
      return s || "x";
    };
    for (let n = 0; n < 200; n++) {
      const before = Array.from({ length: next() % 8 }, para);
      const after = next() % 3 === 0 ? [...before] : Array.from({ length: next() % 8 }, () => (next() % 2 ? before[next() % (before.length || 1)] ?? para() : para()));
      const diff = diffChapters(chapterOf(before), chapterOf(after));
      const label = JSON.stringify([before, after]);
      expect(side(diff, "same", "removed"), label).toEqual(paragraphs(chapterOf(before)));
      expect(side(diff, "same", "added"), label).toEqual(paragraphs(chapterOf(after)));
    }
  });

  test("identical chapters: every paragraph one unchanged piece, no changes", () => {
    const paras = ["Bir.", "İki ığ.", "Üç."];
    const diff = diffChapters(chapterOf(paras), chapterOf(paras));
    expect(diff).toEqual(paras.map((p) => [{ text: p, kind: "same" }]));
    expect(changeCount(diff)).toEqual({ added: 0, removed: 0 });
  });

  test("empty sides: all added, all removed, both empty", () => {
    const paras = ["Bir iki.", "Üç."];
    const added = diffChapters(chapterOf([]), chapterOf(paras));
    expect(added).toEqual(paras.map((p) => [{ text: p, kind: "added" }]));
    expect(changeCount(added)).toEqual({ added: 3, removed: 0 });
    const removed = diffChapters(chapterOf(paras), chapterOf([]));
    expect(removed).toEqual(paras.map((p) => [{ text: p, kind: "removed" }]));
    expect(changeCount(removed)).toEqual({ added: 0, removed: 3 });
    expect(diffChapters(chapterOf([]), chapterOf([]))).toEqual([]);
  });

  test("a moved paragraph shows as removed in one place and added in another, none is lost", () => {
    const diff = diffChapters(chapterOf(["A.", "B.", "C."]), chapterOf(["B.", "C.", "A."]));
    const counts = changeCount(diff);
    expect(counts.added).toBe(counts.removed);
    expect(counts.added).toBeGreaterThan(0);
  });

  test("a changed paragraph between two equal ones is diffed word by word", () => {
    const diff = diffChapters(chapterOf(["Aynı.", "Selin kapıyı açtı.", "Son."]), chapterOf(["Aynı.", "Selin kapıyı sessizce açtı.", "Son."]));
    expect(diff).toHaveLength(3);
    expect(diff[1].filter((p) => p.kind !== "same").map((p) => [p.kind, p.text.trim()])).toEqual([["added", "sessizce"]]);
  });

  test("legacy HTML on either side works", () => {
    const diff = diffChapters("<p>eski</p>", chapterOf(["eski", "yeni"]));
    expect(diff).toEqual([[{ text: "eski", kind: "same" }], [{ text: "yeni", kind: "added" }]]);
  });
});

describe("changeCount", () => {
  test("counts words of added and removed pieces; blanks count nothing", () => {
    expect(changeCount([])).toEqual({ added: 0, removed: 0 });
    expect(
      changeCount([
        [{ text: "bir  iki\n üç ", kind: "added" }, { text: "   ", kind: "removed" }, { text: "aynı kelime", kind: "same" }],
        [{ text: "ığ😀", kind: "removed" }],
      ]),
    ).toEqual({ added: 3, removed: 1 });
  });

  test("a no-break space between words is a separator", () => {
    expect(changeCount([[{ text: "a\u00a0b", kind: "added" }]])).toEqual({ added: 2, removed: 0 });
  });
});

describe("paragraphs of non-JSON markup", () => {
  test("strips tags and splits on block ends", () => {
    expect(paragraphs("<p>Bir <b>iki</b></p><h2>üç</h2>")).toEqual(["Bir iki", "üç"]);
  });

  test("a huge run of '<' without a closing '>' stays linear", () => {
    const start = performance.now();
    paragraphs("<".repeat(2_000_000));
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
