// What a signed-out visitor, a crawler or a link-preview bot may open (read
// by proxy.ts; everything else is the writer's desk and sends them to sign in
// first).

// Pages a signed-out visitor may open. Reading a writing through a shared
// link (`/book/<id>` and its chapters) stays open — that is how writings are
// found and shared; Convex still hides private ones.
export const PUBLIC_PAGES = [
  /^\/$/,
  /^\/sign-in$/,
  // Getting back into an account: reached by someone who is signed out.
  /^\/forgot-password$/,
  /^\/reset-password$/,
  /^\/discover$/,
  /^\/books$/,
  // Search: what a signed-out visitor finds is only what is public.
  /^\/search$/,
  /^\/book\/[^/]+$/,
  /^\/book\/[^/]+\/chapter\/[^/]+$/,
  /^\/book\/[^/]+\/world\/[^/]+$/,
  // A writer's page and a passage they shared: Convex shows only what is open.
  /^\/profile\/[^/]+$/,
  /^\/quote\/[^/]+$/,
  // A reading list is shared by its link; Convex hides the private ones.
  /^\/lists\/[^/]+$/,
  // A beta reading invitation says whose writing it is before asking to sign in.
  /^\/beta\/[^/]+$/,
  // Legal pages: readable by anyone, signed in or not.
  /^\/privacy$/,
  // What Plus is and costs: anyone may look before signing in.
  /^\/membership$/,
  /^\/terms$/,
];

// Files for crawlers and link previews (WhatsApp, X…), static sounds, word
// lists, spelling dictionaries, cover pictures, the logo in our e-mails and the
// offline worker with its fallback page: never behind sign-in. The preview cards are matched
// exactly (the site's and those of a writing, chapter, world entry, writer,
// list and quote), so no other path ending in "opengraph-image" slips past
// sign-in. The sitemap is one index (/sitemap.xml) and its parts.
const CARD = "(?:opengraph|twitter)-image";
export const OPEN_FILES = new RegExp(
  [
    `^/${CARD}$`,
    `^/book/[^/]+/${CARD}$`,
    `^/book/[^/]+/chapter/[^/]+/${CARD}$`,
    `^/book/[^/]+/world/[^/]+/${CARD}$`,
    `^/(?:profile|lists|quote)/[^/]+/${CARD}$`,
    "^/(?:icon\\.svg|icon-(?:192|512)\\.png|apple-icon|manifest\\.webmanifest|sitemap\\.xml|robots\\.txt|llms(?:-full)?\\.txt|sw\\.js|offline\\.html)$",
    "^/sitemaps/sitemap/[^/]+\\.xml$",
    "^/(?:sounds|words|dict|covers|email)/",
  ].join("|"),
  "u",
);
