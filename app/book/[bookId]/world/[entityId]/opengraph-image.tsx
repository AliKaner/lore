import "@/lib/i18n/catalogs/server";
import { DEFAULT_LOCALE } from "@/lib/locale";
import { OG_SIZE, cardImage } from "@/lib/og";
import { authorLabel, entityForShare } from "@/lib/shareMeta";
import { translate } from "@/lib/translate";

export const alt = "Booktions'ta bir yazı";
export const size = OG_SIZE;
export const contentType = "image/png";
// Stops showing an entry soon after its writing is made private (lib/og.tsx).
export const revalidate = 600;

// The card a shared world entry (a character, a place…) shows: its name and
// kind over the writing it is part of. A private writing gets the site's own
// card, a +18 one the generic one.
export default async function Image({ params }: { params: Promise<{ bookId: string; entityId: string }> }) {
  const { bookId, entityId } = await params;
  const entity = await entityForShare(bookId, entityId);
  const locale = entity?.book.language ?? DEFAULT_LOCALE;
  const t = (text: string) => translate(locale, text);
  if (!entity) return cardImage({ eyebrow: t("Her yazıya kendi masası"), title: "Booktions" }, locale);
  if (entity.book.adult) return cardImage({ eyebrow: t(entity.book.kind), title: t(entity.book.title) }, locale);
  return cardImage(
    { eyebrow: t(entity.kind), title: entity.name, body: entity.book.title, footer: authorLabel(entity.book) },
    locale,
  );
}
