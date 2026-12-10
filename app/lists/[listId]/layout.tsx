import type { Metadata } from "next";
import type { ReactNode } from "react";
import JsonLd from "@/components/JsonLd";
import { listJsonLd } from "@/lib/jsonLd";
import { HIDDEN, pageMetadata } from "@/lib/seo";
import { listForShare } from "@/lib/shareMeta";
import { getT } from "@/lib/serverI18n";

// An open reading list is a page to find, named after the list and listing
// only writings anyone may read (never a +18 one). A private or missing list
// says "noindex" and shows nothing of itself, and so does one with nothing
// to list.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ listId: string }>;
}): Promise<Metadata> {
  const { listId } = await params;
  const [list, { t, locale }] = await Promise.all([listForShare(listId), getT()]);
  if (!list) return { robots: HIDDEN };
  const meta = pageMetadata({
    title: list.title,
    description:
      list.description ??
      (list.owner ? t("@{owner} tarafından hazırlanan okuma listesi.", { owner: list.owner }) : t("Booktions'ta bir okuma listesi.")),
    path: `/lists/${listId}`,
    locale,
    ownCard: true,
  });
  return list.books.length > 0 ? meta : { ...meta, robots: HIDDEN };
}

export default async function ListLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ listId: string }>;
}) {
  const { listId } = await params;
  const list = await listForShare(listId);
  return (
    <>
      {list && list.books.length > 0 && <JsonLd data={listJsonLd(list)} />}
      {children}
    </>
  );
}
