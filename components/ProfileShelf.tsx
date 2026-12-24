"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import ShelfCover from "@/components/ShelfCover";
import { Shelf, ShelfSlot } from "@/components/Shelf";
import { ContentBadges } from "@/components/AdultGate";
import { DEFAULT_SHELF_STYLE } from "@/convex/shelfStyle";
import { useI18n } from "@/lib/i18n";
import { card } from "@/lib/ui";

// A writer's open writings on their shelf, bound and shelved as they chose.
export default function ProfileShelf({ userId }: { userId: Id<"users"> }) {
  const books = useQuery(api.books.listPublicByOwner, { userId });
  const owner = useQuery(api.users.publicProfile, { userId });
  const { t, num } = useI18n();
  if (!books || books.length === 0 || owner === undefined) return null;
  const style = owner?.shelfStyle ?? DEFAULT_SHELF_STYLE;

  return (
    <section className={card}>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-2xl">{t("Kitaplık")}</h2>
        <p className="text-xs text-muted">{t("{n} yazı", { n: num(books.length) })}</p>
      </div>
      <Shelf model={style.shelf}>
        {books.map((book) => (
          <ShelfSlot key={book._id} model={style.shelf}>
            <Link
              href={`/book/${book._id}`}
              title={book.adult || book.smut ? `${book.title} · +18` : book.title}
              className="relative block transition-transform hover:-translate-y-1"
            >
              <ShelfCover book={book} model={style.book} />
              <span className="absolute inset-x-0 top-2 flex flex-col items-center gap-1 [&>span]:bg-surface">
                <ContentBadges adult={book.adult} smut={book.smut} />
              </span>
            </Link>
          </ShelfSlot>
        ))}
      </Shelf>
    </section>
  );
}
