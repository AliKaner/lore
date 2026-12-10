"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import BookSpine, { spineWidth } from "@/components/BookSpine";
import { ContentBadges } from "@/components/AdultGate";
import { useI18n } from "@/lib/i18n";
import { card } from "@/lib/ui";

const SPINE_HEIGHT = 208;
const PLANK = 12;

// A writer's open writings standing on a shelf, spine out. Rows wrap, and the
// plank under each row is painted by the container so it runs edge to edge.
export default function ProfileShelf({ userId }: { userId: Id<"users"> }) {
  const books = useQuery(api.books.listPublicByOwner, { userId });
  const { t, num } = useI18n();
  if (!books || books.length === 0) return null;

  const row = SPINE_HEIGHT + PLANK;
  const plank = "color-mix(in srgb, var(--foreground) 18%, var(--surface))";
  return (
    <section className={card}>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-2xl">{t("Kitaplık")}</h2>
        <p className="text-xs text-muted">{t("{n} yazı", { n: num(books.length) })}</p>
      </div>
      <div
        data-stagger
        className="flex flex-wrap items-end gap-x-1 rounded-sm px-2"
        style={{
          backgroundImage: `linear-gradient(to bottom, transparent ${SPINE_HEIGHT}px, ${plank} ${SPINE_HEIGHT}px, ${plank} ${row - 3}px, rgba(0,0,0,0.12) ${row - 3}px, transparent ${row}px)`,
          backgroundSize: `100% ${row}px`,
        }}
      >
        {books.map((book) => (
          <Link
            key={book._id}
            href={`/book/${book._id}`}
            title={book.adult || book.smut ? `${book.title} · +18` : book.title}
            style={{ height: row, paddingBottom: PLANK }}
            className="relative flex items-end transition-transform hover:-translate-y-1"
          >
            <BookSpine
              title={book.title}
              kind={book.kind}
              genre={book.genre}
              style={{ width: spineWidth(book.wordCount), height: SPINE_HEIGHT }}
            />
            <span className="absolute inset-x-0 top-2 flex flex-col items-center gap-1 [&>span]:bg-surface">
              <ContentBadges adult={book.adult} smut={book.smut} />
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
