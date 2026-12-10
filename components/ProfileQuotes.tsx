"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { ContentBadges } from "@/components/AdultGate";
import { useT } from "@/lib/i18n";
import { card } from "@/lib/ui";

// Another reader's underlines — read-only here; a visitor manages their own
// from "Alıntılar" in the header, not from someone else's profile.
export default function ProfileQuotes({ userId }: { userId: Id<"users"> }) {
  const quotes = useQuery(api.quotes.forUser, { userId });
  const t = useT();
  if (!quotes || quotes.length === 0) return null;
  return (
    <section className={card}>
      <h2 className="font-display text-2xl">{t("Alıntılar")}</h2>
      <ul className="mt-4 flex flex-col gap-3" data-stagger>
        {quotes.slice(0, 20).map((quote) => (
          <li key={quote._id} className="rounded-lg border border-border bg-background/60 px-4 py-3">
            {quote.quote === null ? (
              <p className="border-l-2 border-sapphire pl-3 text-sm italic text-muted">
                <span aria-hidden="true" className="block select-none truncate blur-sm">
                  ••••••••••••••••••••••••••••••
                </span>
                {t("+18 bir yazıdan alıntı gizlendi.")}
              </p>
            ) : (
              <p className="border-l-2 border-sapphire pl-3 font-display italic leading-snug">“{quote.quote}”</p>
            )}
            {quote.bookTitle && (
              <Link
                href={`/book/${quote.bookId}/chapter/${quote.chapterId}`}
                className="link-draw mt-2 block text-xs text-muted hover:text-accent"
              >
                {quote.bookTitle}
                {quote.chapterTitle ? ` · ${quote.chapterTitle}` : ""} <ContentBadges adult={quote.adult} smut={quote.smut} />
                {quote.quote === null && <> · {t("Bağlamda gör")}</>}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
