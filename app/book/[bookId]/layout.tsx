import type { Metadata } from "next";
import type { ReactNode } from "react";
import BookAdultGate from "@/components/BookAdultGate";
import type { Id } from "@/convex/_generated/dataModel";
import { HIDDEN, pageMetadata } from "@/lib/seo";
import { authorLabel, bookForShare } from "@/lib/shareMeta";
import { getT } from "@/lib/serverI18n";

// An open writing is a page to find: its own title, description, canonical
// address, social card and structured data. A private, trashed or missing
// one says "noindex" and shows nothing of itself. A +18 writing is also kept
// out of search engines and carries a generic card and `rating: adult`, so a
// link preview shows nothing of it to people who never confirmed their age.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ bookId: string }>;
}): Promise<Metadata> {
  const { bookId } = await params;
  const [book, { t, locale }] = await Promise.all([bookForShare(bookId), getT()]);
  if (!book) return { robots: HIDDEN };
  // A +18 writing's card text is catalog text; any other title or
  // description is the author's own words.
  const title = book.adult ? t(book.title) : book.title;
  const byline = [t(book.kind), authorLabel(book)].filter(Boolean).join(" · ");
  const description = book.adult && book.description
    ? t(book.description)
    : (book.description ?? t("{byline} — Booktions'ta oku.", { byline }));
  const meta = pageMetadata({ title, description, path: `/book/${bookId}`, locale, type: "book", ownCard: true });
  return book.adult ? { ...meta, robots: HIDDEN, other: { rating: "adult" } } : meta;
}

// Every page of a writing sits behind the +18 gate (see BookAdultGate), which
// renders nothing of its pages until the writing is known. The structured data
// (the `seo` slot, one page per kind of page: the writing, a chapter) sits
// beside the gate so it is in the HTML a crawler fetches.
export default async function BookLayout({
  children,
  seo,
  params,
}: {
  children: ReactNode;
  seo: ReactNode;
  params: Promise<{ bookId: string }>;
}) {
  const { bookId } = await params;
  return (
    <>
      {seo}
      <BookAdultGate bookId={bookId as Id<"books">}>{children}</BookAdultGate>
    </>
  );
}
