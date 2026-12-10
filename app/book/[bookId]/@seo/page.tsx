import JsonLd from "@/components/JsonLd";
import { bookJsonLd } from "@/lib/jsonLd";
import { bookForShare } from "@/lib/shareMeta";

// The writing's page: the work, its writer and its place on the site. Not for
// a private, trashed or missing writing, and never for a +18 one.
export default async function BookStructuredData({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = await params;
  const book = await bookForShare(bookId);
  return book && !book.adult ? <JsonLd data={bookJsonLd(book)} /> : null;
}
