import "@/lib/i18n/catalogs/server";
import { DEFAULT_LOCALE } from "@/lib/locale";
import { OG_SIZE, cardImage } from "@/lib/og";
import { authorLabel, bookForShare } from "@/lib/shareMeta";
import { translate } from "@/lib/translate";

export const alt = "Booktions'ta bir yazı";
export const size = OG_SIZE;
export const contentType = "image/png";
// A card shows a writing's title, so it must stop showing it soon after the
// writing is made private (see OG_CACHE_SECONDS in lib/og.tsx).
export const revalidate = 600;

// The card a shared writing shows: title, kind, author. In the writing's own
// language (a link preview has no cookie to ask).
export default async function Image({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = await params;
  const book = await bookForShare(bookId);
  const locale = book?.language ?? DEFAULT_LOCALE;
  const t = (text: string) => translate(locale, text);
  return cardImage(
    {
      eyebrow: t(book?.kind ?? "Her yazıya kendi masası"),
      // A +18 writing's generic card is catalog text; any other title is the author's own.
      title: book ? (book.adult ? t(book.title) : book.title) : "Booktions",
      footer: book ? authorLabel(book) : undefined,
    },
    locale,
  );
}
