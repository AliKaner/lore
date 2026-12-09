// @vitest-environment node
import { afterEach, describe, expect, test, vi } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { toEpub } from "./epub";
import type { ExportData } from "./exportFormats";
import { xmlProblem } from "./xmlCheck.testutil";

const data: ExportData = {
  book: {
    _id: "b" as never,
    title: "Kuzey & Limanı",
    description: "Sisli bir liman kenti",
    kind: "book",
    visibility: "private",
    createdAt: 0,
    language: "tr",
    author: "yazar",
    coverUrl: null,
  },
  chapters: [
    {
      _id: "c1" as never,
      title: "Sis",
      content: JSON.stringify({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Selin " },
              { type: "text", text: "bekliyordu", marks: [{ type: "bold" }] },
              { type: "text", text: " <burada>", marks: [{ type: "authorNote", attrs: { note: "gizli not" } }] },
            ],
          },
        ],
      }),
      status: "published",
      depth: 0,
      onMainLine: true,
      byOwner: true,
    },
    {
      _id: "c2" as never,
      title: "Dal",
      content: "",
      status: "published",
      depth: 1,
      onMainLine: false,
      byOwner: true,
    },
  ],
};

describe("epub", () => {
  test("is a valid EPUB 3 package", async () => {
    const blob = await toEpub(data, "main", "en");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    // The mimetype is the first file, stored uncompressed.
    expect(strFromU8(bytes.slice(30, 38))).toBe("mimetype");
    expect(strFromU8(bytes.slice(38, 58))).toBe("application/epub+zip");
    const files = unzipSync(bytes);
    expect(Object.keys(files)).toEqual(
      expect.arrayContaining(["META-INF/container.xml", "OEBPS/content.opf", "OEBPS/nav.xhtml", "OEBPS/toc.ncx", "OEBPS/chapter-001.xhtml"]),
    );
    // Only the main line.
    expect(files["OEBPS/chapter-002.xhtml"]).toBeUndefined();
    const opf = strFromU8(files["OEBPS/content.opf"]);
    expect(opf).toContain("<dc:title>Kuzey &amp; Limanı</dc:title>");
    expect(opf).toContain("<dc:language>tr</dc:language>");
    expect(opf).toContain("<dc:creator>yazar</dc:creator>");
    const first = strFromU8(files["OEBPS/chapter-001.xhtml"]);
    expect(first).toContain("<strong>bekliyordu</strong>");
    expect(first).toContain("&lt;burada&gt;");
    expect(first).not.toContain("gizli not");
    expect(strFromU8(files["OEBPS/nav.xhtml"])).toContain("İçindekiler");
  });

  test("control characters XML forbids are dropped, the rest of the text stays", async () => {
    const book = {
      ...data,
      book: { ...data.book, title: "Kuzey\u0000 \u0008Limanı\u001F", author: "ya\u000Bzar" },
      chapters: [{ ...data.chapters[0], title: "Sis\u0001", content: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "a\u0000b\tc\nd" }] }] }) }],
    };
    const files = unzipSync(new Uint8Array(await (await toEpub(book, "main", "tr")).arrayBuffer()));
    for (const [name, bytes] of Object.entries(files)) {
      if (/\.(?:xhtml|opf|ncx)$/.test(name)) expect(strFromU8(bytes), name).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/);
    }
    expect(strFromU8(files["OEBPS/content.opf"])).toContain("<dc:title>Kuzey Limanı</dc:title>");
    expect(strFromU8(files["OEBPS/chapter-001.xhtml"])).toContain("ab\tc\nd");
  });

  test("a poem block keeps its lines and stanzas", async () => {
    const line = (text: string) => ({ type: "paragraph", content: text ? [{ type: "text", text }] : undefined });
    const poem = { type: "poem", content: [line("Bir kara gece"), line("Yine bir hece"), line(""), line("Gönlüm yine yandı")] };
    const book = { ...data, chapters: [{ ...data.chapters[0], content: JSON.stringify({ type: "doc", content: [line("Önce"), poem] }) }] };
    const files = unzipSync(new Uint8Array(await (await toEpub(book, "main", "tr")).arrayBuffer()));
    expect(strFromU8(files["OEBPS/chapter-001.xhtml"])).toContain(
      `<div class="poem"><p>Bir kara gece<br/>Yine bir hece</p><p>Gönlüm yine yandı</p></div>`,
    );
    expect(strFromU8(files["OEBPS/style.css"])).toContain(".poem p");
  });
});

const doc = (...paragraphs: unknown[]) => JSON.stringify({ type: "doc", content: paragraphs });
const para = (text: string, marks?: { type: string }[]) => ({ type: "paragraph", content: [{ type: "text", text, ...(marks ? { marks } : {}) }] });
const chap = (title: string, content: string, extra: Partial<ExportData["chapters"][number]> = {}): ExportData["chapters"][number] => ({
  _id: title as never,
  title,
  content,
  status: "published",
  depth: 0,
  onMainLine: true,
  byOwner: true,
  ...extra,
});
const bookOf = (chapters: ExportData["chapters"], book: Partial<ExportData["book"]> = {}): ExportData => ({
  book: { ...data.book, ...book },
  chapters,
});
async function unzipEpub(book: ExportData, scope: "main" | "all" = "main", lang: "tr" | "en" = "tr") {
  const blob = await toEpub(book, scope, lang);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return { blob, bytes, files: unzipSync(bytes) };
}
const text = (files: Record<string, Uint8Array>, name: string) => strFromU8(files[name]);

afterEach(() => vi.unstubAllGlobals());

describe("epub package integrity", () => {
  const many = bookOf([
    chap("Sis", doc(para("bir"))),
    chap("Dal", doc(para("iki")), { onMainLine: false, status: "draft", depth: 1 }),
    chap("Son", doc(para("üç"))),
  ]);

  test.each([["main" as const], ["all" as const]])("scope %s: container → opf → every manifest, spine, nav and ncx entry resolves", async (scope) => {
    const { files } = await unzipEpub(many, scope);
    const container = text(files, "META-INF/container.xml");
    const opfPath = container.match(/full-path="([^"]+)"/)![1];
    expect(opfPath).toBe("OEBPS/content.opf");
    const opf = text(files, opfPath);

    const items = [...opf.matchAll(/<item id="([^"]+)" href="([^"]+)" media-type="([^"]+)"([^>]*)\/>/g)].map((m) => ({ id: m[1], href: m[2], type: m[3], rest: m[4] }));
    const ids = items.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of items) expect(files[`OEBPS/${item.href}`], item.href).toBeDefined();
    // Every packaged content file is declared, except the package itself.
    const declared = new Set(items.map((i) => `OEBPS/${i.href}`));
    for (const name of Object.keys(files)) {
      if (name === "mimetype" || name.startsWith("META-INF/") || name === opfPath) continue;
      expect(declared.has(name), name).toBe(true);
    }

    const spineRefs = [...opf.matchAll(/<itemref idref="([^"]+)"/g)].map((m) => m[1]);
    for (const ref of spineRefs) expect(ids).toContain(ref);
    expect(opf).toMatch(/<spine toc="ncx">/);
    expect(ids).toContain("ncx");
    const chapterItems = items.filter((i) => /^chapter-\d+\.xhtml$/.test(i.href));
    const expected = scope === "main" ? 2 : 3;
    expect(chapterItems).toHaveLength(expected);
    // Spine follows the chapter order, after the title page.
    expect(spineRefs).toEqual(["title", ...chapterItems.map((i) => i.id)]);

    // Exactly one nav document.
    expect(items.filter((i) => i.rest.includes('properties="nav"'))).toHaveLength(1);

    const nav = text(files, "OEBPS/nav.xhtml");
    const ncx = text(files, "OEBPS/toc.ncx");
    const navLinks = [...nav.matchAll(/<li><a href="([^"]+)">/g)].map((m) => m[1]);
    const ncxLinks = [...ncx.matchAll(/<content src="([^"]+)"/g)].map((m) => m[1]);
    expect(navLinks).toEqual(chapterItems.map((i) => i.href));
    expect(ncxLinks).toEqual(navLinks);
    const playOrders = [...ncx.matchAll(/playOrder="(\d+)"/g)].map((m) => Number(m[1]));
    expect(playOrders).toEqual(navLinks.map((_, i) => i + 1));
  });

  test("the mimetype entry is first, stored without compression and has no extra field", async () => {
    const { bytes } = await unzipEpub(many);
    const view = new DataView(bytes.buffer, bytes.byteOffset);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint16(8, true)).toBe(0); // method: stored
    expect(view.getUint16(26, true)).toBe("mimetype".length);
    expect(view.getUint16(28, true)).toBe(0); // no extra field
    expect(view.getUint32(18, true)).toBe("application/epub+zip".length);
  });

  test("every XML part is well-formed", async () => {
    const tricky = bookOf(
      [
        chap(`Kazan "ateş" & <duman> 'x'`, doc(para(`a & b < c > d "q"`, [{ type: "bold" }, { type: "italic" }, { type: "code" }, { type: "strike" }])), {}),
        chap("Dal", doc({ type: "blockquote", content: [para("alıntı")] }, { type: "horizontalRule" }, { type: "bulletList", content: [{ type: "listItem", content: [para("x & y")] }] }), { onMainLine: false }),
      ],
      { title: `"Başlık" <&>`, author: `O'Brien & "Ağa" <a>`, description: "açıklama & <i>" },
    );
    const { files } = await unzipEpub(tricky, "all");
    for (const [name, bytes] of Object.entries(files)) {
      if (/\.(?:xhtml|opf|ncx|xml)$/.test(name)) expect(xmlProblem(strFromU8(bytes)), name).toBeNull();
    }
    const opf = text(files, "OEBPS/content.opf");
    expect(opf).toContain("<dc:title>&quot;Başlık&quot; &lt;&amp;&gt;</dc:title>");
    expect(opf).toContain("<dc:creator>O'Brien &amp; &quot;Ağa&quot; &lt;a&gt;</dc:creator>");
    expect(text(files, "OEBPS/nav.xhtml")).toContain("Kazan &quot;ateş&quot; &amp; &lt;duman&gt; 'x'");
    expect(text(files, "OEBPS/chapter-001.xhtml")).toContain("<s><em><strong><code>a &amp; b &lt; c &gt; d &quot;q&quot;</code></strong></em></s>");
  });

  test("marks nest in a fixed order: code inside bold inside italic inside strike", async () => {
    const { files } = await unzipEpub(bookOf([chap("a", doc(para("x", [{ type: "strike" }, { type: "code" }, { type: "italic" }, { type: "bold" }])))]));
    expect(text(files, "OEBPS/chapter-001.xhtml")).toContain("<p><s><em><strong><code>x</code></strong></em></s></p>");
  });

  test("block types: headings, quotes, lists (nested content), rules, empty paragraphs", async () => {
    const content = doc(
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Alt" }] },
      { type: "paragraph" },
      { type: "blockquote", content: [para("a"), { type: "blockquote", content: [para("b")] }] },
      { type: "orderedList", content: [{ type: "listItem", content: [para("bir"), para("iki")] }, { type: "listItem", content: [para("üç")] }] },
      { type: "horizontalRule" },
      { type: "unknownWrapper", content: [para("içeride")] },
      { type: "image", attrs: { src: "x" } },
    );
    const { files } = await unzipEpub(bookOf([chap("a", content)]));
    const html = text(files, "OEBPS/chapter-001.xhtml");
    expect(html).toContain("<h3>Alt</h3>");
    expect(html).toContain("<p>&#160;</p>");
    expect(html).toContain("<blockquote><p>a</p>\n<blockquote><p>b</p>\n</blockquote>\n</blockquote>");
    expect(html).toContain("<ol><li><p>bir</p>\n<p>iki</p>\n</li><li><p>üç</p>\n</li></ol>");
    expect(html).toContain("<hr/>");
    expect(html).toContain("<p>içeride</p>");
    expect(xmlProblem(html)).toBeNull();
  });

  test("a hard break inside a paragraph is <br/>", async () => {
    const content = doc({ type: "paragraph", content: [{ type: "text", text: "a" }, { type: "hardBreak" }, { type: "text", text: "b" }] });
    const { files } = await unzipEpub(bookOf([chap("a", content)]));
    expect(text(files, "OEBPS/chapter-001.xhtml")).toContain("<p>a<br/>b</p>");
  });
});

describe("epub edge inputs", () => {
  test("a book without chapters is still a package with the title page and an empty contents", async () => {
    const { files } = await unzipEpub(bookOf([]));
    expect(files["OEBPS/title.xhtml"]).toBeDefined();
    expect(Object.keys(files).some((n) => n.includes("chapter-"))).toBe(false);
    const opf = text(files, "OEBPS/content.opf");
    expect([...opf.matchAll(/<itemref idref="([^"]+)"/g)].map((m) => m[1])).toEqual(["title"]);
    for (const name of ["OEBPS/content.opf", "OEBPS/nav.xhtml", "OEBPS/toc.ncx", "OEBPS/title.xhtml"]) expect(xmlProblem(text(files, name)), name).toBeNull();
  });

  test("scope main with only branch chapters has no chapter files", async () => {
    const { files } = await unzipEpub(bookOf([chap("Dal", doc(para("x")), { onMainLine: false })]), "main");
    expect(files["OEBPS/chapter-001.xhtml"]).toBeUndefined();
  });

  test("an empty chapter (no content, empty doc, empty string) still gives a valid page", async () => {
    const { files } = await unzipEpub(bookOf([chap("a", ""), chap("b", JSON.stringify({ type: "doc" })), chap("c", doc())]));
    for (const n of [1, 2, 3]) {
      const html = text(files, `OEBPS/chapter-00${n}.xhtml`);
      expect(html).toContain("<section epub:type=\"chapter\">");
      expect(xmlProblem(html)).toBeNull();
    }
  });

  test("legacy HTML chapters keep their words, decoded once and escaped for XHTML", async () => {
    const { files } = await unzipEpub(bookOf([chap("a", "<p>Kuzey &amp; Güney</p><p>5 &lt; 6<br>yeni&nbsp;satır</p>"), chap("n", "null"), chap("num", "2024")]));
    const first = text(files, "OEBPS/chapter-001.xhtml");
    expect(first).toContain("<p>Kuzey &amp; Güney</p>");
    expect(first).toContain("<p>5 &lt; 6</p>");
    expect(first).toContain("<p>yeni satır</p>");
    expect(text(files, "OEBPS/chapter-002.xhtml")).toContain("<p>null</p>");
    expect(text(files, "OEBPS/chapter-003.xhtml")).toContain("<p>2024</p>");
    for (const n of [1, 2, 3]) expect(xmlProblem(text(files, `OEBPS/chapter-00${n}.xhtml`))).toBeNull();
  });

  test("Turkish titles, dotted and dotless i, survive byte for byte; the contents label follows the language", async () => {
    const title = "İstanbul'da ığdır ŞİİR çğüöı";
    const { files } = await unzipEpub(bookOf([chap(title, doc(para("İİ ıı")))], { title, author: "Şükrü Çağlar" }), "main", "en");
    const opf = text(files, "OEBPS/content.opf");
    expect(opf).toContain(`<dc:title>${title}</dc:title>`);
    expect(opf).toContain("<dc:creator>Şükrü Çağlar</dc:creator>");
    expect(text(files, "OEBPS/nav.xhtml")).toContain(`<a href="chapter-001.xhtml">${title}</a>`);
    expect(text(files, "OEBPS/chapter-001.xhtml")).toContain("<p>İİ ıı</p>");
    // The book's own language wins; the fallback applies when it has none.
    expect(opf).toContain("<dc:language>tr</dc:language>");
    expect(text(files, "OEBPS/nav.xhtml")).toContain("İçindekiler");
    const noLang = await unzipEpub(bookOf([], { language: undefined }), "main", "en");
    expect(text(noLang.files, "OEBPS/content.opf")).toContain("<dc:language>en</dc:language>");
    expect(text(noLang.files, "OEBPS/nav.xhtml")).toContain("Contents");
  });

  test("no author or description leaves out their elements", async () => {
    const { files } = await unzipEpub(bookOf([], { author: undefined, description: undefined }));
    const opf = text(files, "OEBPS/content.opf");
    expect(opf).not.toContain("dc:creator");
    expect(opf).not.toContain("dc:description");
    expect(opf).not.toMatch(/\n\n/);
    expect(text(files, "OEBPS/title.xhtml")).not.toContain('class="author"');
    expect(text(files, "OEBPS/title.xhtml")).not.toContain('class="description"');
  });

  test("branch and draft chapters are labelled in the contents; chapter files are numbered in order past 99", async () => {
    const chapters = Array.from({ length: 120 }, (_, i) => chap(`B${i + 1}`, doc(para(String(i)))));
    chapters[1] = chap("Dal", doc(para("x")), { onMainLine: false, status: "draft" });
    const { files } = await unzipEpub(bookOf(chapters), "all");
    expect(text(files, "OEBPS/nav.xhtml")).toContain(">Dal · Dal (taslak)</a>");
    const names = Object.keys(files).filter((n) => n.startsWith("OEBPS/chapter-"));
    expect(names).toHaveLength(120);
    expect(names).toContain("OEBPS/chapter-099.xhtml");
    expect(names).toContain("OEBPS/chapter-120.xhtml");
    expect(text(files, "OEBPS/chapter-120.xhtml")).toContain("<h2>B120</h2>");
  });

  test("a huge chapter is packaged whole", async () => {
    const paragraphs = Array.from({ length: 5000 }, (_, i) => para(`Satır ${i} ğüşiöç`));
    const { files } = await unzipEpub(bookOf([chap("büyük", doc(...paragraphs))]));
    const html = text(files, "OEBPS/chapter-001.xhtml");
    expect(html.match(/<p>/g)).toHaveLength(5000);
    expect(html).toContain("Satır 4999 ğüşiöç");
  });

  test("the package id is a fresh urn:uuid each time and the modified stamp has no milliseconds", async () => {
    const a = text((await unzipEpub(bookOf([]))).files, "OEBPS/content.opf");
    const b = text((await unzipEpub(bookOf([]))).files, "OEBPS/content.opf");
    const idOf = (opf: string) => opf.match(/<dc:identifier id="book-id">([^<]+)</)![1];
    expect(idOf(a)).toMatch(/^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(idOf(a)).not.toBe(idOf(b));
    expect(a).toMatch(/<meta property="dcterms:modified">\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ<\/meta>/);
  });

  test("without crypto.randomUUID a well-formed v4 id is still made", async () => {
    vi.stubGlobal("crypto", undefined);
    const { files } = await unzipEpub(bookOf([]));
    expect(text(files, "OEBPS/content.opf")).toMatch(/urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}</);
  });
});

describe("epub cover", () => {
  const bytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
  const respond = (init: { ok?: boolean; type?: string | null; body?: Uint8Array }) =>
    vi.fn(async () => ({
      ok: init.ok ?? true,
      headers: { get: (name: string) => (name.toLowerCase() === "content-type" ? (init.type ?? null) : null) },
      arrayBuffer: async () => (init.body ?? bytes).buffer.slice((init.body ?? bytes).byteOffset, (init.body ?? bytes).byteOffset + (init.body ?? bytes).byteLength),
    }));
  const withCover = (url: string | null = "https://img.example/c") => bookOf([chap("a", doc(para("x")))], { coverUrl: url });

  test("a PNG cover is packaged, declared as the cover image and first in the spine, not linear", async () => {
    const fetchMock = respond({ type: "image/png; charset=binary" });
    vi.stubGlobal("fetch", fetchMock);
    const { files } = await unzipEpub(withCover());
    expect(fetchMock).toHaveBeenCalledWith("https://img.example/c");
    expect(Array.from(files["OEBPS/cover.png"])).toEqual(Array.from(bytes));
    const opf = text(files, "OEBPS/content.opf");
    expect(opf).toContain('<item id="cover-image" href="cover.png" media-type="image/png" properties="cover-image"/>');
    expect(opf).toContain('<meta name="cover" content="cover-image"/>');
    expect([...opf.matchAll(/<itemref idref="([^"]+)"([^>]*)\/>/g)].map((m) => [m[1], m[2]])).toEqual([["cover", ' linear="no"'], ["title", ""], ["c1", ""]]);
    expect(text(files, "OEBPS/cover.xhtml")).toContain('<img src="cover.png" alt="Kuzey &amp; Limanı"/>');
    expect(xmlProblem(text(files, "OEBPS/cover.xhtml"))).toBeNull();
  });

  test.each([
    ["image/jpeg", "jpg"],
    ["image/gif", "gif"],
    ["image/webp", "webp"],
  ])("%s gets the .%s extension", async (type, ext) => {
    vi.stubGlobal("fetch", respond({ type }));
    const { files } = await unzipEpub(withCover());
    expect(files[`OEBPS/cover.${ext}`]).toBeDefined();
    expect(text(files, "OEBPS/content.opf")).toContain(`media-type="${type}"`);
  });

  test.each([
    ["not ok", { ok: false, type: "image/png" }],
    ["not an image type", { type: "text/html" }],
    ["SVG, which readers choke on as a cover", { type: "image/svg+xml" }],
    ["no content type", { type: null }],
  ])("%s: the book is made without a cover", async (_label, init) => {
    vi.stubGlobal("fetch", respond(init));
    const { files } = await unzipEpub(withCover());
    expect(Object.keys(files).some((n) => n.startsWith("OEBPS/cover"))).toBe(false);
    const opf = text(files, "OEBPS/content.opf");
    expect(opf).not.toContain("cover-image");
    expect(opf).not.toContain('idref="cover"');
  });

  test("a failing fetch is swallowed; no URL means no fetch at all", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    const { files } = await unzipEpub(withCover());
    expect(files["OEBPS/title.xhtml"]).toBeDefined();
    expect(Object.keys(files).some((n) => n.startsWith("OEBPS/cover"))).toBe(false);
    const never = vi.fn();
    vi.stubGlobal("fetch", never);
    await unzipEpub(withCover(null));
    await unzipEpub(withCover(""));
    expect(never).not.toHaveBeenCalled();
  });
});
