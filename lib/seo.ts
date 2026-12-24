import { intlLocale } from "@/lib/translate";
import type { Metadata } from "next";
import type { Locale } from "@/lib/locale";
import { SITE_NAME, SITE_TEXT, absoluteUrl } from "@/lib/site";

// Pieces shared by every page's <head>: what a search engine may do with the
// page, a description of the right length, and the structured data that is
// put into the page.

// The robots rules a page can carry. The root layout makes every page
// "hidden" (the writer's desk, settings, anything not listed below) and the
// public pages say otherwise on purpose, so a new private page is safe until
// someone opens it up.
export const INDEXABLE = { index: true, follow: true } as const;
// A page for people only: a private or missing writing, a +18 one, a sign-in form.
export const HIDDEN = { index: false, follow: false } as const;
// A page that is no result itself but whose links lead to results (search).
export const LINKS_ONLY = { index: false, follow: true } as const;

// What search results and link previews show before cutting the text off.
export const DESCRIPTION_MAX = 155;

// A description of at most `max` characters: whitespace collapsed, cut at a
// word where there is one near the end, with an ellipsis, never in the middle
// of an emoji.
export function trimDescription(text: string, max = DESCRIPTION_MAX) {
  const flat = text.replace(/\s+/gu, " ").trim();
  if (flat.length <= max) return flat;
  let cut = max - 1;
  if (/[\uD800-\uDBFF]/u.test(flat[cut - 1] ?? "")) cut--;
  const space = flat.lastIndexOf(" ", cut);
  const end = space > cut - 30 ? space : cut;
  return `${flat.slice(0, end).trimEnd()}…`;
}

export function ogLocale(locale: Locale) {
  return intlLocale(locale).replace("-", "_");
}

// JSON for a <script type="application/ld+json">: `<` (and the characters
// that end a script or a JavaScript line) are written as escapes, so text
// from a writer can never close the tag early.
export function jsonLdString(data: unknown) {
  return JSON.stringify(data).replace(/[<>&\u2028\u2029]/gu, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

type PageMetadataInput = {
  title: string;
  description: string;
  // The page's path on this site; its canonical address is made from it.
  path: string;
  locale: Locale;
  type?: "website" | "article" | "book" | "profile";
  // A title that already says "Booktions" and takes no "| Booktions" after it.
  absoluteTitle?: boolean;
  // The page has an `opengraph-image` of its own, which Next.js adds; any
  // other page shows the site's card.
  ownCard?: boolean;
};

// An open page's title, description, canonical address and social text. The
// description is cut to DESCRIPTION_MAX.
export function pageMetadata({ title, description, path, locale, type = "website", absoluteTitle = false, ownCard = false }: PageMetadataInput): Metadata {
  const text = trimDescription(description);
  const url = absoluteUrl(path);
  // The "| Booktions" is added here, not by the layout's title template: a
  // template reaches only the pages directly below the layout that has it, and
  // not those below a page that has set a title of its own (a chapter under its
  // writing).
  const full = absoluteTitle ? title : `${title} | ${SITE_NAME}`;
  // A page that sets `openGraph` itself does not inherit the root layout's card.
  const card = { url: "/opengraph-image", width: 1200, height: 630, alt: `${SITE_NAME} — ${SITE_TEXT.en.title.split(" — ")[1]}` };
  return {
    title: { absolute: full },
    description: text,
    alternates: { canonical: url },
    robots: INDEXABLE,
    openGraph: {
      type,
      siteName: SITE_NAME,
      url,
      title: full,
      description: text,
      locale: ogLocale(locale),
      alternateLocale: [ogLocale(locale === "tr" ? "en" : "tr")],
      ...(ownCard ? {} : { images: [card] }),
    },
    twitter: {
      card: "summary_large_image",
      title: full,
      description: text,
      ...(ownCard ? {} : { images: ["/twitter-image"] }),
    },
  };
}
