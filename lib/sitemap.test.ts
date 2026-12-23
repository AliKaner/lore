// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import { getFunctionName } from "convex/server";

type Args = Record<string, unknown> & { paginationOpts?: { numItems: number; cursor: string | null } };
let backend: Record<string, (args: Args) => unknown> = {};
const calls: { name: string; args: Args }[] = [];
vi.mock("convex/nextjs", () => ({
  fetchQuery: async (ref: Parameters<typeof getFunctionName>[0], args: Args) => {
    const name = getFunctionName(ref);
    calls.push({ name, args });
    if (!backend[name]) throw new Error(`unexpected query ${name}`);
    return backend[name](args);
  },
}));
vi.mock("next/navigation", () => ({ unstable_rethrow: vi.fn() }));
// The data cache keeps what the function returns for `revalidate` seconds; here it just runs the function.
const cache = vi.hoisted(() => ({ keys: [] as string[][], options: [] as { revalidate?: number }[] }));
vi.mock("next/cache", () => ({
  unstable_cache: <A extends unknown[], R>(fn: (...args: A) => Promise<R>, keys: string[], options: { revalidate?: number }) => {
    cache.keys.push(keys);
    cache.options.push(options);
    return fn;
  },
}));

// A paginated answer over `rows`, `size` at a time, with a cursor that is the offset.
function paged<T>(rows: T[], size: number) {
  return (args: Args) => {
    const start = Number(args.paginationOpts?.cursor ?? 0);
    const end = start + size;
    return { page: rows.slice(start, end), isDone: end >= rows.length, continueCursor: String(end) };
  };
}

async function load() {
  vi.resetModules();
  return await import("./sitemap");
}

const day = (n: number) => Date.UTC(2026, 11, n);

beforeEach(() => {
  backend = {};
  calls.length = 0;
  cache.keys.length = 0;
  cache.options.length = 0;
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const SITE = "https://booktions.com";

describe("sitemap entries", () => {
  test("fixed pages first, then writings, their chapters, writers and lists", async () => {
    backend["seo:sitemapBooks"] = paged([{ id: "b1", ownerId: "u1", updatedAt: day(3) }], 100);
    backend["seo:sitemapChapters"] = paged([{ id: "c1", updatedAt: day(2) }], 100);
    backend["seo:sitemapLists"] = paged([{ id: "l1", updatedAt: day(4) }], 100);
    const { sitemapEntries } = await load();
    const urls = (await sitemapEntries()).map((entry) => entry.url);
    expect(urls.slice(0, 7)).toEqual([`${SITE}/`, `${SITE}/discover`, `${SITE}/books`, `${SITE}/terms`, `${SITE}/privacy`, `${SITE}/llms.txt`, `${SITE}/llms-full.txt`]);
    expect(urls.slice(7)).toEqual([`${SITE}/book/b1`, `${SITE}/book/b1/chapter/c1`, `${SITE}/profile/u1`, `${SITE}/lists/l1`]);
  });

  test("pages that must stay out of search engines are not listed", async () => {
    backend["seo:sitemapBooks"] = paged([], 100);
    backend["seo:sitemapLists"] = paged([], 100);
    const { sitemapEntries } = await load();
    const urls = (await sitemapEntries()).map((entry) => entry.url).join(" ");
    for (const path of ["/sign-in", "/search", "/membership", "/my-writing", "/account", "/quote/"]) expect(urls).not.toContain(path);
  });

  test("each entry has the date it last changed", async () => {
    backend["seo:sitemapBooks"] = paged([{ id: "b1", ownerId: "u1", updatedAt: day(3) }], 100);
    backend["seo:sitemapChapters"] = paged([{ id: "c1", updatedAt: day(2) }], 100);
    backend["seo:sitemapLists"] = paged([{ id: "l1", updatedAt: day(4) }], 100);
    const { sitemapEntries } = await load();
    const entries = await sitemapEntries();
    const dated = (path: string) => entries.find((entry) => entry.url === `${SITE}${path}`)?.lastModified;
    expect(dated("/book/b1")).toBe(new Date(day(3)).toISOString());
    expect(dated("/book/b1/chapter/c1")).toBe(new Date(day(2)).toISOString());
    expect(dated("/lists/l1")).toBe(new Date(day(4)).toISOString());
  });

  test("a writer is listed once, as fresh as their newest writing", async () => {
    backend["seo:sitemapBooks"] = paged(
      [
        { id: "b1", ownerId: "u1", updatedAt: day(3) },
        { id: "b2", ownerId: "u1", updatedAt: day(9) },
        { id: "b3", ownerId: "u2", updatedAt: day(1) },
      ],
      100,
    );
    backend["seo:sitemapChapters"] = paged([], 100);
    backend["seo:sitemapLists"] = paged([], 100);
    const { sitemapEntries } = await load();
    const entries = await sitemapEntries();
    const profiles = entries.filter((entry) => entry.url.includes("/profile/"));
    expect(profiles.map((entry) => entry.url)).toEqual([`${SITE}/profile/u1`, `${SITE}/profile/u2`]);
    expect(profiles[0].lastModified).toBe(new Date(day(9)).toISOString());
  });

  test("follows the cursor through every page of writings, chapters and lists", async () => {
    const books = Array.from({ length: 250 }, (_, i) => ({ id: `b${i}`, ownerId: "u1", updatedAt: day(1) }));
    backend["seo:sitemapBooks"] = paged(books, 100);
    backend["seo:sitemapChapters"] = (args) =>
      args.bookId === "b0" ? paged(Array.from({ length: 120 }, (_, i) => ({ id: `c${i}`, updatedAt: day(1) })), 50)(args) : { page: [], isDone: true, continueCursor: "" };
    backend["seo:sitemapLists"] = paged(Array.from({ length: 130 }, (_, i) => ({ id: `l${i}`, updatedAt: day(1) })), 100);
    const { sitemapEntries } = await load();
    const urls = (await sitemapEntries()).map((entry) => entry.url);
    expect(urls.filter((url) => /\/book\/b\d+$/u.test(url))).toHaveLength(250);
    expect(urls.filter((url) => url.includes("/chapter/"))).toHaveLength(120);
    expect(urls.filter((url) => url.includes("/lists/"))).toHaveLength(130);
    expect(calls.filter((c) => c.name === "seo:sitemapBooks")).toHaveLength(3);
    expect(calls.filter((c) => c.name === "seo:sitemapChapters" && c.args.bookId === "b0")).toHaveLength(3);
  });

  test("asks for small pages and never reads more than a few writings' chapters at once", async () => {
    let running = 0;
    let peak = 0;
    backend["seo:sitemapBooks"] = paged(Array.from({ length: 40 }, (_, i) => ({ id: `b${i}`, ownerId: "u1", updatedAt: day(1) })), 100);
    backend["seo:sitemapChapters"] = async () => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 2));
      running--;
      return { page: [], isDone: true, continueCursor: "" };
    };
    backend["seo:sitemapLists"] = paged([], 100);
    const { sitemapEntries } = await load();
    await sitemapEntries();
    expect(peak).toBeLessThanOrEqual(8);
    expect(calls.every((c) => (c.args.paginationOpts?.numItems ?? 0) <= 100)).toBe(true);
  });

  test("if the backend cannot be reached the fixed pages are still listed, and the problem is logged", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    backend["seo:sitemapBooks"] = () => {
      throw new Error("down");
    };
    const { sitemapEntries } = await load();
    const urls = (await sitemapEntries()).map((entry) => entry.url);
    expect(urls).toContain(`${SITE}/`);
    expect(urls.some((url) => url.includes("/book/"))).toBe(false);
    expect(error).toHaveBeenCalled();
  });

  test("the walk of the database is cached for a day in production, so a request does not repeat it", async () => {
    vi.stubEnv("NODE_ENV", "production");
    backend["seo:sitemapBooks"] = paged([], 100);
    backend["seo:sitemapLists"] = paged([], 100);
    await load();
    expect(cache.options).toEqual([{ revalidate: 86_400 }]);
    expect(cache.keys).toEqual([["sitemap-open-entries"]]);
  });

  test("in development it is rebuilt within seconds, so a writing just opened shows up", async () => {
    vi.stubEnv("NODE_ENV", "development");
    await load();
    expect(cache.options[0].revalidate).toBeLessThanOrEqual(10);
  });
});

describe("sitemap segments", () => {
  test("one file while the addresses fit, a new one for each 5,000 more", async () => {
    const small = await load();
    backend["seo:sitemapBooks"] = paged([], 100);
    backend["seo:sitemapLists"] = paged([], 100);
    expect(await small.sitemapSegments()).toBe(1);

    const many = Array.from({ length: 5000 }, (_, i) => ({ id: `l${i}`, updatedAt: day(1) }));
    backend["seo:sitemapLists"] = paged(many, 100);
    const big = await load();
    expect(big.SEGMENT_SIZE).toBe(5000);
    // 5,000 lists + the fixed pages overflow the first file.
    expect(await big.sitemapSegments()).toBe(2);
  });
});
