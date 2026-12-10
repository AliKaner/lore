import { DEFAULT_LOCALE } from "@/lib/locale";
import { OG_SIZE, cardImage } from "@/lib/og";
import { listForShare } from "@/lib/shareMeta";
import { trimDescription } from "@/lib/seo";
import { translate } from "@/lib/translate";

export const alt = "Booktions reading list";
export const size = OG_SIZE;
export const contentType = "image/png";
// Stops showing a list soon after it is made private (lib/og.tsx).
export const revalidate = 600;

// The card a shared reading list shows: its name, its description and who
// made it. A private list gets the site's own card.
export default async function Image({ params }: { params: Promise<{ listId: string }> }) {
  const { listId } = await params;
  const list = await listForShare(listId);
  const t = (text: string) => translate(DEFAULT_LOCALE, text);
  if (!list) return cardImage({ eyebrow: t("Her yazıya kendi masası"), title: "Booktions" }, DEFAULT_LOCALE);
  return cardImage(
    {
      eyebrow: t("Okuma listesi"),
      title: list.title,
      body: list.description ? trimDescription(list.description, 140) : translate(DEFAULT_LOCALE, "{n} yazı", { n: list.books.length }),
      footer: list.owner ? `@${list.owner}` : undefined,
    },
    DEFAULT_LOCALE,
  );
}
