import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Search engines and AI crawlers may read the public pages (the landing page,
// discover, open writings and their chapters, writers, reading lists, shared
// quotes, the legal pages) and the AI guide; the writer's desk, accounts,
// groups, rooms and private worlds are off limits, and so are the screens of
// a writing meant for its writers. What is private inside an open path says
// "noindex" itself (a private writing, a +18 one). The paths below start at
// the root, so "/world" also covers "/worlds" but never a writing's
// "/book/<id>/world/<id>" pages.
const PRIVATE_PATHS = [
  "/api/",
  "/auth/",
  "/admin",
  "/account",
  "/my-writing",
  "/my-quotes",
  "/membership",
  "/support",
  "/groups",
  "/rooms",
  "/world",
  "/library",
  "/following",
  "/wishlist",
  "/badges",
  "/import",
  "/new",
  "/moderation",
  "/beta/",
  // The writers' screens of a writing and of a chapter.
  "/book/*/write",
  "/book/*/board",
  "/book/*/stats",
  "/book/*/print",
  "/book/*/fan-fic",
  "/book/*/chapter/*/write",
  "/book/*/chapter/*/edit",
  "/book/*/chapter/*/propose",
];

const OPEN = ["/", "/llms.txt", "/llms-full.txt"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: OPEN, disallow: PRIVATE_PATHS },
      // AI assistants: welcome to the open pages and the guide, never to
      // anyone's private writing.
      {
        userAgent: [
          "GPTBot", "ChatGPT-User", "OAI-SearchBot",
          "ClaudeBot", "Claude-User", "Claude-SearchBot",
          "PerplexityBot", "Perplexity-User",
          "Google-Extended", "Applebot-Extended", "DuckAssistBot", "Amazonbot", "meta-externalagent",
        ],
        allow: OPEN,
        disallow: PRIVATE_PATHS,
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
