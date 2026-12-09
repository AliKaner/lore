import { unzipSync, strFromU8 } from "fflate";

// Bringing a manuscript in from Word (.docx), Markdown (.md) or plain text
// (.txt): the file becomes editor documents (Tiptap JSON), then chapters.
// Everything runs in the browser; nothing is uploaded until the writer
// confirms.

export type Mark = { type: "bold" | "italic" | "underline" | "strike" };
export type Inline = { type: "text"; text: string; marks?: Mark[] } | { type: "hardBreak" };
export type Block =
  | { type: "heading"; attrs: { level: number }; content?: Inline[] }
  | { type: "paragraph"; content?: Inline[] }
  | { type: "blockquote"; content: Block[] }
  | { type: "bulletList"; content: { type: "listItem"; content: Block[] }[] }
  | { type: "horizontalRule" };

export type SplitMode = "h1" | "h2" | "pattern" | "none";
export type ImportedChapter = { title: string; content: string; words: number };
export type Parsed = { title: string | null; blocks: Block[] };

// ---------- small helpers ----------

// A numeric reference outside Unicode (or a surrogate) is kept as written rather than throwing.
const fromRef = (whole: string, code: number) =>
  Number.isInteger(code) && code >= 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : whole;

const decode = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (whole, n) => fromRef(whole, Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (whole, n) => fromRef(whole, parseInt(n, 16)))
    .replace(/&amp;/g, "&");

export function textOf(block: Block): string {
  if (block.type === "horizontalRule") return "";
  if (block.type === "blockquote") return block.content.map(textOf).join("\n");
  if (block.type === "bulletList") return block.content.map((li) => li.content.map(textOf).join(" ")).join("\n");
  return (block.content ?? []).map((i) => (i.type === "text" ? i.text : "\n")).join("");
}

function wordsOf(blocks: Block[]) {
  const text = blocks.map(textOf).join(" ").trim();
  return text ? text.split(/\s+/u).length : 0;
}

// Joins neighbouring runs with the same marks, and drops empty ones.
function tidy(inlines: Inline[]): Inline[] {
  const out: Inline[] = [];
  for (const node of inlines) {
    if (node.type === "text" && node.text === "") continue;
    const last = out[out.length - 1];
    if (
      node.type === "text" &&
      last?.type === "text" &&
      JSON.stringify(last.marks ?? []) === JSON.stringify(node.marks ?? [])
    ) {
      last.text += node.text;
    } else {
      out.push(node.type === "text" && node.marks?.length === 0 ? { type: "text", text: node.text } : node);
    }
  }
  // No leading or trailing line breaks.
  while (out[0]?.type === "hardBreak") out.shift();
  while (out[out.length - 1]?.type === "hardBreak") out.pop();
  return out;
}

const para = (content: Inline[]): Block => {
  const c = tidy(content);
  return c.length ? { type: "paragraph", content: c } : { type: "paragraph" };
};

// ---------- Word ----------

const on = (xml: string, tag: string) => {
  const m = xml.match(new RegExp(`<w:${tag}(?:\\s[^>]*)?/?>`));
  if (!m) return false;
  const val = m[0].match(/w:val="([^"]*)"/)?.[1];
  return val === undefined || !["0", "false", "none"].includes(val);
};

export function parseDocx(data: ArrayBuffer | Uint8Array): Parsed {
  const files = unzipSync(data instanceof Uint8Array ? data : new Uint8Array(data));
  const doc = files["word/document.xml"];
  if (!doc) throw new Error("Bu bir Word dosyası gibi görünmüyor.");
  const xml = strFromU8(doc);
  const stylesXml = files["word/styles.xml"] ? strFromU8(files["word/styles.xml"]) : "";

  // Style ids differ by language (Heading1, Balk1, Überschrift1…); their
  // internal names don't ("heading 1", "Title").
  const headingLevel = new Map<string, number>();
  for (const m of stylesXml.matchAll(/<w:style\b[^>]*w:styleId="([^"]+)"[^>]*>([\s\S]*?)<\/w:style>/g)) {
    const [, id, body] = m;
    const name = body.match(/<w:name w:val="([^"]+)"/)?.[1]?.toLowerCase() ?? "";
    const h = name.match(/^heading (\d)$/);
    const outline = body.match(/<w:outlineLvl w:val="(\d)"/)?.[1];
    if (name === "title") headingLevel.set(id, 0);
    else if (h) headingLevel.set(id, Number(h[1]));
    else if (outline !== undefined) headingLevel.set(id, Number(outline) + 1);
  }

  let title: string | null = null;
  const blocks: Block[] = [];
  let list: { type: "listItem"; content: Block[] }[] | null = null;
  const body = xml.match(/<w:body>([\s\S]*)<\/w:body>/)?.[1] ?? xml;

  for (const m of body.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>|<w:p\b[^>]*\/>/g)) {
    const p = m[1] ?? "";
    const pPr = p.match(/<w:pPr>([\s\S]*?)<\/w:pPr>/)?.[1] ?? "";
    const styleId = pPr.match(/<w:pStyle w:val="([^"]+)"/)?.[1];
    const outline = pPr.match(/<w:outlineLvl w:val="(\d)"/)?.[1];
    const level = styleId !== undefined && headingLevel.has(styleId) ? headingLevel.get(styleId)! : outline !== undefined ? Number(outline) + 1 : null;
    const isList = /<w:numPr>/.test(pPr);

    const inlines: Inline[] = [];
    for (const r of p.matchAll(/<w:r\b[^>]*>([\s\S]*?)<\/w:r>/g)) {
      const run = r[1];
      const rPr = run.match(/<w:rPr>([\s\S]*?)<\/w:rPr>/)?.[1] ?? "";
      const marks: Mark[] = [];
      if (on(rPr, "b")) marks.push({ type: "bold" });
      if (on(rPr, "i")) marks.push({ type: "italic" });
      if (on(rPr, "u")) marks.push({ type: "underline" });
      if (on(rPr, "strike")) marks.push({ type: "strike" });
      for (const piece of run.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br(?:\s[^>]*)?\/>|<w:noBreakHyphen\/>/g)) {
        if (piece[0].startsWith("<w:tab")) inlines.push({ type: "text", text: " " });
        else if (piece[0].startsWith("<w:noBreak")) inlines.push({ type: "text", text: "-" });
        else if (piece[0].startsWith("<w:br")) {
          if (!piece[0].includes('w:type="page"')) inlines.push({ type: "hardBreak" });
        } else inlines.push({ type: "text", text: decode(piece[1]), ...(marks.length ? { marks: [...marks] } : {}) });
      }
    }
    const text = inlines.map((i) => (i.type === "text" ? i.text : "")).join("").trim();

    if (isList && text) {
      list ??= [];
      list.push({ type: "listItem", content: [para(inlines)] });
      continue;
    }
    if (list) {
      blocks.push({ type: "bulletList", content: list });
      list = null;
    }
    if (level === 0) {
      if (text && title === null) title = text;
      else if (text) blocks.push({ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text }] });
      continue;
    }
    if (level !== null && level <= 3 && text) {
      blocks.push({ type: "heading", attrs: { level }, content: [{ type: "text", text }] });
      continue;
    }
    // Empty paragraphs in Word are spacing; keep none.
    if (!text) continue;
    blocks.push(para(inlines));
  }
  if (list) blocks.push({ type: "bulletList", content: list });
  return { title, blocks };
}

// ---------- Markdown and plain text ----------

function inlineMarkdown(text: string): Inline[] {
  const out: Inline[] = [];
  // ***both***, **bold**, __bold__, *italic*, _italic_, ~~strike~~ — one level of nesting.
  const re = /(\*\*\*|___)(.+?)\1|(\*\*|__)(.+?)\3|(\*|_)(?!\s)(.+?)(?<!\s)\5|~~(.+?)~~/gu;
  let at = 0;
  for (const m of text.matchAll(re)) {
    if (m.index! > at) out.push({ type: "text", text: text.slice(at, m.index) });
    if (m[2] !== undefined) out.push(...inlineMarkdown(m[2]).map((n) => addMark(addMark(n, "italic"), "bold")));
    else if (m[4] !== undefined) out.push(...inlineMarkdown(m[4]).map((n) => addMark(n, "bold")));
    else if (m[6] !== undefined) out.push(...inlineMarkdown(m[6]).map((n) => addMark(n, "italic")));
    else if (m[7] !== undefined) out.push(...inlineMarkdown(m[7]).map((n) => addMark(n, "strike")));
    at = m.index! + m[0].length;
  }
  if (at < text.length) out.push({ type: "text", text: text.slice(at) });
  return out;
}

function addMark(node: Inline, type: Mark["type"]): Inline {
  if (node.type !== "text") return node;
  return { ...node, marks: [...(node.marks ?? []), { type }] };
}

// Lines of a paragraph: a soft wrap joins with a space; two trailing spaces
// or a backslash keep the line break.
function lines(text: string[]): Inline[] {
  const out: Inline[] = [];
  text.forEach((line, i) => {
    const hard = /( {2,}|\\)$/.test(line);
    out.push(...inlineMarkdown(line.replace(/( {2,}|\\)$/, "").trim()));
    if (i < text.length - 1) out.push(hard ? { type: "hardBreak" } : { type: "text", text: " " });
  });
  return out;
}

export function parseMarkdown(source: string): Parsed {
  const rows = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let title: string | null = null;
  let i = 0;
  while (i < rows.length) {
    const row = rows[i];
    if (!row.trim()) {
      i += 1;
      continue;
    }
    const heading = row.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      blocks.push({ type: "heading", attrs: { level: Math.min(3, heading[1].length) }, content: tidy(inlineMarkdown(heading[2])) });
      i += 1;
      continue;
    }
    // Setext headings: a line underlined with === or ---.
    if (rows[i + 1] && /^=+\s*$/.test(rows[i + 1]) && row.trim()) {
      blocks.push({ type: "heading", attrs: { level: 1 }, content: tidy(inlineMarkdown(row.trim())) });
      i += 2;
      continue;
    }
    if (/^(\*\s*){3,}$|^(-\s*){3,}$|^(_\s*){3,}$/.test(row.trim())) {
      blocks.push({ type: "horizontalRule" });
      i += 1;
      continue;
    }
    if (/^\s*>/.test(row)) {
      const quoted: string[] = [];
      while (i < rows.length && /^\s*>/.test(rows[i])) quoted.push(rows[i++].replace(/^\s*>\s?/, ""));
      blocks.push({ type: "blockquote", content: parseMarkdown(quoted.join("\n")).blocks });
      continue;
    }
    if (/^\s*([-*+]|\d+[.)])\s+/.test(row)) {
      const items: { type: "listItem"; content: Block[] }[] = [];
      while (i < rows.length && /^\s*([-*+]|\d+[.)])\s+/.test(rows[i])) {
        items.push({ type: "listItem", content: [para(inlineMarkdown(rows[i].replace(/^\s*([-*+]|\d+[.)])\s+/, "")))] });
        i += 1;
      }
      blocks.push({ type: "bulletList", content: items });
      continue;
    }
    // The first row is always taken: a "# " row with no heading text is no heading and no stop.
    const chunk: string[] = [rows[i++]];
    while (i < rows.length && rows[i].trim() && !/^(#{1,6})\s/.test(rows[i]) && !/^\s*>/.test(rows[i])) chunk.push(rows[i++]);
    blocks.push(para(lines(chunk)));
  }
  // A single top heading at the very start is the writing's name.
  const h1s = blocks.filter((b) => b.type === "heading" && b.attrs.level === 1);
  if (blocks[0]?.type === "heading" && blocks[0].attrs.level === 1 && h1s.length === 1) {
    title = textOf(blocks[0]);
    blocks.shift();
  }
  return { title, blocks };
}

export function parsePlainText(source: string): Parsed {
  const paragraphs = source.replace(/\r\n?/g, "\n").split(/\n\s*\n/);
  const blocks: Block[] = [];
  for (const p of paragraphs) {
    const rows = p.split("\n").map((r) => r.trimEnd());
    if (!rows.join("").trim()) continue;
    const content: Inline[] = [];
    rows.forEach((row, i) => {
      content.push({ type: "text", text: row.trim() });
      if (i < rows.length - 1) content.push({ type: "hardBreak" });
    });
    blocks.push(para(content));
  }
  return { title: null, blocks };
}

// ---------- chapters ----------

// "Bölüm 3", "BÖLÜM ÜÇ", "Chapter IV", "Part 2", "3.", "III" — a short line
// on its own that starts a chapter.
const CHAPTER_LINE =
  /^(?:(?:bölüm|kısım|chapter|part|book)\s+(?:[0-9]+|[ivxlcdm]+|[a-zçğıöşüİ]+)(?:\s*[:.\-–—]\s*.*)?|[0-9]{1,3}\.?|[ivxlcdm]{1,7}\.?)$/iu;

function isSplit(block: Block, mode: SplitMode) {
  if (mode === "h1") return block.type === "heading" && block.attrs.level === 1;
  if (mode === "h2") return block.type === "heading" && block.attrs.level <= 2;
  if (mode === "pattern") {
    if (block.type !== "heading" && block.type !== "paragraph") return false;
    const text = textOf(block).trim();
    return text.length > 0 && text.length <= 60 && CHAPTER_LINE.test(text);
  }
  return false;
}

// The best guess: top headings if there are a few, then second-level ones,
// then "Bölüm 1"-style lines, else one chapter.
export function guessSplit(blocks: Block[]): SplitMode {
  const count = (mode: SplitMode) => blocks.filter((b) => isSplit(b, mode)).length;
  if (count("h1") >= 2) return "h1";
  if (count("h2") >= 2) return "h2";
  if (count("pattern") >= 2) return "pattern";
  return "none";
}

export function splitChapters(
  parsed: Parsed,
  mode: SplitMode,
  names: { untitled: string; opening: string; numbered: (n: number) => string },
): ImportedChapter[] {
  const groups: { title: string | null; blocks: Block[] }[] = [];
  let current: { title: string | null; blocks: Block[] } = { title: null, blocks: [] };
  for (const block of parsed.blocks) {
    if (isSplit(block, mode)) {
      if (current.blocks.length > 0 || current.title !== null) groups.push(current);
      current = { title: textOf(block).trim(), blocks: [] };
    } else {
      current.blocks.push(block);
    }
  }
  if (current.blocks.length > 0 || current.title !== null) groups.push(current);

  return groups
    .filter((g, i) => !(i === 0 && g.title === null && wordsOf(g.blocks) === 0))
    .map((g, i, all) => {
      // Text before the first chapter heading is an opening (foreword, motto).
      const title =
        g.title ?? (mode === "none" ? parsed.title ?? names.untitled : all.length > 1 ? names.opening : names.numbered(i + 1));
      const content = JSON.stringify({ type: "doc", content: g.blocks.length ? g.blocks : [{ type: "paragraph" }] });
      return { title, content, words: wordsOf(g.blocks) };
    });
}

export async function parseFile(file: File): Promise<Parsed> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".docx")) return parseDocx(await file.arrayBuffer());
  const text = await file.text();
  if (name.endsWith(".md") || name.endsWith(".markdown")) return parseMarkdown(text);
  if (name.endsWith(".txt")) return parsePlainText(text);
  throw new Error("Bu dosya türü desteklenmiyor. .docx, .md ya da .txt yükle.");
}

// Turkish or English, from the letters only Turkish uses and a few of each
// language's most common words.
export function guessLanguage(text: string): "tr" | "en" {
  const raw = text.slice(0, 20_000);
  const sample = raw.toLocaleLowerCase("tr-TR");
  const letters = (sample.match(/[çğışöü]/gu) ?? []).length;
  const words = (sample.match(/(?<!\p{L})(?:ve|bir|bu|da|de|ne|için|ile|çok|gibi|ama)(?!\p{L})/gu) ?? []).length;
  const english = (raw.toLowerCase().match(/(?<!\p{L})(?:the|and|of|to|is|you|that|it|was|for)(?!\p{L})/gu) ?? []).length;
  return letters + words * 2 > english * 2 ? "tr" : "en";
}
