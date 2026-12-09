"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { ArrowLeft } from "lucide-react";
import { api } from "@/convex/_generated/api";
import BookCover from "@/components/BookCover";
import Loading from "@/components/Loading";
import SignInPrompt from "@/components/SignInPrompt";
import { TrashActions } from "@/components/TrashBanner";
import { intlLocale, useI18n } from "@/lib/i18n";
import { groupGap, pageStandard, pageY } from "@/lib/ui";

// Deleted writings, kept for 30 days: restore one, or delete it for good.
export default function TrashPage() {
  const me = useQuery(api.users.me);
  const books = useQuery(api.books.trashed, me ? {} : "skip");
  const { t, num, locale } = useI18n();
  const date = (time: number) => new Date(time).toLocaleDateString(intlLocale(locale), { day: "numeric", month: "long" });

  if (me === null) return <SignInPrompt title={t("Çöp kutusunu görmek için giriş yap")} />;

  return (
    <main className={`${pageStandard} ${pageY}`}>
      <Link href="/my-writing" className="link-draw inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
        <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" /> {t("Yazılarım")}
      </Link>
      <h1 className="mt-4 font-display text-5xl tracking-tight">{t("Çöp kutusu")}</h1>
      <p className="mt-3 max-w-xl text-muted">
        {t("Sildiğin yazılar 30 gün burada bekler; bu sürede yalnızca sen görürsün ve geri yükleyebilirsin. Sonra kendiliğinden kalıcı olarak silinir.")}
      </p>
      {books === undefined ? (
        <Loading />
      ) : books.length === 0 ? (
        <p className="menu-pop mt-10 rounded-2xl border border-dashed border-border px-6 py-12 text-center text-muted">{t("Çöp kutusu boş.")}</p>
      ) : (
        <ul data-stagger className={`${groupGap} divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface`}>
          {books.map((book) => (
            <li key={book._id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 sm:px-5">
              <BookCover storageId={book.coverStorageId ?? undefined} title={book.title} kind={book.kind} className="aspect-[2/3] w-12 shrink-0 rounded opacity-70 grayscale" />
              <div className="min-w-0 flex-1">
                <Link href={`/book/${book._id}`} className="block truncate font-display text-xl hover:text-accent">
                  {book.title}
                </Link>
                <p className="text-xs text-muted">
                  {t("{n} bölüm", { n: num(book.chapterCount) })} · {t("{n} kelime", { n: num(book.wordCount) })} ·{" "}
                  {t("{date} tarihinde silinecek", { date: date(book.deletesAt) })}
                </p>
              </div>
              <TrashActions bookId={book._id} />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
