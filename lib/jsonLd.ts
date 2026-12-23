import type { BookShare, ListShare, ProfileShare, QuoteShare } from "@/lib/shareMeta";
import { SITE_NAME, SITE_TEXT, SITE_URL, absoluteUrl } from "@/lib/site";
import { trimDescription } from "@/lib/seo";

// Structured data (schema.org, JSON-LD) for the open pages, built from the
// same loaders as their metadata (lib/shareMeta.ts). It only ever names what
// a link preview may: a +18 writing never gets any (the pages skip it), and
// a chapter's words are never in it — a search engine reads the page itself.

const ORGANIZATION_ID = `${SITE_URL}/#organization`;
const WEBSITE_ID = `${SITE_URL}/#website`;

const iso = (time: number) => new Date(time).toISOString();

// One thing described by schema.org data, and a page's data when it describes
// several (a writing and its breadcrumb).
export type JsonLdNode = Record<string, unknown>;
export interface JsonLdGraph {
  "@context": string;
  "@graph": JsonLdNode[];
}

// The site, its search box and its publisher: the home page's data.
export function siteJsonLd(): JsonLdGraph {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": ORGANIZATION_ID,
        name: SITE_NAME,
        url: SITE_URL,
        logo: absoluteUrl("/icon-512.png"),
        description: SITE_TEXT.en.description,
      },
      {
        "@type": "WebSite",
        "@id": WEBSITE_ID,
        name: SITE_NAME,
        url: SITE_URL,
        inLanguage: ["tr", "en"],
        description: SITE_TEXT.en.description,
        publisher: { "@id": ORGANIZATION_ID },
        potentialAction: {
          "@type": "SearchAction",
          target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/search?q={search_term_string}` },
          "query-input": "required name=search_term_string",
        },
      },
      {
        "@type": "SoftwareApplication",
        name: SITE_NAME,
        url: SITE_URL,
        applicationCategory: "LifestyleApplication",
        operatingSystem: "Web",
        description: SITE_TEXT.en.description,
        offers: { "@type": "Offer", price: "0", priceCurrency: "TRY" },
      },
    ],
  };
}

export function breadcrumbJsonLd(trail: { name: string; path: string }[]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: trail.map((step, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: step.name,
      item: absoluteUrl(step.path),
    })),
  };
}

function person(name: string | null, authorId: string | null) {
  if (!name) return undefined;
  return { "@type": "Person", name, ...(authorId ? { url: absoluteUrl(`/profile/${authorId}`) } : {}) };
}

// A writing's page: the work, its writer and where it sits on the site.
// `title` and `description` are what the page itself shows (already in the
// reader's language where they are catalog text).
export function bookJsonLd(book: BookShare): JsonLdGraph {
  const path = `/book/${book.id}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": book.kindKey === "book" ? "Book" : "CreativeWork",
        "@id": `${absoluteUrl(path)}#work`,
        name: book.title,
        url: absoluteUrl(path),
        ...(book.description ? { description: trimDescription(book.description) } : {}),
        ...(book.language ? { inLanguage: book.language } : {}),
        author: person(book.author, book.authorId),
        datePublished: iso(book.createdAt),
        dateModified: iso(book.updatedAt),
        isAccessibleForFree: true,
        image: absoluteUrl(`${path}/opengraph-image`),
        publisher: { "@id": ORGANIZATION_ID },
      },
      breadcrumbJsonLd([
        { name: SITE_NAME, path: "/" },
        { name: book.title, path },
      ]),
    ],
  };
}

export type ChapterJsonLdInput = {
  id: string;
  title: string;
  words: number | null;
  author: string | null;
  createdAt: number;
  updatedAt: number;
  book: BookShare;
};

// A chapter: a part of its writing, with its dates, length and language. The
// text itself is not here.
export function chapterJsonLd(chapter: ChapterJsonLdInput): JsonLdGraph {
  const { book } = chapter;
  const bookPath = `/book/${book.id}`;
  const path = `${bookPath}/chapter/${chapter.id}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Chapter",
        "@id": `${absoluteUrl(path)}#chapter`,
        name: chapter.title,
        url: absoluteUrl(path),
        ...(book.language ? { inLanguage: book.language } : {}),
        ...(chapter.words !== null ? { wordCount: chapter.words } : {}),
        author: person(chapter.author, null),
        datePublished: iso(chapter.createdAt),
        dateModified: iso(chapter.updatedAt),
        isAccessibleForFree: true,
        isPartOf: { "@type": book.kindKey === "book" ? "Book" : "CreativeWork", "@id": `${absoluteUrl(bookPath)}#work`, name: book.title, url: absoluteUrl(bookPath) },
        publisher: { "@id": ORGANIZATION_ID },
      },
      breadcrumbJsonLd([
        { name: SITE_NAME, path: "/" },
        { name: book.title, path: bookPath },
        { name: chapter.title, path },
      ]),
    ],
  };
}

// A writer's page: who they are and what they have open.
export function profileJsonLd(profile: ProfileShare) {
  const path = `/profile/${profile.id}`;
  return {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    url: absoluteUrl(path),
    dateCreated: iso(profile.createdAt),
    mainEntity: {
      "@type": "Person",
      "@id": `${absoluteUrl(path)}#person`,
      name: profile.name,
      alternateName: `@${profile.username}`,
      url: absoluteUrl(path),
      ...(profile.bio ? { description: trimDescription(profile.bio) } : {}),
    },
  };
}

// A reading list: an ordered list of the writings a search engine may name.
export function listJsonLd(list: ListShare): JsonLdGraph {
  const path = `/lists/${list.id}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "ItemList",
        "@id": `${absoluteUrl(path)}#list`,
        name: list.title,
        url: absoluteUrl(path),
        ...(list.description ? { description: trimDescription(list.description) } : {}),
        dateModified: iso(list.updatedAt),
        numberOfItems: list.books.length,
        itemListElement: list.books.map((book, index) => ({
          "@type": "ListItem",
          position: index + 1,
          url: absoluteUrl(`/book/${book.id}`),
          name: book.title,
        })),
        author: person(list.owner, list.ownerId),
      },
      breadcrumbJsonLd([
        { name: SITE_NAME, path: "/" },
        { name: list.title, path },
      ]),
    ],
  };
}

// A shared passage: the words, whose they are and where they come from.
export function quotationJsonLd(quote: QuoteShare) {
  const path = `/quote/${quote.id}`;
  const chapterPath = `/book/${quote.bookId}/chapter/${quote.chapterId}`;
  return {
    "@context": "https://schema.org",
    "@type": "Quotation",
    "@id": `${absoluteUrl(path)}#quotation`,
    url: absoluteUrl(path),
    text: quote.quote,
    ...(quote.language ? { inLanguage: quote.language } : {}),
    creator: person(quote.author, quote.authorId),
    datePublished: iso(quote.sharedAt),
    isPartOf: { "@type": "Chapter", name: quote.chapterTitle, url: absoluteUrl(chapterPath) },
    isBasedOn: { "@type": "CreativeWork", name: quote.bookTitle, url: absoluteUrl(`/book/${quote.bookId}`) },
  };
}
