import { describe, expect, test } from "vitest";
import { bookJsonLd, breadcrumbJsonLd, chapterJsonLd, listJsonLd, profileJsonLd, quotationJsonLd, siteJsonLd, type JsonLdGraph, type JsonLdNode } from "@/lib/jsonLd";
import { jsonLdString } from "@/lib/seo";
import type { BookShare } from "@/lib/shareMeta";
import { SITE_URL } from "@/lib/site";

const book = (extra: Partial<BookShare> = {}): BookShare => ({
  id: "b1",
  title: "Rüzgârın Ezgisi",
  description: "İki şarkı sözü.",
  kind: "Kitap",
  kindKey: "book",
  author: "can_sair",
  authorId: "u1",
  language: "tr",
  createdAt: Date.UTC(2026, 11, 1),
  updatedAt: Date.UTC(2026, 11, 9),
  classic: false,
  adult: false,
  ...extra,
});

const graph = (data: JsonLdGraph, type: string) => {
  const node = data["@graph"].find((candidate) => candidate["@type"] === type);
  if (!node) throw new Error(`no ${type} in the graph`);
  return node;
};

const stepNames = (breadcrumb: JsonLdNode) => {
  const steps = breadcrumb.itemListElement;
  return Array.isArray(steps) ? steps.map((step) => step.name) : [];
};

// Whatever the builders produce must survive being put in a script tag.
const asScript = (data: unknown): JsonLdNode => {
  const text = jsonLdString(data);
  expect(text).not.toContain("<");
  const parsed: JsonLdNode = JSON.parse(text);
  return parsed;
};

describe("the site", () => {
  const data = siteJsonLd();

  test("names the organisation, the website with its search box, and the app", () => {
    expect(data["@graph"].map((node) => node["@type"])).toEqual(["Organization", "WebSite", "SoftwareApplication"]);
    const site = graph(data, "WebSite");
    expect(site.potentialAction).toMatchObject({
      "@type": "SearchAction",
      target: { urlTemplate: `${SITE_URL}/search?q={search_term_string}` },
      "query-input": "required name=search_term_string",
    });
    expect(site.publisher).toEqual({ "@id": `${SITE_URL}/#organization` });
    expect(graph(data, "Organization")).toMatchObject({ "@id": `${SITE_URL}/#organization`, url: SITE_URL });
  });

  test("is valid JSON in a script tag", () => {
    expect(asScript(data)["@context"]).toBe("https://schema.org");
  });
});

describe("a writing", () => {
  test("a book is a Book by a Person, with its language, dates and a breadcrumb", () => {
    const data = bookJsonLd(book());
    expect(graph(data, "Book")).toMatchObject({
      name: "Rüzgârın Ezgisi",
      url: `${SITE_URL}/book/b1`,
      description: "İki şarkı sözü.",
      inLanguage: "tr",
      author: { "@type": "Person", name: "can_sair", url: `${SITE_URL}/profile/u1` },
      datePublished: "2026-12-01T00:00:00.000Z",
      dateModified: "2026-12-09T00:00:00.000Z",
      isAccessibleForFree: true,
      image: `${SITE_URL}/book/b1/opengraph-image`,
    });
    expect(graph(data, "BreadcrumbList").itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: "Booktions", item: `${SITE_URL}/` },
      { "@type": "ListItem", position: 2, name: "Rüzgârın Ezgisi", item: `${SITE_URL}/book/b1` },
    ]);
  });

  test("any other kind of writing is a CreativeWork", () => {
    const data = bookJsonLd(book({ kindKey: "poetry" }));
    expect(data["@graph"][0]["@type"]).toBe("CreativeWork");
  });

  test("language, description and author are left out when unknown, not guessed", () => {
    const work = bookJsonLd(book({ language: null, description: null, author: null }))["@graph"][0];
    expect(work).not.toHaveProperty("inLanguage");
    expect(work).not.toHaveProperty("description");
    expect(JSON.stringify(work)).not.toContain('"author"');
  });

  test("a long description is cut like the page's", () => {
    const work = bookJsonLd(book({ description: "kelime ".repeat(100) }))["@graph"][0];
    expect((work.description as string).length).toBeLessThanOrEqual(155);
  });

  test("a title with markup stays inert in a script tag", () => {
    const hostile = bookJsonLd(book({ title: "</script><img src=x onerror=alert(1)>" }));
    asScript(hostile);
    expect(JSON.parse(jsonLdString(hostile))["@graph"][0].name).toBe("</script><img src=x onerror=alert(1)>");
  });
});

describe("a chapter", () => {
  const input = { id: "c1", title: "Yola çıkarken", words: 26, author: "can_sair", createdAt: Date.UTC(2026, 11, 2), updatedAt: Date.UTC(2026, 11, 3), book: book() };
  const data = chapterJsonLd(input);

  test("is a Chapter that is part of its writing, with dates, length and the writing's language", () => {
    expect(graph(data, "Chapter")).toMatchObject({
      name: "Yola çıkarken",
      url: `${SITE_URL}/book/b1/chapter/c1`,
      inLanguage: "tr",
      wordCount: 26,
      author: { "@type": "Person", name: "can_sair" },
      datePublished: "2026-12-02T00:00:00.000Z",
      dateModified: "2026-12-03T00:00:00.000Z",
      isPartOf: { "@type": "Book", "@id": `${SITE_URL}/book/b1#work`, url: `${SITE_URL}/book/b1` },
    });
  });

  test("never carries the text", () => {
    const keys = JSON.stringify(data).match(/"(\w+)":/gu)!.map((key) => key.replace(/["':]/gu, ""));
    for (const forbidden of ["text", "articleBody", "content", "excerpt"]) expect(keys).not.toContain(forbidden);
  });

  test("the breadcrumb runs from the site through the writing to the chapter", () => {
    expect(stepNames(graph(data, "BreadcrumbList"))).toEqual(["Booktions", "Rüzgârın Ezgisi", "Yola çıkarken"]);
  });

  test("no word count when it is not known", () => {
    const without = chapterJsonLd({ ...input, words: null })["@graph"][0];
    expect(without).not.toHaveProperty("wordCount");
  });
});

describe("a writer, a list and a quote", () => {
  test("a profile is a ProfilePage of a Person", () => {
    const data = profileJsonLd({ id: "u1", username: "can_sair", name: "@can_sair", bio: "Şiir ve şarkı sözü.", bookCount: 2, indexable: true, createdAt: Date.UTC(2026, 11, 1) });
    expect(data).toMatchObject({
      "@type": "ProfilePage",
      url: `${SITE_URL}/profile/u1`,
      mainEntity: { "@type": "Person", name: "@can_sair", alternateName: "@can_sair", description: "Şiir ve şarkı sözü." },
    });
    expect(asScript(data)["@type"]).toBe("ProfilePage");
  });

  test("a list is an ItemList of its writings in order, counted", () => {
    const data = listJsonLd({
      id: "l1",
      title: "Kış okumaları",
      description: null,
      owner: "can_sair",
      ownerId: "u1",
      books: [
        { id: "b1", title: "Bir" },
        { id: "b2", title: "İki" },
      ],
      updatedAt: Date.UTC(2026, 11, 5),
    });
    const list = graph(data, "ItemList");
    expect(list).toMatchObject({ name: "Kış okumaları", url: `${SITE_URL}/lists/l1`, numberOfItems: 2, author: { name: "can_sair" } });
    expect(list.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, url: `${SITE_URL}/book/b1`, name: "Bir" },
      { "@type": "ListItem", position: 2, url: `${SITE_URL}/book/b2`, name: "İki" },
    ]);
    expect(list).not.toHaveProperty("description");
  });

  test("a quotation has its words, its writer, and the chapter and writing it comes from", () => {
    const data = quotationJsonLd({
      id: "q1",
      quote: "Rüzgâr alsın sözlerimi.",
      bookId: "b1",
      bookTitle: "Rüzgârın Ezgisi",
      chapterId: "c1",
      chapterTitle: "Yola çıkarken",
      kind: "Kitap",
      author: "can_sair",
      authorId: "u1",
      classic: false,
      language: "tr",
      sharedAt: Date.UTC(2026, 11, 8),
    });
    expect(data).toMatchObject({
      "@type": "Quotation",
      url: `${SITE_URL}/quote/q1`,
      text: "Rüzgâr alsın sözlerimi.",
      inLanguage: "tr",
      creator: { "@type": "Person", name: "can_sair" },
      isPartOf: { "@type": "Chapter", name: "Yola çıkarken", url: `${SITE_URL}/book/b1/chapter/c1` },
      isBasedOn: { name: "Rüzgârın Ezgisi", url: `${SITE_URL}/book/b1` },
    });
    expect(asScript(data)["@type"]).toBe("Quotation");
  });

  test("a breadcrumb numbers its steps from 1", () => {
    expect(breadcrumbJsonLd([{ name: "A", path: "/a" }, { name: "B", path: "/b" }]).itemListElement.map((s) => s.position)).toEqual([1, 2]);
  });
});
