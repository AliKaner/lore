import type { Metadata } from "next";
import type { ReactNode } from "react";
import { HIDDEN, pageMetadata } from "@/lib/seo";
import { chapterForShare } from "@/lib/shareMeta";
import { getT } from "@/lib/serverI18n";

// A shared chapter: its title, the writing's title and the first lines. The
// card follows the book the chapter really belongs to; a link that pairs a
// chapter with some other book gets no preview and "noindex", and a +18
// writing gets a generic one that says so (`rating: adult`) and is kept out
// of search engines too.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ bookId: string; chapterId: string }>;
}): Promise<Metadata> {
  const { bookId, chapterId } = await params;
  const [chapter, { t, locale }] = await Promise.all([chapterForShare(chapterId), getT()]);
  if (!chapter || chapter.bookId !== bookId) return { robots: HIDDEN };
  const { book } = chapter;
  // A +18 writing's card text is catalog text; any other title or
  // description is the author's own words.
  const bookTitle = book.adult ? t(book.title) : book.title;
  const title = book.adult ? bookTitle : `${chapter.title} — ${bookTitle}`;
  const description =
    chapter.excerpt || (book.adult ? t(book.description ?? "") : book.description) || `${t(book.kind)} · Booktions`;
  const meta = pageMetadata({ title, description, path: `/book/${bookId}/chapter/${chapterId}`, locale, type: "article", ownCard: true });
  return book.adult ? { ...meta, robots: HIDDEN, other: { rating: "adult" } } : meta;
}

export default function ChapterLayout({ children }: { children: ReactNode }) {
  return children;
}
