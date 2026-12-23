"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { levelInfo } from "@/lib/levels";
import { buttonPrimary, card, cardList, pageStandard, pageY, pageTitle } from "@/lib/ui";
import EmptyState from "@/components/EmptyState";
import SignInPrompt from "@/components/SignInPrompt";
import { ContentBadges } from "@/components/AdultGate";
import Loading from "@/components/Loading";
import MyReadingLists from "@/components/MyReadingLists";
import { useT } from "@/lib/i18n";

export default function LibraryPage() {
  const me = useQuery(api.users.me);
  const library = useQuery(api.reading.myLibrary, me ? {} : "skip");
  const t = useT();

  return (
    <main className={`${pageStandard} ${pageY}`}>
      <h1 className={`mb-2 ${pageTitle}`}>{t("Kütüphanem")}</h1>

      {me === undefined ? (
        <Loading />
      ) : me === null ? (
        <SignInPrompt title={t("Kütüphaneni görmek için giriş yap")} />
      ) : (
        <>
          <div className="mb-8 mt-1">
            {(() => {
              const { title, progressPercent } = levelInfo(me.level, me.xp);
              return (
                <>
                  <p className="text-muted text-sm">
                    {t(title)} · {t("Seviye {n}", { n: me.level })} · {me.xp} XP
                  </p>
                  <div className="mt-2 h-1.5 w-48 rounded-full bg-border">
                    <div
                      className="h-1.5 bg-foreground rounded-full"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </>
              );
            })()}
          </div>

          {library === undefined ? (
            <Loading />
          ) : library.length === 0 ? (
            <EmptyState
              art="blank"
              compact
              title={t("Henüz bir bölüm okumadın")}
              actions={
                <Link href="/books" className={buttonPrimary}>
                  {t("Klasikleri oku")}
                </Link>
              }
            >
              {t("Kitaplar'daki klasiklerden birini aç ya da sana paylaşılan bir bağlantıdan başla.")}
            </EmptyState>
          ) : (
            <ul data-stagger className={cardList}>
              {library.map((entry) => (
                <li key={entry!.book._id} className={`${card} lift`}>
                  <Link href={`/book/${entry!.book._id}`} className="flex flex-wrap items-center gap-2 font-medium hover:text-accent">
                    {entry!.book.title}
                    <ContentBadges adult={entry!.book.adult} smut={entry!.book.smut} />
                  </Link>
                  <p className="text-muted text-sm mt-1">
                    {t("{n} bölüm okundu", { n: entry!.chaptersRead })}
                  </p>
                </li>
              ))}
            </ul>
          )}

          <MyReadingLists />
        </>
      )}
    </main>
  );
}
