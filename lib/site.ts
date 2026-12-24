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
      "Romanını, şiirini ya da projeni yaz; her tür kendi düzeniyle gelir. Hikâyen dallanır, karakterlerin her kitapta seninle. Yazmak da okumak da ücretsiz.",
  },
  en: {
    title: "Booktions — A desk for every kind of writing",
    description:
      "Write a novel, a poem or a project, each with its own layout. Stories branch and characters travel from book to book. Free to write and read.",
  },
  es: {
    title: "Booktions — Un escritorio para cada tipo de escritura",
    description:
      "Escribe una novela, un poema o un proyecto, cada uno con su propia disposición. Las historias se ramifican y los personajes viajan de libro en libro. Escribir y leer es gratis.",
  },
  fr: {
    title: "Booktions — Un bureau pour chaque type d’écriture",
    description:
      "Écrivez un roman, un poème ou un projet, chacun avec sa propre mise en page. Les histoires se ramifient et les personnages passent d’un livre à l’autre. Écrire et lire sont gratuits.",
  },
  it: {
    title: "Booktions — Una scrivania per ogni tipo di scrittura",
    description:
      "Scrivi un romanzo, una poesia o un progetto, ognuno con la propria impaginazione. Le storie si ramificano e i personaggi passano di libro in libro. Scrivere e leggere è gratis.",
  },
  ru: {
    title: "Booktions — Свой стол для каждого вида письма",
    description:
      "Пишите роман, стихи или проект — у каждого своя вёрстка. Истории ветвятся, а персонажи переходят из книги в книгу. Писать и читать бесплатно.",
  },
  zh: {
    title: "Booktions — 每种写作都有一张书桌",
    description: "写长篇、诗歌或项目，各有专属版式。故事可以分支，角色能在不同书之间往来。写作和阅读免费。",
  },
};
