import "@/lib/i18n/catalogs/server";
import { DEFAULT_LOCALE } from "@/lib/locale";
import { OG_SIZE, cardImage } from "@/lib/og";
import { authorLabel, chapterForShare } from "@/lib/shareMeta";
import { translate } from "@/lib/translate";

export const alt = "Booktions'ta bir yazı";
export const size = OG_SIZE;
export const contentType = "image/png";
// Stops showing a chapter soon after its writing is made private (lib/og.tsx).
export const revalidate = 600;

// The card a shared chapter shows: its title over the writing's name and
// writer. A chapter paired with some other writing's id, a draft, a private
// or a +18 writing gets the site's own or the generic +18 card.
export default async function Image({ params }: { params: Promise<{ bookId: string; chapterId: string }> }) {
  const { bookId, chapterId } = await params;
  const found = await chapterForShare(chapterId);
  const chapter = found && found.bookId === bookId ? found : null;
  const locale = chapter?.book.language ?? DEFAULT_LOCALE;
  const t = (text: string) => translate(locale, text);
  if (!chapter) return cardImage({ eyebrow: t("Her yazıya kendi masası"), title: "Booktions" }, locale);
  const { book } = chapter;
  if (book.adult) return cardImage({ eyebrow: t(book.kind), title: t(book.title) }, locale);
  return cardImage({ eyebrow: t(book.kind), title: chapter.title, body: book.title, footer: authorLabel(book) }, locale);
}
