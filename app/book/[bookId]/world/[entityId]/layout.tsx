import type { Metadata } from "next";
import type { ReactNode } from "react";
import { HIDDEN, pageMetadata } from "@/lib/seo";
import { entityForShare } from "@/lib/shareMeta";
import { getT } from "@/lib/serverI18n";

// A world entry (character, place…) shown through an open writing: named
// after the entry and the writing. It is only found through a writing that
// anyone may read; a private, missing or +18 one says "noindex" (the +18 one
// with the generic card and `rating: adult`).
export async function generateMetadata({
  params,
}: {
  params: Promise<{ bookId: string; entityId: string }>;
}): Promise<Metadata> {
  const { bookId, entityId } = await params;
  const [entity, { t, locale }] = await Promise.all([entityForShare(bookId, entityId), getT()]);
  if (!entity) return { robots: HIDDEN };
  const { book } = entity;
  const bookTitle = book.adult ? t(book.title) : book.title;
  const title = book.adult ? bookTitle : `${entity.name} — ${bookTitle}`;
  const description = book.adult
    ? t(book.description ?? "")
    : entity.summary || t("{kind} · {book}", { kind: t(entity.kind), book: bookTitle });
  const meta = pageMetadata({ title, description, path: `/book/${bookId}/world/${entityId}`, locale, ownCard: true });
  return book.adult ? { ...meta, robots: HIDDEN, other: { rating: "adult" } } : meta;
}

export default function EntityLayout({ children }: { children: ReactNode }) {
  return children;
}
