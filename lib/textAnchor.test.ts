import { describe, expect, test } from "vitest";
import { pickOccurrence, squash } from "@/lib/textAnchor";

describe("pickOccurrence", () => {
  const flat = squash("Gün batarken kapıyı açtı. Gün batarken yağmur başladı.");

  test("finds the first occurrence when nothing was before the words", () => {
    expect(pickOccurrence(flat, squash("Gün batarken"), "")).toBe(0);
  });

  test("picks the occurrence whose preceding words match", () => {
    const before = squash("kapıyı açtı.");
    const at = pickOccurrence(flat, squash("Gün batarken"), before);
    expect(at).toBe(flat.indexOf(squash("Gün batarken"), 1));
    expect(flat.slice(at - before.length, at)).toBe(before);
  });

  test("falls back to the first occurrence when the text before has changed", () => {
    expect(pickOccurrence(flat, squash("Gün batarken"), squash("silinmiş bir cümle"))).toBe(0);
  });

  test("an exact selection is found wherever its whitespace falls", () => {
    expect(pickOccurrence(flat, squash("açtı.\n\nGün"), "")).toBe(flat.indexOf(squash("açtı.Gün")));
  });

  test("a quote that is gone, or empty, is not found", () => {
    expect(pickOccurrence(flat, squash("hiç yazılmamış"), "")).toBe(-1);
    expect(pickOccurrence(flat, "", "")).toBe(-1);
  });
});

// ---- A tiny stand-in for the DOM (no jsdom here): a page is a list of text
// nodes in reading order, which is all textAnchor looks at.
import { afterEach, vi } from "vitest";
import { anchorAtPoint, anchorForRange, locate, markAtPoint, surface, textMap } from "@/lib/textAnchor";

type FakeText = { data: string };
type FakeRoot = { texts: FakeText[] };
type FakeRange = { startContainer: FakeText; startOffset: number; endContainer: FakeText; endOffset: number; toString(): string };

const page = (...parts: string[]): FakeRoot => ({ texts: parts.map((data) => ({ data })) });
const asRoot = (root: FakeRoot) => root as unknown as HTMLElement;

function rangeOf(root: FakeRoot, start: [number, number], end: [number, number]): FakeRange {
  return {
    startContainer: root.texts[start[0]],
    startOffset: start[1],
    endContainer: root.texts[end[0]],
    endOffset: end[1],
    toString() {
      let out = "";
      for (let i = start[0]; i <= end[0]; i++) {
        const data = root.texts[i].data;
        out += data.slice(i === start[0] ? start[1] : 0, i === end[0] ? end[1] : data.length);
      }
      return out;
    },
  };
}
const pointAt = (root: FakeRoot, node: number, offset: number) => rangeOf(root, [node, offset], [node, offset]) as unknown as Range;

function stubDom() {
  vi.stubGlobal("NodeFilter", { SHOW_TEXT: 4 });
  vi.stubGlobal("document", {
    createTreeWalker: (root: FakeRoot) => {
      let i = -1;
      return { nextNode: () => root.texts[++i] ?? null };
    },
    createRange: () => {
      const r: Partial<FakeRange> = {};
      return {
        setStart: (node: FakeText, offset: number) => Object.assign(r, { startContainer: node, startOffset: offset }),
        setEnd: (node: FakeText, offset: number) => Object.assign(r, { endContainer: node, endOffset: offset }),
        get range() {
          return r;
        },
      };
    },
  });
}
afterEach(() => vi.unstubAllGlobals());

// The words a located range covers, read back off the page.
function covered(root: FakeRoot, found: unknown): string {
  const r = (found as { range: FakeRange }).range;
  const from = root.texts.indexOf(r.startContainer);
  const to = root.texts.indexOf(r.endContainer);
  return rangeOf(root, [from, r.startOffset], [to, r.endOffset]).toString();
}

describe("textMap", () => {
  test("drops whitespace but remembers where every kept character was", () => {
    stubDom();
    const root = page("a b", "\n", " cd");
    const map = textMap(asRoot(root));
    expect(map.flat).toBe("abcd");
    expect(map.at.map((p) => `${root.texts.indexOf(p.node as never)}:${p.offset}`)).toEqual(["0:0", "0:2", "2:1", "2:2"]);
  });

  test("an empty page, or one of only spaces, is empty", () => {
    stubDom();
    expect(textMap(asRoot(page())).flat).toBe("");
    expect(textMap(asRoot(page(" ", "\t\n", "\u00a0"))).flat).toBe("");
  });

  test("keeps Turkish letters and astral characters whole in order", () => {
    stubDom();
    expect(textMap(asRoot(page("İğ ", "ışık"))).flat).toBe("İğışık");
  });
});

describe("surface", () => {
  test("finds the editor inside a container, and is null without one", () => {
    const editor = {} as HTMLElement;
    expect(surface({ querySelector: (sel: string) => (sel === ".ProseMirror" ? editor : null) } as unknown as HTMLElement)).toBe(editor);
    expect(surface({ querySelector: () => null } as unknown as HTMLElement)).toBeNull();
    expect(surface(null)).toBeNull();
  });
});

describe("anchoring and finding again", () => {
  const prose = () => page("Gün batarken kapıyı açtı. ", "Sonra uzun bir yol başladı; ", "kimse bilmedi nereye.");

  test("a click anchors the words that start there, with the words before them", () => {
    stubDom();
    const root = prose();
    const anchor = anchorAtPoint(asRoot(root), pointAt(root, 1, 6));
    // "Sonra " has 5 letters (6 offset passes the space after it).
    expect(anchor).toEqual({ quote: "uzunbiryolbaşladı;kimseb", before: "Günbatarkenkapıyıaçtı.Sonra" });
  });

  test("the quote is at most 24 letters and the lead-in at most 32", () => {
    stubDom();
    const root = page("x".repeat(200));
    const a = anchorAtPoint(asRoot(root), pointAt(root, 0, 100))!;
    expect(a.quote).toHaveLength(24);
    expect(a.before).toHaveLength(32);
  });

  test("a click near the start has a short lead-in; at the very end it anchors the last letter", () => {
    stubDom();
    const root = page("abc def");
    expect(anchorAtPoint(asRoot(root), pointAt(root, 0, 0))).toEqual({ quote: "abcdef", before: "" });
    expect(anchorAtPoint(asRoot(root), pointAt(root, 0, 7))).toEqual({ quote: "f", before: "abcde" });
  });

  test("a click past the end of its text node does not overshoot", () => {
    stubDom();
    const root = page("abc", "def");
    expect(anchorAtPoint(asRoot(root), pointAt(root, 0, 999))).toEqual({ quote: "def", before: "abc" });
  });

  test("a page with no words cannot be anchored", () => {
    stubDom();
    const root = page("  ", "\n");
    expect(anchorAtPoint(asRoot(root), pointAt(root, 0, 0))).toBeNull();
  });

  test("a selection anchors with its own text as the quote", () => {
    stubDom();
    const root = prose();
    const anchor = anchorForRange(asRoot(root), rangeOf(root, [0, 4], [0, 12]) as unknown as Range);
    expect(anchor).toEqual({ quote: "batarken", before: "Gün" });
  });

  test("a selection of only spaces, or nothing, cannot be anchored", () => {
    stubDom();
    const root = page("a    b");
    expect(anchorForRange(asRoot(root), rangeOf(root, [0, 1], [0, 4]) as unknown as Range)).toBeNull();
    expect(anchorForRange(asRoot(root), rangeOf(root, [0, 2], [0, 2]) as unknown as Range)).toBeNull();
  });

  test("an anchor made from any point finds the same place again", () => {
    stubDom();
    const root = prose();
    const flatLen = textMap(asRoot(root)).flat.length;
    let checked = 0;
    for (let n = 0; n < root.texts.length; n++) {
      for (let o = 0; o < root.texts[n].data.length; o++) {
        if (/\s/u.test(root.texts[n].data[o])) continue;
        const anchor = anchorAtPoint(asRoot(root), pointAt(root, n, o))!;
        const found = locate(textMap(asRoot(root)), anchor);
        expect(found, `${n}:${o}`).not.toBeNull();
        const r = (found as unknown as { range: FakeRange }).range;
        expect([root.texts.indexOf(r.startContainer), r.startOffset]).toEqual([n, o]);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(flatLen - 1);
  });

  test("the anchor still finds its words after edits elsewhere and different line breaks", () => {
    stubDom();
    const before = prose();
    const anchor = anchorForRange(asRoot(before), rangeOf(before, [1, 6], [1, 18]) as unknown as Range)!;
    expect(anchor.quote).toBe("uzun bir yol");
    const after = page("Yeni bir giriş cümlesi.\n", "Gün batarken kapıyı açtı.", "   Sonra  uzun", " bir\nyol başladı; kimse bilmedi nereye.");
    const found = locate(textMap(asRoot(after)), anchor);
    expect(covered(after, found).replace(/\s+/gu, " ")).toBe("uzun bir yol");
  });

  test("the same words twice: the one after the same lead-in wins; with a changed lead-in the first does", () => {
    stubDom();
    const root = page("Ay doğdu. Kapı açıldı. Ay battı. Kapı kapandı.");
    const map = textMap(asRoot(root));
    const second = locate(map, { quote: "Kapı", before: "Aybattı." });
    const r = (second as unknown as { range: FakeRange }).range;
    expect(r.startOffset).toBe(root.texts[0].data.indexOf("Kapı", 15));
    const lost = locate(map, { quote: "Kapı", before: "silinmişcümle" });
    expect((lost as unknown as { range: FakeRange }).range.startOffset).toBe(root.texts[0].data.indexOf("Kapı"));
  });

  test("words that are gone, or an empty quote, are not found", () => {
    stubDom();
    const map = textMap(asRoot(prose()));
    expect(locate(map, { quote: "hiç yazılmadı", before: "" })).toBeNull();
    expect(locate(map, { quote: "", before: "Gün" })).toBeNull();
    expect(locate(map, { quote: "  \n ", before: "" })).toBeNull();
  });

  test("a quote that spans two nodes ends in the second", () => {
    stubDom();
    const root = page("Gün bat", "arken kapı");
    const found = locate(textMap(asRoot(root)), { quote: "batarken", before: "" });
    expect(covered(root, found)).toBe("bat" + "arken");
  });

  test("İ and ı are different letters: a quote with the wrong one is not found", () => {
    stubDom();
    const map = textMap(asRoot(page("İstanbul ışıkları")));
    expect(locate(map, { quote: "istanbul", before: "" })).toBeNull();
    expect(locate(map, { quote: "İstanbul", before: "" })).not.toBeNull();
    expect(locate(map, { quote: "isiklari", before: "" })).toBeNull();
  });
});

describe("pickOccurrence (more)", () => {
  test("a lead-in longer than the text before the words never matches by accident", () => {
    expect(pickOccurrence("abcabc", "abc", "zzzzzzzzzz")).toBe(0);
    expect(pickOccurrence("abcabc", "abc", "abc")).toBe(3);
  });

  test("a quote longer than the text, or the whole text, is handled", () => {
    expect(pickOccurrence("abc", "abcd", "")).toBe(-1);
    expect(pickOccurrence("abc", "abc", "")).toBe(0);
  });

  test("overlapping occurrences are all candidates", () => {
    expect(pickOccurrence("aaaa", "aa", "aa")).toBe(2);
  });
});

describe("markAtPoint", () => {
  const mark = (id: string, text: string, rects: { left: number; right: number; top: number; bottom: number }[]) => ({
    id,
    range: { toString: () => text, getClientRects: () => rects } as unknown as Range,
  });
  const line = { left: 100, right: 200, top: 50, bottom: 70 };

  test("the shortest mark under the pointer wins, wherever it is in the list", () => {
    const wide = mark("wide", "a whole long sentence", [line]);
    const narrow = mark("narrow", "sentence", [{ ...line, left: 120, right: 160 }]);
    expect(markAtPoint([wide, narrow], 130, 60)?.id).toBe("narrow");
    expect(markAtPoint([narrow, wide], 130, 60)?.id).toBe("narrow");
    expect(markAtPoint([wide, narrow], 190, 60)?.id).toBe("wide");
  });

  test("nothing under the pointer, or no marks, is null", () => {
    const m = mark("m", "x", [line]);
    expect(markAtPoint([m], 150, 20)).toBeNull();
    expect(markAtPoint([m], 150, 71)).toBeNull();
    expect(markAtPoint([], 150, 60)).toBeNull();
  });

  test("the sides get a pixel of slack, the top and bottom none", () => {
    const m = mark("m", "x", [line]);
    expect(markAtPoint([m], 99, 60)).toBe(m);
    expect(markAtPoint([m], 201, 60)).toBe(m);
    expect(markAtPoint([m], 98.9, 60)).toBeNull();
    expect(markAtPoint([m], 150, 50)).toBe(m);
    expect(markAtPoint([m], 150, 70)).toBe(m);
  });

  test("a mark wrapped over two lines is hit on either line, not in the gap between", () => {
    const m = mark("m", "wrapped", [{ left: 300, right: 400, top: 50, bottom: 70 }, { left: 10, right: 80, top: 80, bottom: 100 }]);
    expect(markAtPoint([m], 350, 60)).toBe(m);
    expect(markAtPoint([m], 40, 90)).toBe(m);
    expect(markAtPoint([m], 40, 75)).toBeNull();
  });

  test("of two equally long marks the earlier one is kept", () => {
    const a = mark("a", "same", [line]);
    const b = mark("b", "same", [line]);
    expect(markAtPoint([a, b], 150, 60)).toBe(a);
  });
});
