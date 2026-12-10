import { describe, expect, test } from "vitest";
import { replaceQuote } from "./typos";

type Mark = { type: string };
type Text = { type: "text"; text: string; marks?: Mark[] };

const text = (value: string, ...marks: string[]): Text => ({
  type: "text",
  text: value,
  ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}),
});
const paragraph = (...runs: Text[]) => ({ type: "paragraph", content: runs });
const doc = (...blocks: unknown[]) => JSON.stringify({ type: "doc", content: blocks });
const texts = (result: string) => {
  const found: string[] = [];
  const walk = (node: { text?: string; content?: unknown[] }) => {
    if (typeof node.text === "string") found.push(node.text);
    node.content?.forEach((child) => walk(child as { text?: string; content?: unknown[] }));
  };
  walk(JSON.parse(result));
  return found;
};

describe("replaceQuote: one place", () => {
  test("replaces the quote and leaves everything around it alone", () => {
    const result = replaceQuote(doc(paragraph(text("Dün akşam yağmur yağdı."))), "yağmur", "Dün akşam ", "yağmuru");
    expect(texts(result as string)).toEqual(["Dün akşam yağmuru yağdı."]);
  });

  test("a single hit is replaced even when `before` is empty or wrong", () => {
    const content = doc(paragraph(text("hata var")));
    expect(texts(replaceQuote(content, "hata", "", "doğru") as string)).toEqual(["doğru var"]);
    expect(texts(replaceQuote(content, "hata", "alakasız sözler", "doğru") as string)).toEqual(["doğru var"]);
  });

  test("keeps the structure and the marks of the run it sits in", () => {
    const content = doc(paragraph(text("Bir "), text("yanlış", "bold"), text(" yazım")));
    const result = JSON.parse(replaceQuote(content, "yanlış", "Bir ", "doğru") as string);
    expect(result).toEqual(JSON.parse(doc(paragraph(text("Bir "), text("doğru", "bold"), text(" yazım")))));
  });

  test("works inside bold and italic runs, and leaves the other runs as they were", () => {
    const content = doc(paragraph(text("Hızlı "), text("kahverengi tilki", "italic"), text(" zıpladı.")));
    expect(texts(replaceQuote(content, "tilki", "kahverengi ", "kurt") as string)).toEqual(["Hızlı ", "kahverengi kurt", " zıpladı."]);
    expect(texts(replaceQuote(content, "Hızlı", "", "Çevik") as string)).toEqual(["Çevik ", "kahverengi tilki", " zıpladı."]);
  });

  test("reaches text nested in lists, quotes and tables", () => {
    const nested = {
      type: "bulletList",
      content: [{ type: "listItem", content: [{ type: "blockquote", content: [paragraph(text("derin yanlış söz"))] }] }],
    };
    const result = replaceQuote(doc(paragraph(text("üst")), nested), "yanlış", "derin ", "doğru");
    expect(texts(result as string)).toEqual(["üst", "derin doğru söz"]);
  });

  test("Turkish and other non-ASCII letters are matched and written as they are", () => {
    const content = doc(paragraph(text("Çocuklar ışık içinde şarkı söyledi, İstanbul’da.")));
    expect(texts(replaceQuote(content, "ışık", "Çocuklar ", "ışığı") as string)).toEqual(["Çocuklar ışığı içinde şarkı söyledi, İstanbul’da."]);
    expect(texts(replaceQuote(content, "İstanbul’da", "", "İstanbul'da") as string)).toEqual(["Çocuklar ışık içinde şarkı söyledi, İstanbul'da."]);
    // A dotted capital I is not a plain I: no match is invented across cases.
    expect(replaceQuote(content, "istanbul", "", "x")).toBe("missing");
    // Emoji and surrogate pairs survive.
    const emoji = doc(paragraph(text("selam 😀 dünya 😀")));
    expect(texts(replaceQuote(emoji, "selam 😀", "", "merhaba 😀") as string)).toEqual(["merhaba 😀 dünya 😀"]);
  });

  test("the replacement may contain the quote itself, and is put in once", () => {
    const result = replaceQuote(doc(paragraph(text("ev yok"))), "ev", "", "evler ev") as string;
    expect(texts(result)).toEqual(["evler ev yok"]);
    // The text now holds the quote twice: only the words before tell which one is meant.
    expect(replaceQuote(result, "ev", "", "x")).toBe("ambiguous");
    expect(texts(replaceQuote(result, "ev", "evler ", "x") as string)).toEqual(["evler x yok"]);
  });

  test("the replacement may be shorter or longer, and may contain quotes and backslashes", () => {
    const content = doc(paragraph(text("a hatalı b")));
    expect(texts(replaceQuote(content, "hatalı", "", 'doğru "söz" \\ ok') as string)).toEqual(['a doğru "söz" \\ ok b']);
    expect(texts(replaceQuote(content, "a hatalı b", "", "x") as string)).toEqual(["x"]);
  });
});

describe("replaceQuote: several places", () => {
  const twice = doc(paragraph(text("kapı açıldı. Sonra kapı kapandı.")));

  test("without a deciding `before` the answer is ambiguous", () => {
    expect(replaceQuote(twice, "kapı", "", "kapı!")).toBe("ambiguous");
    expect(replaceQuote(twice, "kapı", "başka şeyler", "kapı!")).toBe("ambiguous");
  });

  test("the words before pick the one place", () => {
    expect(texts(replaceQuote(twice, "kapı", "açıldı. Sonra ", "KAPI") as string)).toEqual(["kapı açıldı. Sonra KAPI kapandı."]);
  });

  test("`before` is compared without whitespace, so line breaks and spacing do not matter", () => {
    const content = doc(paragraph(text("kırmızı elma ve")), paragraph(text("yeşil elma yedi")));
    expect(texts(replaceQuote(content, "elma", "kırmızı\n", "armut") as string)).toEqual(["kırmızı armut ve", "yeşil elma yedi"]);
    expect(texts(replaceQuote(content, "elma", "ve  yeşil ", "armut") as string)).toEqual(["kırmızı elma ve", "yeşil armut yedi"]);
  });

  test("`before` may span paragraphs and runs", () => {
    const content = doc(paragraph(text("aynı"), text(" söz", "bold")), paragraph(text("aynı söz")));
    // Both places follow "aynı"; counting back over the run and paragraph boundary settles it.
    expect(replaceQuote(content, "söz", "aynı", "SÖZ")).toBe("ambiguous");
    expect(texts(replaceQuote(content, "söz", "aynı söz aynı", "SÖZ") as string)).toEqual(["aynı", " söz", "aynı SÖZ"]);
  });

  test("a before that fits several places is still ambiguous", () => {
    const content = doc(paragraph(text("ab x ab x ab")));
    expect(replaceQuote(content, "x", "ab", "y")).toBe("ambiguous");
  });

  test("occurrences in different runs count as several places", () => {
    const content = doc(paragraph(text("kar yağdı, "), text("kar", "bold"), text(" erimedi")));
    expect(replaceQuote(content, "kar", "", "KAR")).toBe("ambiguous");
    expect(texts(replaceQuote(content, "kar", "yağdı,", "KAR") as string)).toEqual(["kar yağdı, ", "KAR", " erimedi"]);
  });

  test("overlapping occurrences are all counted", () => {
    expect(replaceQuote(doc(paragraph(text("aaa"))), "aa", "", "b")).toBe("ambiguous");
  });
});

describe("replaceQuote: nothing to replace", () => {
  test("the quote is not in the text: missing", () => {
    expect(replaceQuote(doc(paragraph(text("hiçbir şey yok"))), "kayıp", "", "x")).toBe("missing");
  });

  test("a quote that reaches across two runs is not found", () => {
    const content = doc(paragraph(text("yan"), text("lış", "bold")));
    expect(replaceQuote(content, "yanlış", "", "doğru")).toBe("missing");
  });

  test("a quote that reaches across two paragraphs is not found", () => {
    const content = doc(paragraph(text("birinci")), paragraph(text("ikinci")));
    expect(replaceQuote(content, "birinciikinci", "", "x")).toBe("missing");
    expect(replaceQuote(content, "birinci ikinci", "", "x")).toBe("missing");
  });

  test("an empty document and a document without text", () => {
    expect(replaceQuote(doc(), "x", "", "y")).toBe("missing");
    expect(replaceQuote(JSON.stringify({ type: "doc" }), "x", "", "y")).toBe("missing");
    expect(replaceQuote(doc({ type: "horizontalRule" }), "x", "", "y")).toBe("missing");
  });

  test("invalid JSON is missing, never an exception", () => {
    expect(replaceQuote("", "x", "", "y")).toBe("missing");
    expect(replaceQuote("{not json", "x", "", "y")).toBe("missing");
    expect(replaceQuote("{}", "x", "", "y")).toBe("missing");
  });

  test("author notes and other nodes without text do not get in the way", () => {
    const content = doc(paragraph(text("bir")), { type: "image", attrs: { src: "x" } }, paragraph(text("iki hata")));
    expect(texts(replaceQuote(content, "hata", "", "doğru") as string)).toEqual(["bir", "iki doğru"]);
  });
});
