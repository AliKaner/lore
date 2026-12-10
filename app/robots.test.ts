import { describe, expect, test } from "vitest";
import robots from "@/app/robots";
import { SITE_URL } from "@/lib/site";

// How a crawler reads a rule: a prefix of the path, with "*" standing for any
// run of characters.
function matches(rule: string, path: string) {
  const pattern = rule.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/gu, "\\$&")).join(".*");
  return new RegExp(`^${pattern}`, "u").test(path);
}

// The longest matching rule wins; on a tie, allow does.
function allowed(rules: { allow: string[]; disallow: string[] }, path: string) {
  const longest = (list: string[]) => Math.max(-1, ...list.filter((rule) => matches(rule, path)).map((rule) => rule.length));
  return longest(rules.allow) >= longest(rules.disallow);
}

const result = robots();
const rules = (Array.isArray(result.rules) ? result.rules : [result.rules]).map((rule) => ({
  userAgent: rule.userAgent,
  allow: [rule.allow ?? []].flat(),
  disallow: [rule.disallow ?? []].flat(),
}));
const everyone = rules.find((rule) => rule.userAgent === "*")!;
const ai = rules.find((rule) => Array.isArray(rule.userAgent))!;

describe("robots.txt", () => {
  test("points to the sitemap index on the site's own address", () => {
    expect(result.sitemap).toBe(`${SITE_URL}/sitemap.xml`);
  });

  test.each([
    "/",
    "/discover",
    "/books",
    "/book/b1",
    "/book/b1/chapter/c1",
    "/book/b1/world/e1",
    "/profile/u1",
    "/lists/l1",
    "/quote/q1",
    "/terms",
    "/privacy",
    "/search",
    "/sign-in",
    "/llms.txt",
    "/llms-full.txt",
    "/sitemaps/sitemap/0.xml",
  ])("open: %s", (path) => {
    expect(allowed(everyone, path)).toBe(true);
    expect(allowed(ai, path)).toBe(true);
  });

  test.each([
    "/api/anything",
    "/auth/signin",
    "/admin/support",
    "/account",
    "/my-writing",
    "/my-writing/trash",
    "/my-quotes",
    "/membership",
    "/support",
    "/groups",
    "/groups/g1",
    "/rooms",
    "/world",
    "/worlds",
    "/worlds/w1",
    "/world/timeline",
    "/library",
    "/following",
    "/wishlist",
    "/badges",
    "/import",
    "/new",
    "/moderation",
    "/beta/token",
    "/book/b1/write",
    "/book/b1/board",
    "/book/b1/stats",
    "/book/b1/print",
    "/book/b1/fan-fic",
    "/book/b1/chapter/c1/write",
    "/book/b1/chapter/c1/edit",
    "/book/b1/chapter/c1/propose",
  ])("private: %s", (path) => {
    expect(allowed(everyone, path)).toBe(false);
    expect(allowed(ai, path)).toBe(false);
  });

  test("the AI assistants named get the same rules as everyone", () => {
    expect(ai.userAgent).toEqual(expect.arrayContaining(["GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended"]));
    expect(ai.disallow).toEqual(everyone.disallow);
    expect(ai.allow).toEqual(everyone.allow);
  });
});
