"use client";

import { use, useMemo } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import Loading from "@/components/Loading";
import NotFoundState from "@/components/NotFoundState";
import { intlLocale, useI18n } from "@/lib/i18n";
import { sectionGap } from "@/lib/ui";

const DAYS = 30;

function dayKey(time: number) {
  const d = new Date(time);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

// How a writing is read: who reads it, where along the main line they stop,
// how reading went over the last month, and how the branches do.
export default function BookStatsPage({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = use(params);
  const stats = useQuery(api.stats.forBook, { bookId: bookId as Id<"books"> });
  const { t, num, locale } = useI18n();

  // Reads per day for the last 30 days, in the writer's own days.
  const daily = useMemo(() => {
    if (!stats) return [];
    const counts = new Map<string, number>();
    for (const time of stats.readTimes) counts.set(dayKey(time), (counts.get(dayKey(time)) ?? 0) + 1);
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    return Array.from({ length: DAYS }, (_, i) => {
      const day = new Date(today.getTime() - (DAYS - 1 - i) * 86_400_000);
      return { day, count: counts.get(dayKey(day.getTime())) ?? 0 };
    });
  }, [stats]);

  if (stats === undefined) {
    return (
      <main className="mx-auto max-w-4xl px-4 pb-16 pt-10 sm:px-6">
        <Loading />
      </main>
    );
  }
  if (stats === null) return <NotFoundState />;

  const first = stats.mainLine[0]?.readers ?? 0;
  const peak = Math.max(1, ...stats.mainLine.map((c) => c.readers));
  // The step where most readers leave.
  let worst: { index: number; drop: number } | null = null;
  stats.mainLine.forEach((c, i) => {
    if (i === 0) return;
    const before = stats.mainLine[i - 1].readers;
    if (before < 3) return;
    const drop = (before - c.readers) / before;
    if (drop > 0.15 && (!worst || drop > worst.drop)) worst = { index: i, drop };
  });
  const worstStep = worst as { index: number; drop: number } | null;
  const dayMax = Math.max(1, ...daily.map((d) => d.count));
  const monthReads = daily.reduce((s, d) => s + d.count, 0);
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  const fmtDay = (d: Date) => d.toLocaleDateString(intlLocale(locale), { day: "numeric", month: "short" });

  const tiles = [
    { label: t("Okur"), value: stats.readers, hint: t("bölüm açan farklı kişi") },
    { label: t("Okunma"), value: stats.reads, hint: t("açılan bölüm") },
    { label: t("Beğeni"), value: stats.likes, hint: t("yazıya ve bölümlere") },
    { label: t("Yorum"), value: stats.comments, hint: t("bölümlere") },
  ];

  return (
    <main className="mx-auto max-w-4xl px-4 pb-20 pt-8 sm:px-6 sm:pt-12">
      <Link href={`/book/${bookId}`} className="link-draw text-sm text-muted transition-colors hover:text-foreground">
        ← {stats.bookTitle}
      </Link>
      <p className="mt-6 text-xs font-semibold uppercase tracking-[0.16em] text-sapphire">{t("Yazar araçları")}</p>
      <h1 className="mt-2 font-display text-4xl tracking-tight sm:text-5xl">{t("Okur istatistikleri")}</h1>
      <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted">
        {t("Giriş yapmış okurların açtığı bölümler sayılır; senin ve bölümü yazanın kendi ziyaretleri sayılmaz.")}
      </p>

      <dl data-stagger className="mt-10 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-4">
        {tiles.map((tile) => (
          <div key={tile.label} className="bg-surface px-5 py-5">
            <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{tile.label}</dt>
            <dd className="mt-1 font-display text-4xl tabular-nums">{num(tile.value)}</dd>
            <dd className="text-xs text-muted">{tile.hint}</dd>
          </div>
        ))}
      </dl>

      {/* Where readers stop along the main line. */}
      <section className={sectionGap}>
        <h2 className="border-b border-border pb-2 font-display text-2xl">{t("Okurlar bölüm bölüm")}</h2>
        {stats.mainLine.length === 0 ? (
          <p className="mt-4 text-sm text-muted">{t("Henüz yayında bölüm yok.")}</p>
        ) : (
          <>
            <p className="mt-4 text-sm leading-relaxed text-muted">
              {worstStep
                ? t("Okurlar en çok {from}. bölümden {to}. bölüme geçerken bırakıyor: %{n} devam etmiyor.", {
                    from: worstStep.index,
                    to: worstStep.index + 1,
                    n: Math.round(worstStep.drop * 100),
                  })
                : first > 0
                  ? t("Ana hatta belirgin bir kopuş yok.")
                  : t("Okurlar geldikçe burada nerede bıraktıklarını göreceksin.")}
            </p>
            <ol data-stagger className="mt-6 flex flex-col gap-3">
              {stats.mainLine.map((chapter, i) => {
                const before = i > 0 ? stats.mainLine[i - 1].readers : null;
                const drop = before && before > 0 ? (before - chapter.readers) / before : 0;
                const isWorst = worstStep?.index === i;
                return (
                  <li key={chapter._id} className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)_auto] items-center gap-3 text-sm sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_auto]">
                    <Link href={`/book/${bookId}/chapter/${chapter._id}`} className="truncate transition-colors hover:text-accent" title={chapter.title}>
                      <span className="tabular-nums text-muted">{num(i + 1)}.</span> {chapter.title || t("Adsız bölüm")}
                    </Link>
                    <div className="h-6 overflow-hidden rounded-lg bg-background">
                      <div
                        className={`h-full rounded-lg ${isWorst ? "bg-[#c2410c]/80" : "bg-sapphire/75"}`}
                        style={{ width: `${Math.max(chapter.readers > 0 ? 2 : 0, (chapter.readers / peak) * 100)}%` }}
                      />
                    </div>
                    <span className="w-28 text-right tabular-nums text-muted">
                      <span className="font-medium text-foreground">{num(chapter.readers)}</span>
                      {first > 0 && i > 0 && <> · {pct(chapter.readers / first)}</>}
                      {drop >= 0.15 && <span className="ml-1 text-[#c2410c]">↓</span>}
                    </span>
                  </li>
                );
              })}
            </ol>
            <p className="mt-4 text-xs text-muted">{t("Yüzde: ilk bölümü okuyanların kaçı buraya kadar geldi.")}</p>
          </>
        )}
      </section>

      {/* Reads over the last month. */}
      <section className={sectionGap}>
        <h2 className="flex items-baseline justify-between border-b border-border pb-2 font-display text-2xl">
          {t("Son 30 gün")}
          <span className="font-sans text-sm text-muted">{t("{n} okunma", { n: num(monthReads) })}</span>
        </h2>
        <div className="mt-6 flex h-32 items-end gap-[3px]" role="img" aria-label={t("Son 30 günde günlük okunma")}>
          {daily.map((d) => (
            <div key={d.day.toISOString()} className="group relative flex h-full flex-1 items-end">
              <div
                className={`w-full rounded-t-sm transition-opacity duration-150 group-hover:opacity-70 ${d.count > 0 ? "bg-caramel" : "bg-border"}`}
                style={{ height: d.count > 0 ? `${Math.max(6, (d.count / dayMax) * 100)}%` : "3px" }}
              />
              <span className="pointer-events-none absolute bottom-full left-1/2 mb-1 -translate-x-1/2 whitespace-nowrap rounded-lg bg-ink px-2 py-1 text-[10px] text-on-ink opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                {fmtDay(d.day)} · {num(d.count)}
              </span>
            </div>
          ))}
        </div>
        <div className="mt-2 flex justify-between text-[11px] text-muted">
          <span>{daily[0] && fmtDay(daily[0].day)}</span>
          <span>{t("bugün")}</span>
        </div>
      </section>

      {stats.branches.length > 0 && (
        <section className={sectionGap}>
          <h2 className="border-b border-border pb-2 font-display text-2xl">{t("Dallar")}</h2>
          <table className="mt-4 w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="py-2.5 font-normal">{t("Bölüm")}</th>
                <th className="py-2.5 font-normal">{t("Yazan")}</th>
                <th className="py-2 text-right font-normal">{t("Okur")}</th>
                <th className="hidden py-2 text-right font-normal sm:table-cell">{t("Beğeni")}</th>
                <th className="hidden py-2 text-right font-normal sm:table-cell">{t("Yorum")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {stats.branches.map((b) => (
                <tr key={b._id} className="transition-colors hover:bg-accent-soft/30">
                  <td className="max-w-[14rem] truncate py-3">
                    <Link href={`/book/${bookId}/chapter/${b._id}`} className="hover:text-accent">
                      {b.title || t("Adsız bölüm")}
                    </Link>
                  </td>
                  <td className="py-3 text-muted">{b.authorName ? `@${b.authorName}` : "—"}</td>
                  <td className="py-3 text-right tabular-nums">{num(b.readers)}</td>
                  <td className="hidden py-3 text-right tabular-nums sm:table-cell">{num(b.likes)}</td>
                  <td className="hidden py-3 text-right tabular-nums sm:table-cell">{num(b.comments)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </main>
  );
}
