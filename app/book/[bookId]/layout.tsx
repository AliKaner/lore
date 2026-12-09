import type { Metadata } from "next";
import type { ReactNode } from "react";
import BookAdultGate from "@/components/BookAdultGate";
import type { Id } from "@/convex/_generated/dataModel";
import { bookForShare } from "@/lib/shareMeta";
import { getT } from "@/lib/serverI18n";

// A writing is shared by link while the community is closed, so its pages
// carry a proper preview card but stay out of search engines. A +18 writing
// carries a generic card and says so (`rating: adult`).
export async function generateMetadata({
  params,
}: {
  params: Promise<{ bookId: string }>;
}): Promise<Metadata> {
  const { bookId } = await params;
  const [book, { t }] = await Promise.all([bookForShare(bookId), getT()]);
  const robots = { index: false, follow: false };
  if (!book) return { robots };
  // A +18 writing's card text is catalog text; any other title or
  // description is the author's own words.
  const title = book.adult ? t(book.title) : book.title;
  const byline = book.author ? `${t(book.kind)} · @${book.author}` : t(book.kind);
  const description = book.adult && book.description
    ? t(book.description)
    : (book.description ?? t("{byline} — Booktions'ta oku.", { byline }));
  return {
    title,
    description,
    robots,
    ...(book.adult ? { other: { rating: "adult" } } : {}),
    alternates: { canonical: `/book/${bookId}` },
    openGraph: { type: "book", title, description, url: `/book/${bookId}` },
    twitter: { card: "summary_large_image", title, description },
  };
}

// Every page of a writing sits behind the +18 gate (see BookAdultGate).
export default async function BookLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ bookId: string }>;
}) {
  const { bookId } = await params;
  return <BookAdultGate bookId={bookId as Id<"books">}>{children}</BookAdultGate>;
}
