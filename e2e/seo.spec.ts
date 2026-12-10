import type { APIRequestContext, Page } from "@playwright/test";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { SITE_URL } from "../lib/site";
import { apiSignUp, expect, signUp, t, test, uniqueWord, type Accounts } from "./helpers";

// What a crawler sees: the HTML the server sends, read without running any of
// the page's scripts and without a sign-in.
const decode = (text: string) =>
  text.replace(/&#x27;|&#39;/gu, "'").replace(/&quot;/gu, '"').replace(/&amp;/gu, "&").replace(/&lt;/gu, "<").replace(/&gt;/gu, ">");

async function html(request: APIRequestContext, path: string) {
  const response = await request.get(path);
  expect(response.status(), path).toBeLessThan(500);
  return await response.text();
}

function tagContent(page: string, tag: "meta" | "link", attribute: string, wanted: string, read: string) {
  for (const found of page.matchAll(new RegExp(`<${tag}\\b[^>]*>`, "gu"))) {
    const element = found[0];
    if (!element.includes(`${attribute}="${wanted}"`)) continue;
    const value = new RegExp(`\\b${read}="([^"]*)"`, "u").exec(element)?.[1];
    if (value !== undefined) return decode(value);
  }
  return null;
}
const meta = (page: string, key: string) => tagContent(page, "meta", key.startsWith("og:") || key.startsWith("article:") ? "property" : "name", key, "content");
const canonical = (page: string) => tagContent(page, "link", "rel", "canonical", "href");
const title = (page: string) => decode(/<title>([^<]*)<\/title>/u.exec(page)?.[1] ?? "");

// The structured data blocks of a page.
function jsonLd(page: string): Node[] {
  return [...page.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gu)].map((m) => JSON.parse(m[1]));
}
type Node = Record<string, unknown>;
// A block's things: the nodes of its graph, or the block itself.
function nodesOf(block: Node): Node[] {
  const graph = block["@graph"];
  return Array.isArray(graph) ? graph : [block];
}
const types = (blocks: Node[]) => blocks.flatMap(nodesOf).map((node) => node["@type"]);
const nodeOfType = (blocks: Node[], type: string) => {
  const found = blocks.flatMap(nodesOf).find((node) => node["@type"] === type);
  if (!found) throw new Error(`no ${type} in the structured data`);
  return found;
};

// The share sheet a test installs records what it was asked to share here.
declare global {
  interface Window {
    shared: ShareData[];
  }
}
const recordShares = () => {
  window.shared = [];
  Object.defineProperty(navigator, "share", {
    configurable: true,
    value: async (data: ShareData) => {
      window.shared.push(data);
    },
  });
};

// Every address in the sitemap, as paths: the index, then each part it lists.
async function sitemapPaths(request: APIRequestContext) {
  const index = await (await request.get("/sitemap.xml")).text();
  const parts = [...index.matchAll(/<loc>([^<]+)<\/loc>/gu)].map((m) => new URL(m[1]).pathname);
  const paths: string[] = [];
  for (const part of parts) {
    const xml = await (await request.get(part)).text();
    paths.push(...[...xml.matchAll(/<loc>([^<]+)<\/loc>/gu)].map((m) => new URL(decode(m[1])).pathname));
  }
  return { parts, paths };
}

const doc = (text: string) => JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const PNG = [0x89, 0x50, 0x4e, 0x47];

// A writer with an open writing, a private one, a +18 one and one in the
// trash, each with a published chapter; and an open reading list.
async function world(accounts: Accounts) {
  const writerAccount = accounts.create();
  const writer = await apiSignUp(writerAccount);
  const secret = uniqueWord("secret");
  const marker = uniqueWord("body");
  const openTitle = `Open ${uniqueWord("o")}`;
  const sentence = `The lamps went out one by one ${marker} along the pier.`;

  const make = async (title: string, extra: { visibility?: "public" | "private"; adult?: boolean; language?: "tr" | "en"; description?: string } = {}) => {
    const bookId = await writer.convex.mutation(api.books.create, { title, visibility: extra.visibility ?? "public", adult: extra.adult, language: extra.language, description: extra.description });
    const chapterId = await writer.convex.mutation(api.chapters.create, { bookId, title: `${title} one`, content: doc(`${sentence} ${title}`), status: "published" });
    return { bookId, chapterId };
  };
  const open = await make(openTitle, { language: "en", description: "A pier, a lamplighter and the night's last boat." });
  const draft = await writer.convex.mutation(api.chapters.create, { bookId: open.bookId, title: `Draft ${secret}`, content: doc("Not yet."), status: "draft" });
  const hidden = await make(`Private ${secret}`, { visibility: "private" });
  const adult = await make(`Adult ${secret}`, { adult: true });
  const trashed = await make(`Trashed ${secret}`);
  await writer.convex.mutation(api.books.remove, { bookId: trashed.bookId });
  const listTitle = `List ${uniqueWord("l")}`;
  const listId = await writer.convex.mutation(api.readingLists.create, { title: listTitle, visibility: "public", description: "Lamps and piers." });
  await writer.convex.mutation(api.readingLists.addBook, { listId, bookId: open.bookId });
  return { writer, writerAccount, secret, marker, sentence, openTitle, listTitle, listId, open, draft, hidden, adult, trashed };
}

test.describe("what a search engine sees", () => {
  test("an open writing has its own title, description, canonical address, card and structured data", async ({ request, accounts }) => {
    const w = await world(accounts);
    const page = await html(request, `/book/${w.open.bookId}`);

    expect(title(page)).toBe(`${w.openTitle} | Booktions`);
    expect(meta(page, "description")).toBe("A pier, a lamplighter and the night's last boat.");
    expect(meta(page, "robots")).toBe("index, follow");
    expect(canonical(page)).toBe(`${SITE_URL}/book/${w.open.bookId}`);
    expect(meta(page, "og:title")).toBe(`${w.openTitle} | Booktions`);
    expect(meta(page, "og:type")).toBe("book");
    expect(meta(page, "og:url")).toBe(`${SITE_URL}/book/${w.open.bookId}`);
    expect(meta(page, "og:image")).toContain(`/book/${w.open.bookId}/opengraph-image`);
    expect(meta(page, "twitter:card")).toBe("summary_large_image");
    expect(meta(page, "twitter:image")).toContain(`/book/${w.open.bookId}/twitter-image`);

    const data = jsonLd(page);
    expect(types(data)).toEqual(expect.arrayContaining(["Book", "BreadcrumbList"]));
    expect(nodeOfType(data, "Book")).toMatchObject({ name: w.openTitle, url: `${SITE_URL}/book/${w.open.bookId}`, inLanguage: "en", author: { "@type": "Person", name: w.writerAccount.username } });
    // The writing's chapters are not part of the writing's own structured data.
    expect(JSON.stringify(data)).not.toContain(w.marker);

    const card = await request.get(`/book/${w.open.bookId}/opengraph-image`);
    expect(card.status()).toBe(200);
    expect(card.headers()["content-type"]).toBe("image/png");
    expect([...(await card.body()).subarray(0, 4)]).toEqual(PNG);
  });

  test("a chapter is named after itself and its writing, carries its dates and length, and none of its text", async ({ request, accounts }) => {
    const w = await world(accounts);
    const path = `/book/${w.open.bookId}/chapter/${w.open.chapterId}`;
    const page = await html(request, path);

    expect(title(page)).toBe(`${w.openTitle} one — ${w.openTitle} | Booktions`);
    // The description is the chapter's first lines.
    expect(meta(page, "description")).toContain("The lamps went out one by one");
    expect(meta(page, "description")!.length).toBeLessThanOrEqual(155);
    expect(meta(page, "robots")).toBe("index, follow");
    expect(canonical(page)).toBe(`${SITE_URL}${path}`);
    expect(meta(page, "og:type")).toBe("article");
    expect(meta(page, "og:image")).toContain(`${path}/opengraph-image`);

    const chapter = nodeOfType(jsonLd(page), "Chapter");
    expect(chapter).toMatchObject({ name: `${w.openTitle} one`, inLanguage: "en", isPartOf: { name: w.openTitle } });
    expect(chapter.wordCount).toBeGreaterThan(0);
    expect(chapter.datePublished).toMatch(/^\d{4}-\d{2}-\d{2}T/u);
    expect(chapter.dateModified).toMatch(/^\d{4}-\d{2}-\d{2}T/u);
    // No full text in the structured data.
    for (const block of jsonLd(page)) expect(JSON.stringify(block)).not.toContain(w.marker);

    const card = await request.get(`${path}/opengraph-image`);
    expect(card.status()).toBe(200);
    expect(card.headers()["content-type"]).toBe("image/png");
  });

  test("a chapter paired with another writing's address is not for search engines", async ({ request, accounts }) => {
    const w = await world(accounts);
    const page = await html(request, `/book/${w.hidden.bookId}/chapter/${w.open.chapterId}`);
    expect(meta(page, "robots")).toBe("noindex, nofollow");
    expect(page).not.toContain(w.openTitle);
  });

  test("the sitemap lists the open writing, its published chapters, its writer and the open list, and none of what is private, in the trash, a draft or +18", async ({ request, accounts }) => {
    const w = await world(accounts);
    // The sitemap shares its build for a few seconds, so what was just made may take a moment to show.
    await expect
      .poll(async () => (await sitemapPaths(request)).paths, { timeout: 30_000, intervals: [1_000, 2_000, 3_000] })
      .toContain(`/book/${w.open.bookId}`);
    const { parts, paths } = await sitemapPaths(request);

    expect(parts[0]).toMatch(/^\/sitemaps\/sitemap\/0\.xml$/u);
    expect(paths).toEqual(
      expect.arrayContaining([
        "/",
        "/discover",
        `/book/${w.open.bookId}`,
        `/book/${w.open.bookId}/chapter/${w.open.chapterId}`,
        `/profile/${w.writer.userId}`,
        `/lists/${w.listId}`,
      ]),
    );
    const everything = paths.join(" ");
    for (const hiddenId of [w.hidden.bookId, w.hidden.chapterId, w.adult.bookId, w.adult.chapterId, w.trashed.bookId, w.trashed.chapterId, w.draft]) {
      expect(everything).not.toContain(hiddenId);
    }
    for (const page of ["/sign-in", "/search", "/membership", "/my-writing"]) expect(paths).not.toContain(page);
    // Each address is on the site's own domain.
    const index = await (await request.get("/sitemap.xml")).text();
    expect(index).toContain(`${SITE_URL}/sitemaps/sitemap/0.xml`);
    const part = await (await request.get(parts[0])).text();
    expect(part).toContain(`<loc>${SITE_URL}/book/${w.open.bookId}</loc>`);
    expect(part).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}T/u);
  });

  test("a private writing says noindex, shows nothing of itself, and has a plain card", async ({ request, accounts }) => {
    const w = await world(accounts);
    for (const path of [`/book/${w.hidden.bookId}`, `/book/${w.hidden.bookId}/chapter/${w.hidden.chapterId}`]) {
      const page = await html(request, path);
      expect(meta(page, "robots"), path).toBe("noindex, nofollow");
      expect(canonical(page), path).toBeNull();
      expect(page, path).not.toContain(w.secret);
      expect(jsonLd(page), path).toEqual([]);
    }
    const card = await request.get(`/book/${w.hidden.bookId}/opengraph-image`);
    expect(card.status()).toBe(200);
    expect(card.headers()["content-type"]).toBe("image/png");
  });

  test("a writing in the trash is the same as a private one", async ({ request, accounts }) => {
    const w = await world(accounts);
    const page = await html(request, `/book/${w.trashed.bookId}`);
    expect(meta(page, "robots")).toBe("noindex, nofollow");
    expect(page).not.toContain(w.secret);
    expect(jsonLd(page)).toEqual([]);
  });

  test("a +18 writing keeps the generic card, says it is for adults, is kept out of search and has no structured data", async ({ request, accounts }) => {
    const w = await world(accounts);
    for (const path of [`/book/${w.adult.bookId}`, `/book/${w.adult.bookId}/chapter/${w.adult.chapterId}`]) {
      const page = await html(request, path);
      expect(meta(page, "robots"), path).toBe("noindex, nofollow");
      expect(meta(page, "rating"), path).toBe("adult");
      expect(title(page), path).toBe(`${t("Yetişkinlere göre bir yazı")} | Booktions`);
      expect(page, path).not.toContain(w.secret);
      expect(page, path).not.toContain(w.marker);
      expect(jsonLd(page), path).toEqual([]);
    }
  });

  test("a writer and a reading list have their own metadata, structured data and cards", async ({ request, accounts }) => {
    const w = await world(accounts);

    const profile = await html(request, `/profile/${w.writer.userId}`);
    expect(title(profile)).toBe(`@${w.writerAccount.username} | Booktions`);
    expect(meta(profile, "robots")).toBe("index, follow");
    expect(canonical(profile)).toBe(`${SITE_URL}/profile/${w.writer.userId}`);
    expect(types(jsonLd(profile))).toContain("ProfilePage");
    expect(meta(profile, "og:image")).toContain(`/profile/${w.writer.userId}/opengraph-image`);

    const list = await html(request, `/lists/${w.listId}`);
    expect(title(list)).toBe(`${w.listTitle} | Booktions`);
    expect(meta(list, "description")).toBe("Lamps and piers.");
    expect(meta(list, "robots")).toBe("index, follow");
    expect(canonical(list)).toBe(`${SITE_URL}/lists/${w.listId}`);
    const itemList = nodeOfType(jsonLd(list), "ItemList");
    expect(itemList.numberOfItems).toBe(1);
    expect(JSON.stringify(itemList)).toContain(w.openTitle);
    expect(JSON.stringify(itemList)).not.toContain(w.secret);

    for (const path of [`/profile/${w.writer.userId}/opengraph-image`, `/lists/${w.listId}/opengraph-image`, `/lists/${w.listId}/twitter-image`]) {
      const card = await request.get(path);
      expect(card.status(), path).toBe(200);
      expect(card.headers()["content-type"], path).toBe("image/png");
    }
  });

  test("a private reading list is not for search engines and does not show its title", async ({ request, accounts }) => {
    const w = await world(accounts);
    const secretList = await w.writer.convex.mutation(api.readingLists.create, { title: `Hidden ${w.secret}`, visibility: "private" });
    const page = await html(request, `/lists/${secretList}`);
    expect(meta(page, "robots")).toBe("noindex, nofollow");
    expect(page).not.toContain(w.secret);
    await expect.poll(async () => (await sitemapPaths(request)).paths.join(" ")).not.toContain(secretList);
  });

  test("the landing page, discover and the legal pages each have their own title, description and canonical address", async ({ request }) => {
    const landing = await html(request, "/");
    expect(meta(landing, "robots")).toBe("index, follow");
    expect(canonical(landing)).toMatch(new RegExp(`^${SITE_URL}/?$`, "u"));
    expect(types(jsonLd(landing))).toEqual(expect.arrayContaining(["Organization", "WebSite"]));
    expect(nodeOfType(jsonLd(landing), "WebSite")).toMatchObject({ potentialAction: { "@type": "SearchAction" } });

    const seen = new Set<string>();
    for (const [path, name] of [["/discover", "Discover"], ["/books", "Books"], ["/terms", "Terms of Use"], ["/privacy", "Privacy Policy"]] as const) {
      const page = await html(request, path);
      expect(title(page), path).toBe(`${name} | Booktions`);
      expect(meta(page, "description")!.length, path).toBeLessThanOrEqual(155);
      expect(meta(page, "robots"), path).toBe("index, follow");
      expect(canonical(page), path).toBe(`${SITE_URL}${path}`);
      expect(meta(page, "og:image"), path).toBeTruthy();
      seen.add(meta(page, "description")!);
    }
    // Every description is its own.
    expect(seen.size).toBe(4);
  });

  test("search, sign-in and the private screens are noindex", async ({ request }) => {
    for (const path of ["/search", "/sign-in"]) {
      const page = await html(request, path);
      expect(meta(page, "robots"), path).toBe("noindex, follow");
      expect(canonical(page), path).toBeNull();
    }
    // The writer's desk sends a visitor to sign in; the sign-in page it lands on is noindex.
    const desk = await request.get("/my-writing", { maxRedirects: 5 });
    expect(await desk.text()).toContain('content="noindex');
  });

  test("robots.txt closes the private areas, opens the public ones and points to the sitemap", async ({ request }) => {
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toContain(`Sitemap: ${SITE_URL}/sitemap.xml`);
    for (const path of ["/api/", "/admin", "/account", "/my-writing", "/membership", "/support", "/groups", "/rooms", "/world", "/book/*/write"]) {
      expect(robots, path).toContain(`Disallow: ${path}`);
    }
    expect(robots).toContain("Allow: /");
    expect(robots).not.toMatch(/Disallow: \/book\/\s*$/mu);
    expect(robots).not.toMatch(/Disallow: \/profile/u);
  });
});

test.describe("a shared quote", () => {
  const SENTENCE_START = "The lamps went out one by one";

  async function shareQuote(w: { open: { chapterId: Id<"chapters"> } }, accounts: Accounts, quote = SENTENCE_START) {
    const reader = await apiSignUp(accounts.create());
    const quoteId = await reader.convex.mutation(api.quotes.share, { chapterId: w.open.chapterId, quote });
    return { reader, quoteId };
  }

  test("its permalink shows the words and where they come from, has structured data and a PNG card", async ({ page, request, accounts }) => {
    const w = await world(accounts);
    const { quoteId } = await shareQuote(w, accounts);
    const path = `/quote/${quoteId}`;

    // What the crawler sees.
    const source = await html(request, path);
    expect(meta(source, "robots")).toBe("index, follow");
    expect(canonical(source)).toBe(`${SITE_URL}${path}`);
    expect(title(source)).toContain(SENTENCE_START);
    expect(title(source)).toContain(w.openTitle);
    expect(meta(source, "description")).toContain(SENTENCE_START);
    expect(meta(source, "og:image")).toContain(`${path}/opengraph-image`);
    expect(types(jsonLd(source))).toContain("Quotation");
    expect(nodeOfType(jsonLd(source), "Quotation")).toMatchObject({ text: SENTENCE_START, url: `${SITE_URL}${path}`, isBasedOn: { name: w.openTitle } });

    // What a reader sees.
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`“${SENTENCE_START}”`);
    await expect(page.getByRole("link", { name: w.openTitle }).first()).toHaveAttribute("href", `/book/${w.open.bookId}`);
    await expect(page.getByRole("link", { name: t("Bölümü oku") })).toHaveAttribute("href", `/book/${w.open.bookId}/chapter/${w.open.chapterId}`);
    await expect(page.getByRole("link", { name: t("Kitabı oku") })).toHaveAttribute("href", `/book/${w.open.bookId}`);
    await expect(page.getByRole("button", { name: new RegExp(t("Paylaş")) })).toBeVisible();

    // The card.
    for (const image of ["opengraph-image", "twitter-image"]) {
      const card = await request.get(`${path}/${image}`);
      expect(card.status(), image).toBe(200);
      expect(card.headers()["content-type"], image).toBe("image/png");
      expect([...(await card.body()).subarray(0, 4)], image).toEqual(PNG);
    }
  });

  test("it is not found when nothing is shared, and when the writing stops being open", async ({ page, request, accounts }) => {
    const w = await world(accounts);
    const { reader, quoteId } = await shareQuote(w, accounts);
    const unshared = await reader.convex.mutation(api.quotes.add, { chapterId: w.open.chapterId, quote: "pier", before: "" });

    const gone = async (id: string) => {
      const source = await html(request, `/quote/${id}`);
      expect(meta(source, "robots")).toContain("noindex");
      expect(source).not.toContain(SENTENCE_START);
      expect(jsonLd(source)).toEqual([]);
      await page.goto(`/quote/${id}`);
      await expect(page.getByText(t("Bu sayfa bulunamadı"))).toBeVisible();
      await expect(page.getByText(SENTENCE_START)).toHaveCount(0);
    };

    await gone(unshared);
    await gone("not-a-quote-id");

    // Closing the writing takes the quote's page down; opening it again brings it back.
    await w.writer.convex.mutation(api.books.update, { bookId: w.open.bookId, visibility: "private" });
    await gone(quoteId);
    const card = await request.get(`/quote/${quoteId}/opengraph-image`);
    expect(card.status()).toBe(200);
    await w.writer.convex.mutation(api.books.update, { bookId: w.open.bookId, visibility: "public" });
    await expect.poll(async () => meta(await html(request, `/quote/${quoteId}`), "robots")).toBe("index, follow");
  });

  test("a quote from a +18 writing cannot be shared at all", async ({ accounts }) => {
    const w = await world(accounts);
    const reader = await apiSignUp(accounts.create());
    await expect(reader.convex.mutation(api.quotes.share, { chapterId: w.adult.chapterId, quote: SENTENCE_START })).rejects.toThrow();
    await expect(reader.convex.mutation(api.quotes.share, { chapterId: w.hidden.chapterId, quote: SENTENCE_START })).rejects.toThrow();
  });

  test("a reader selects a passage, shares it from the quote card and the address opens the quote", async ({ page, accounts }) => {
    const w = await world(accounts);
    const reader = accounts.create();
    // A browser with a share sheet: record what it was asked to share.
    await page.addInitScript(recordShares);
    await signUp(page, reader);
    await page.goto(`/book/${w.open.bookId}/chapter/${w.open.chapterId}`);
    await expect(page.getByText(w.marker).first()).toBeVisible();

    await page.evaluate((wanted) => {
      const root = document.querySelector(".ProseMirror")!;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const at = (node as Text).data.indexOf(wanted);
        if (at < 0) continue;
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + wanted.length);
        const selection = window.getSelection()!;
        selection.removeAllRanges();
        selection.addRange(range);
        return;
      }
    }, SENTENCE_START);
    await page.getByRole("button", { name: new RegExp(t("Alıntı kartı")) }).click();

    const dialog = page.getByRole("dialog", { name: t("Alıntı kartı") });
    await expect(dialog.getByText(`“${SENTENCE_START}”`)).toBeVisible();
    await dialog.getByRole("button", { name: new RegExp(t("Paylaş")) }).click();

    await expect.poll(() => page.evaluate(() => window.shared.length)).toBe(1);
    const [shared] = await page.evaluate(() => window.shared);
    expect(shared.url).toMatch(new RegExp(`^${SITE_URL}/quote/[a-z0-9]+$`, "u"));
    expect(shared.title).toContain(SENTENCE_START);

    // The address is the page of that quote.
    await page.goto(new URL(shared.url!).pathname);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`“${SENTENCE_START}”`);
  });
});

test.describe("the share button", () => {
  async function openBook(page: Page, accounts: Accounts) {
    const w = await world(accounts);
    await page.goto(`/book/${w.open.bookId}`);
    await expect(page.getByRole("heading", { level: 1, name: w.openTitle })).toBeVisible();
    return w;
  }

  test("without a share sheet it offers copy link and the networks, all on the canonical address", async ({ page, context, accounts }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.addInitScript(() => Object.defineProperty(navigator, "share", { configurable: true, value: undefined }));
    const w = await openBook(page, accounts);
    const address = `${SITE_URL}/book/${w.open.bookId}`;

    await page.getByRole("button", { name: new RegExp(t("Paylaş")) }).click();
    const menu = page.getByRole("list", { name: t("Paylaşma seçenekleri") });
    await expect(menu.getByRole("link")).toHaveText(["X", "WhatsApp", "Telegram", "Facebook", t("E-posta")]);
    for (const name of ["X", "WhatsApp", "Telegram", "Facebook"]) {
      const href = (await menu.getByRole("link", { name }).getAttribute("href"))!;
      expect(decodeURIComponent(href), name).toContain(address);
      expect(href, name).not.toMatch(/utm_/u);
    }

    await menu.getByRole("button", { name: t("Bağlantıyı kopyala") }).click();
    await expect(page.getByText(t("Bağlantı kopyalandı."))).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(address);
  });

  test("with a share sheet it opens that with the canonical address, not the page's own", async ({ page, accounts }) => {
    await page.addInitScript(recordShares);
    const w = await openBook(page, accounts);
    await page.getByRole("button", { name: new RegExp(t("Paylaş")) }).click();
    await expect.poll(() => page.evaluate(() => window.shared)).toEqual([{ title: w.openTitle, url: `${SITE_URL}/book/${w.open.bookId}` }]);
  });
});

// Pages that exist to be crawled must not be hidden by the proxy.
test("a signed-out visitor can open the open pages and the cards without being sent to sign in", async ({ request, accounts }) => {
  const w = await world(accounts);
  const quote = await (await apiSignUp(accounts.create())).convex.mutation(api.quotes.share, { chapterId: w.open.chapterId, quote: "The lamps went out" });
  const open: [string, string][] = [
    [`/book/${w.open.bookId}`, "text/html"],
    [`/book/${w.open.bookId}/chapter/${w.open.chapterId}`, "text/html"],
    [`/profile/${w.writer.userId}`, "text/html"],
    [`/lists/${w.listId}`, "text/html"],
    [`/quote/${quote}`, "text/html"],
    [`/book/${w.open.bookId}/twitter-image`, "image/png"],
    [`/book/${w.open.bookId}/chapter/${w.open.chapterId}/twitter-image`, "image/png"],
    [`/profile/${w.writer.userId}/twitter-image`, "image/png"],
    [`/quote/${quote}/twitter-image`, "image/png"],
    ["/sitemap.xml", "application/xml"],
    ["/sitemaps/sitemap/0.xml", "application/xml"],
    ["/robots.txt", "text/plain"],
    ["/llms.txt", "text/plain"],
  ];
  for (const [path, type] of open) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(200);
    expect(response.headers()["content-type"], path).toContain(type);
  }
  // The writer's screens still ask for a sign-in.
  for (const path of [`/book/${w.open.bookId}/write`, `/book/${w.open.bookId}/stats`, "/my-writing", "/my-quotes"]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBeGreaterThanOrEqual(300);
    expect(response.status(), path).toBeLessThan(400);
    expect(response.headers().location, path).toContain("/sign-in");
  }
});

