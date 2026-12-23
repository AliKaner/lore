import type { MetadataRoute } from "next";
import { fetchQuery } from "convex/nextjs";
import { unstable_cache } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { absoluteUrl } from "@/lib/site";

// The addresses search engines are told about: the fixed pages, every open
// writing that is not +18, its published chapters, the writers who have such a
// writing and the open reading lists. What is private, in the trash, a draft
// or +18 is not here (convex/seo.ts decides, with no sign-in); the sitemap is
// rebuilt once a day (app/sitemap.ts).

type Entry = MetadataRoute.Sitemap[number];

// Dates are kept as text: the list is stored by the cache below as JSON.
const iso = (time: number) => new Date(time).toISOString();

// Most addresses in one sitemap file. Search engines accept 50,000; a smaller
// file is quicker to build and to fetch.
export const SEGMENT_SIZE = 5000;

const STATIC_PAGES: { path: string; changeFrequency: Entry["changeFrequency"]; priority: number }[] = [
  { path: "/", changeFrequency: "weekly", priority: 1 },
  { path: "/discover", changeFrequency: "daily", priority: 0.8 },
  { path: "/books", changeFrequency: "weekly", priority: 0.8 },
  { path: "/terms", changeFrequency: "yearly", priority: 0.3 },
  { path: "/privacy", changeFrequency: "yearly", priority: 0.3 },
  { path: "/llms.txt", changeFrequency: "monthly", priority: 0.3 },
  { path: "/llms-full.txt", changeFrequency: "monthly", priority: 0.3 },
];

// How many rows one request asks for, how many writings' chapters are read at
// once, and a ceiling that keeps a runaway cursor from looping for ever (it
// is far above the 50,000 addresses a sitemap index can carry).
const PAGE = 100;
const CHAPTER_PAGE = 50;
const PARALLEL_BOOKS = 8;
const MAX_PAGES = 1000;

type Page<T> = { page: T[]; isDone: boolean; continueCursor: string };

async function walk<T>(read: (cursor: string | null) => Promise<Page<T>>): Promise<T[]> {
  const rows: T[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < MAX_PAGES; i++) {
    const result: Page<T> = await read(cursor);
    rows.push(...result.page);
    if (result.isDone) break;
    cursor = result.continueCursor;
  }
  return rows;
}

// Runs `work` over `items`, a few at a time, keeping the order of the results.
async function inBatches<T, R>(items: T[], size: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(work))));
  return out;
}

async function dynamicEntries(): Promise<Entry[]> {
  const books = await walk((cursor) =>
    fetchQuery(api.seo.sitemapBooks, { paginationOpts: { numItems: PAGE, cursor } }),
  );
  const chapters = await inBatches(books, PARALLEL_BOOKS, async (book) => ({
    book,
    rows: await walk((cursor) =>
      fetchQuery(api.seo.sitemapChapters, { bookId: book.id, paginationOpts: { numItems: CHAPTER_PAGE, cursor } }),
    ),
  }));
  const lists = await walk((cursor) =>
    fetchQuery(api.seo.sitemapLists, { paginationOpts: { numItems: PAGE, cursor } }),
  );

  // A writer's page is as fresh as their newest open writing.
  const writers = new Map<Id<"users">, number>();
  for (const book of books) writers.set(book.ownerId, Math.max(writers.get(book.ownerId) ?? 0, book.updatedAt));

  return [
    ...books.map((book): Entry => ({
      url: absoluteUrl(`/book/${book.id}`),
      lastModified: iso(book.updatedAt),
      changeFrequency: "weekly",
      priority: 0.7,
    })),
    ...chapters.flatMap(({ book, rows }) =>
      rows.map((chapter): Entry => ({
        url: absoluteUrl(`/book/${book.id}/chapter/${chapter.id}`),
        lastModified: iso(chapter.updatedAt),
        changeFrequency: "monthly",
        priority: 0.6,
      })),
    ),
    ...[...writers].map(([id, updatedAt]): Entry => ({
      url: absoluteUrl(`/profile/${id}`),
      lastModified: iso(updatedAt),
      changeFrequency: "weekly",
      priority: 0.5,
    })),
    ...lists.map((list): Entry => ({
      url: absoluteUrl(`/lists/${list.id}`),
      lastModified: iso(list.updatedAt),
      changeFrequency: "weekly",
      priority: 0.5,
    })),
  ];
}

// The list is rebuilt once a day (a few seconds in development, so a writing
// just opened shows up). The backend's client asks for fresh data every time,
// which would make every request to the sitemap walk the whole database; the
// cache keeps the walk to one a day, shared by the index, every part and
// every instance. A failed walk is not cached (the cache keeps only what a
// function returns).
const REVALIDATE_SECONDS = process.env.NODE_ENV === "production" ? 86_400 : 5;
const openEntries = unstable_cache(dynamicEntries, ["sitemap-open-entries"], { revalidate: REVALIDATE_SECONDS });

// Every address, in a fixed order, so segment N of the sitemap is always the
// same slice. If the backend cannot be reached the fixed pages are still
// listed (and the problem logged).
export async function sitemapEntries(): Promise<Entry[]> {
  const fixed = STATIC_PAGES.map(
    ({ path, changeFrequency, priority }): Entry => ({ url: absoluteUrl(path), lastModified: new Date().toISOString(), changeFrequency, priority }),
  );
  try {
    return [...fixed, ...(await openEntries())];
  } catch (err) {
    // Next.js signals (dynamic rendering, redirects) must pass through.
    unstable_rethrow(err);
    console.error("sitemap: the open writings could not be listed", err);
    return fixed;
  }
}

// How many sitemap files the addresses fill: at least one.
export async function sitemapSegments(): Promise<number> {
  return Math.max(1, Math.ceil((await sitemapEntries()).length / SEGMENT_SIZE));
}
