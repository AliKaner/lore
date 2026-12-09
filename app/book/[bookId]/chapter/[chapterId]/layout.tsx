import type { Metadata } from "next";
import type { ReactNode } from "react";
import { chapterForShare } from "@/lib/shareMeta";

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
  const chapter = await chapterForShare(chapterId);
  const robots = { index: false, follow: false };
  if (!chapter || chapter.bookId !== bookId) return { robots };
  const { book } = chapter;
  const title = book.adult ? book.title : `${chapter.title} — ${book.title}`;
  const description = chapter.excerpt || book.description || `${book.kind} · Booktions`;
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
      images: [{ url: `/book/${bookId}/opengraph-image`, width: 1200, height: 630, alt: book.title }],
    },
    twitter: { card: "summary_large_image", title, description, images: [`/book/${bookId}/twitter-image`] },
  };
}

export default function ChapterLayout({ children }: { children: ReactNode }) {
  return children;
}
