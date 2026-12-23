"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import BookCover from "@/components/BookCover";
import Loading from "@/components/Loading";
import SignInPrompt from "@/components/SignInPrompt";
import WritingBoard from "@/components/WritingBoard";
import { AVERAGE_WPM, readingTime } from "@/lib/readingTime";
import { useI18n } from "@/lib/i18n";
import { buttonSecondary, buttonSmall, groupGap, pageWide, pageY } from "@/lib/ui";
import { AdultBlur, AdultItem, ContentBadges } from "@/components/AdultGate";
import { timeAgo, useNow } from "@/lib/useNow";

// New chapters by the writers I follow, newest first, with who I follow
// alongside.
export default function FollowingPage() {
  const feed = useQuery(api.follows.feed);
  const people = useQuery(api.follows.myFollowing);
  const { t, num, locale } = useI18n();
  const now = useNow();

  if (feed === undefined) {
    return (
      <main className={`${pageWide} ${pageY}`}>
        <Loading />
      </main>
    );
  }
  if (feed === null) return <SignInPrompt />;

  return (
    <main className={`${pageWide} ${pageY}`}>
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sapphire">{t("Takip")}</p>
      <h1 className="mt-2 font-display text-5xl tracking-tight">{t("Takip ettiklerin")}</h1>
      <p className="mt-3 max-w-xl text-muted">
        {t("Takip ettiğin yazarların açık yazılarındaki yeni bölümler. Yeni bir bölüm çıkınca ayrıca bildirim de gelir.")}
      </p>

      <div className={`${groupGap} grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start`}>
        <section>
          <WritingBoard />
          {feed.items.length === 0 ? (
            <div className="menu-pop rounded-2xl border border-dashed border-border px-6 py-14 text-center text-muted">
              {feed.following === 0
                ? t("Henüz kimseyi takip etmiyorsun. Sevdiğin bir yazarın profilinde “Takip et”e bas.")
                : t("Takip ettiğin yazarlar henüz açık bir yazıda bölüm yayınlamadı.")}
              <div className="mt-4">
                <Link href="/books" className="link-draw text-accent">
                  {t("Kitaplara göz at")}
                </Link>
              </div>
            </div>
          ) : (
            <ul data-stagger className="divide-y divide-border rounded-2xl border border-border bg-surface">
              {feed.items.map((item) => (
                <li key={item._id} className="flex gap-4 px-4 py-4 sm:px-5">
                  <AdultItem adult={item.bookAdult}>
                    <Link href={`/book/${item.bookId}`} className="w-14 shrink-0">
                      <AdultBlur className="w-full">
                        <BookCover storageId={item.coverStorageId ?? undefined} title={item.bookTitle} className="aspect-[2/3] w-full rounded shadow-sm" />
                      </AdultBlur>
                    </Link>
                  </AdultItem>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-muted">
                      <Link href={`/profile/${item.authorId}`} className="font-medium text-foreground hover:text-accent">
                        {item.authorName ? `@${item.authorName}` : t("Yazar")}
                      </Link>{" "}
                      {item.isBranch ? t("bir dal yazdı") : t("yeni bölüm yayınladı")}
                      {now > 0 && <> · {timeAgo(item.at, now, locale)}</>}
                    </p>
                    <Link href={`/book/${item.bookId}/chapter/${item._id}`} className="mt-1 block truncate font-display text-xl leading-snug hover:text-accent">
                      {item.title || t("Adsız bölüm")}
                    </Link>
                    <p className="mt-0.5 truncate text-sm text-muted">
                      {item.bookTitle} <ContentBadges adult={item.bookAdult} smut={item.bookSmut} /> · {readingTime(item.words, AVERAGE_WPM, t, num)}
                    </p>
                  </div>
                  <Link
                    href={`/book/${item.bookId}/chapter/${item._id}`}
                    className={`${buttonSecondary} ${buttonSmall} hidden self-center sm:inline-flex`}
                  >
                    {t("Oku")}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="rounded-2xl border border-border bg-surface p-5 lg:sticky lg:top-6">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-muted">
            {t("Takip ettiğin yazarlar")} <span className="ml-1 tabular-nums text-muted/70">{num(people?.length ?? 0)}</span>
          </h2>
          {people && people.length > 0 ? (
            <ul className="flex flex-col gap-1">
              {people.map((person) => (
                <li key={person._id}>
                  <Link href={`/profile/${person._id}`} className="flex items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-accent-soft/40">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface font-display text-caramel-strong">
                      {(person.name ?? "?").slice(0, 1).toLocaleUpperCase("tr-TR")}
                    </span>
                    <span className="truncate text-sm">{person.name ? `@${person.name}` : t("Yazar")}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">{t("Kimse yok.")}</p>
          )}
        </aside>
      </div>
    </main>
  );
}
