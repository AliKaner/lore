"use client";

import Link from "next/link";
import { Lock } from "lucide-react";
import type { ReadingListSummary } from "@/convex/readingLists";
import BookCover from "@/components/BookCover";
import { AdultBlur, ContentBadges } from "@/components/AdultGate";
import { useT } from "@/lib/i18n";

// A reading list as a link: a stack of its first covers, its name and how
// many writings it holds.
export default function ReadingListCard({ list }: { list: ReadingListSummary }) {
  const t = useT();
  const adult = list.covers.some((book) => book.adult);
  return (
    <Link href={`/lists/${list._id}`} className="group flex min-w-0 items-center gap-4">
      {/* Decorative, unless a +18 cover wears a button to reveal it. */}
      <span aria-hidden={!adult || undefined} className="flex h-20 w-24 shrink-0 items-center">
        {list.covers.length === 0 ? (
          <span className="h-20 w-14 rounded-lg border border-dashed border-border" />
        ) : (
          list.covers.map((book, i) => (
            <AdultBlur key={book._id} adult={book.adult} exempt={book.mine} className={`shrink-0 ${i > 0 ? "-ml-8" : ""}`}>
              <BookCover
                storageId={book.coverStorageId}
                title={book.title}
                kind={book.kind}
                genre={book.genre}
                className="h-20 w-14 shrink-0"
              />
            </AdultBlur>
          ))
        )}
      </span>
      <span className="min-w-0">
        <span className="block truncate font-medium group-hover:text-accent">{list.title}</span>
        <span className="mt-1 flex items-center gap-2 text-sm text-muted">
          {t("{n} kitap", { n: list.bookCount })}
          <ContentBadges adult={adult} smut={list.covers.some((book) => book.smut)} />
          {list.visibility === "private" && (
            <span className="inline-flex items-center gap-1 text-xs">
              <Lock aria-hidden="true" className="h-3 w-3" /> {t("Gizli")}
            </span>
          )}
        </span>
      </span>
    </Link>
  );
}
