import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import JsonLd from "@/components/JsonLd";
import ShareButton from "@/components/ShareButton";
import { quotationJsonLd } from "@/lib/jsonLd";
import { unquote } from "@/lib/quoteImage";
import { HIDDEN, pageMetadata, trimDescription } from "@/lib/seo";
import { getT } from "@/lib/serverI18n";
import { quoteForShare } from "@/lib/shareMeta";
import { buttonPrimary, buttonSecondary, pageNarrow, pageY, rowWrap } from "@/lib/ui";

// The page a shared passage opens: its words, which writing and chapter they
// come from, and a way into the book. Public only while anyone may read the
// passage (convex/seo.ts `publicQuote`); everything else is "not found".
export async function generateMetadata({ params }: { params: Promise<{ quoteId: string }> }): Promise<Metadata> {
  const { quoteId } = await params;
  const [quote, { locale }] = await Promise.all([quoteForShare(quoteId), getT()]);
  if (!quote) return { robots: HIDDEN };
  const source = [quote.author, quote.bookTitle].filter(Boolean).join(", ");
  return pageMetadata({
    title: `“${trimDescription(quote.quote, 70)}” — ${quote.bookTitle}`,
    description: `“${quote.quote}” — ${source}`,
    path: `/quote/${quoteId}`,
    locale,
    type: "article",
    ownCard: true,
  });
}

export default async function QuotePage({ params }: { params: Promise<{ quoteId: string }> }) {
  const { quoteId } = await params;
  const [quote, { t }] = await Promise.all([quoteForShare(quoteId), getT()]);
  if (!quote) notFound();
  const bookPath = `/book/${quote.bookId}`;
  const chapterPath = `${bookPath}/chapter/${quote.chapterId}`;
  return (
    <main className={`${pageNarrow} ${pageY}`}>
      <JsonLd data={quotationJsonLd(quote)} />
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted">{t("Alıntı")}</p>
      <figure className="mt-4 rounded-2xl bg-accent px-6 py-10 text-accent-contrast sm:px-10 sm:py-12">
        <blockquote lang={quote.language ?? undefined}>
          <h1 className="font-display text-3xl font-normal leading-snug sm:text-4xl">“{unquote(quote.quote)}”</h1>
        </blockquote>
        <figcaption className="mt-6 text-sm opacity-85">
          — <Link href={bookPath} className="link-draw font-medium">{quote.bookTitle}</Link>
          {" · "}
          <Link href={chapterPath} className="link-draw">{quote.chapterTitle}</Link>
          {quote.author && (
            <>
              {" · "}
              <Link href={`/profile/${quote.authorId}`} className="link-draw">{quote.classic ? quote.author : `@${quote.author}`}</Link>
            </>
          )}
        </figcaption>
      </figure>
      <div className={`${rowWrap} mt-6`}>
        <Link href={chapterPath} className={buttonPrimary}>{t("Bölümü oku")}</Link>
        <Link href={bookPath} className={buttonSecondary}>{t("Kitabı oku")}</Link>
        <ShareButton
          targetType="quote"
          targetId={quote.id}
          path={`/quote/${quote.id}`}
          title={`“${trimDescription(quote.quote, 200)}” — ${quote.bookTitle}`}
        />
      </div>
    </main>
  );
}
