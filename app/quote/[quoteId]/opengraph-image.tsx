import "@/lib/i18n/catalogs/server";
import { DEFAULT_LOCALE } from "@/lib/locale";
import { unquote } from "@/lib/quoteImage";
import { OG_SIZE, cardImage } from "@/lib/og";
import { authorLabel, quoteForShare } from "@/lib/shareMeta";
import { translate } from "@/lib/translate";

export const alt = "Booktions quote";
export const size = OG_SIZE;
export const contentType = "image/png";
// Stops showing a passage soon after its writing is made private (lib/og.tsx).
export const revalidate = 600;

// The card a shared passage shows: the words, then the writing and its
// writer. A quote that is not (or no longer) public gets the site's own card.
export default async function Image({ params }: { params: Promise<{ quoteId: string }> }) {
  const { quoteId } = await params;
  const quote = await quoteForShare(quoteId);
  const locale = quote?.language ?? DEFAULT_LOCALE;
  const t = (text: string) => translate(locale, text);
  if (!quote) return cardImage({ eyebrow: t("Her yazıya kendi masası"), title: "Booktions" }, locale);
  const byline = authorLabel(quote);
  return cardImage(
    { eyebrow: t("Alıntı"), title: unquote(quote.quote), footer: byline ? `${quote.bookTitle} · ${byline}` : quote.bookTitle, quote: true },
    locale,
  );
}
