import type { Metadata } from "next";
import type { ReactNode } from "react";
import { chapterForShare } from "@/lib/shareMeta";
import { getT } from "@/lib/serverI18n";

// A shared chapter: its title, the writing's title and the first lines. The
// card follows the book the chapter really belongs to; a link that pairs a
// chapter with some other book gets no preview, and a +18 writing gets a
// generic one that says so (`rating: adult`).
export async function generateMetadata({
  params,
}: {
  params: Promise<{ bookId: string; chapterId: string }>;
}): Promise<Metadata> {
  const { bookId, chapterId } = await params;
  const [chapter, { t }] = await Promise.all([chapterForShare(chapterId), getT()]);
  const robots = { index: false, follow: false };
  if (!chapter || chapter.bookId !== bookId) return { robots };
  const { book } = chapter;
  // A +18 writing's card text is catalog text; any other title or
  // description is the author's own words.
  const bookTitle = book.adult ? t(book.title) : book.title;
  const title = book.adult ? bookTitle : `${chapter.title} — ${bookTitle}`;
  const description =
    chapter.excerpt || (book.adult ? t(book.description ?? "") : book.description) || `${t(book.kind)} · Booktions`;
  return {
    title,
    description,
    robots,
    ...(book.adult ? { other: { rating: "adult" } } : {}),
    alternates: { canonical: `/book/${bookId}/chapter/${chapterId}` },
    // The writing's card; a page that sets its own openGraph doesn't inherit it.
    openGraph: {
      type: "article",
      title,
      description,
      url: `/book/${bookId}/chapter/${chapterId}`,
      images: [{ url: `/book/${bookId}/opengraph-image`, width: 1200, height: 630, alt: bookTitle }],
    },
    twitter: { card: "summary_large_image", title, description, images: [`/book/${bookId}/twitter-image`] },
  };
}

export default function ChapterLayout({ children }: { children: ReactNode }) {
  return children;
}
