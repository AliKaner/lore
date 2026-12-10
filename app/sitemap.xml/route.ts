import { sitemapSegments } from "@/lib/sitemap";
import { absoluteUrl } from "@/lib/site";

// The sitemap index: the one address search engines are given (robots.txt),
// listing the sitemap files of app/sitemaps/sitemap.ts. Rebuilt once a day.
export const revalidate = 86400;

export async function GET() {
  const segments = await sitemapSegments();
  const files = Array.from({ length: segments }, (_, id) => `<sitemap><loc>${absoluteUrl(`/sitemaps/sitemap/${id}.xml`)}</loc></sitemap>`);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${files.join("\n")}\n</sitemapindex>\n`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}
