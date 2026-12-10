import type { MetadataRoute } from "next";
import { SEGMENT_SIZE, sitemapEntries, sitemapSegments } from "@/lib/sitemap";

// The pages meant to be found: the fixed pages, open writings and their
// chapters, writers and reading lists (lib/sitemap.ts). Split into files of
// SEGMENT_SIZE addresses, served at /sitemaps/sitemap/<n>.xml and listed by
// the index at /sitemap.xml (app/sitemap.xml/route.ts), which is the address
// robots.txt gives. They live under their own segment because Next.js serves
// no /sitemap.xml of its own when a sitemap is split, and an index of ours
// cannot share that address with a split sitemap. Rebuilt once a day.
export const revalidate = 86400;

export async function generateSitemaps() {
  return Array.from({ length: await sitemapSegments() }, (_, id) => ({ id }));
}

export default async function sitemap(props: { id: Promise<string> }): Promise<MetadataRoute.Sitemap> {
  const id = Number(await props.id);
  return (await sitemapEntries()).slice(id * SEGMENT_SIZE, (id + 1) * SEGMENT_SIZE);
}
