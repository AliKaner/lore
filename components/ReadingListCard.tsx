"use client";

import Link from "next/link";
import { Lock } from "lucide-react";
import type { ReadingListSummary } from "@/convex/readingLists";
import BookCover from "@/components/BookCover";
import { useT } from "@/lib/i18n";

// A reading list as a link: a stack of its first covers, its name and how
// many writings it holds.
export default function ReadingListCard({ list }: { list: ReadingListSummary }) {
  const t = useT();
  return (
    <Link href={`/lists/${list._id}`} className="group flex min-w-0 items-center gap-4">
      <span aria-hidden="true" className="flex h-20 w-24 shrink-0 items-center">
        {list.covers.length === 0 ? (
          <span className="h-20 w-14 rounded-lg border border-dashed border-border" />
        ) : (
          list.covers.map((book, i) => (
            <BookCover
              key={book._id}
              storageId={book.coverStorageId}
              title={book.title}
              kind={book.kind}
              genre={book.genre}
              className={`h-20 w-14 shrink-0 ${i > 0 ? "-ml-8" : ""}`}
            />
          ))
        )}
      </span>
      <span className="min-w-0">
        <span className="block truncate font-medium group-hover:text-accent">{list.title}</span>
        <span className="mt-1 flex items-center gap-2 text-sm text-muted">
          {t("{n} kitap", { n: list.bookCount })}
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
