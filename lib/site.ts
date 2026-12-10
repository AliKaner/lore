// The public address, for canonical links, the sitemap and social cards.
// NEXT_PUBLIC_SITE_URL overrides it (a staging copy must not claim to be the
// real site); the build inlines it, so the browser's share links agree.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://booktions.com").replace(/\/+$/, "");
export const SITE_NAME = "Booktions";

// "Page | Booktions": the title every page without a title of its own gets.
export const TITLE_TEMPLATE = `%s | ${SITE_NAME}`;

// The absolute, UTM-free address of a path on this site, as search engines and
// share targets should see it.
export function absoluteUrl(path: string) {
  return `${SITE_URL}${path}`;
}

export const SITE_TEXT = {
  tr: {
    title: "Booktions — Her yazıya kendi masası",
    description:
      "Romanını, köşe yazını, röportajını ya da günlüğünü yaz; her tür kendi şablonuyla gelir. Kurmacada okurların hikâyeni dallandırır.",
  },
  en: {
    title: "Booktions — A desk for every kind of writing",
    description:
      "Write your novel, column, interview or diary; every kind comes with its own template. In fiction, readers branch your story.",
  },
};
