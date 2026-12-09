import type { Metadata } from "next";
import type { ReactNode } from "react";
import BookAdultGate from "@/components/BookAdultGate";
import type { Id } from "@/convex/_generated/dataModel";
import { bookForShare } from "@/lib/shareMeta";

// A writing is shared by link while the community is closed, so its pages
// carry a proper preview card but stay out of search engines. A +18 writing
// carries a generic card and says so (`rating: adult`).
export async function generateMetadata({
  params,
}: {
  params: Promise<{ bookId: string }>;
}): Promise<Metadata> {
  const { bookId } = await params;
  const book = await bookForShare(bookId);
  const robots = { index: false, follow: false };
  if (!book) return { robots };
  const byline = book.author ? `${book.kind} · @${book.author}` : book.kind;
  const description = book.description ?? `${byline} — Booktions'ta oku.`;
  return {
    title: book.title,
    description,
    robots,
    ...(book.adult ? { other: { rating: "adult" } } : {}),
    alternates: { canonical: `/book/${bookId}` },
    openGraph: { type: "book", title: book.title, description, url: `/book/${bookId}` },
    twitter: { card: "summary_large_image", title: book.title, description },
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
