"use client";

import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import EmptyState from "@/components/EmptyState";
import NotFoundState from "@/components/NotFoundState";
import { Busy, ListSkeleton } from "@/components/Skeleton";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import { buttonLink, card, cardList, pageStandard, pageY } from "@/lib/ui";
import { timeAgo, useNow } from "@/lib/useNow";

// Every open report on the site, for the people who run it. A writer sees
// only the reports on their own writings, at /moderation.
export default function AdminReportsPage() {
  const { t, locale } = useI18n();
  const now = useNow();
  const showToast = useToast();
  const isAdmin = useQuery(api.support.amAdmin);
  const reports = useQuery(api.reports.listOpenForAdmin, isAdmin ? {} : "skip");
  const resolve = useMutation(api.reports.resolve);

  async function handleResolve(reportId: Id<"reports">) {
    try {
      await resolve({ reportId });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  if (isAdmin === false) return <NotFoundState />;
  if (isAdmin === undefined || reports === undefined) {
    return (
      <main className={`${pageStandard} ${pageY}`}>
        <Busy label={t("Yükleniyor…")}>
          <ListSkeleton rows={4} />
        </Busy>
      </main>
    );
  }

  return (
    <main className={`${pageStandard} ${pageY}`}>
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-caramel">{t("Yönetim")}</p>
      <h1 className="mt-2 font-display text-5xl tracking-tight">{t("Şikayet kutusu")}</h1>
      {reports.length === 0 ? (
        <EmptyState compact title={t("Açık bildirim yok.")}>
          <p>{t("Yeni bildirimler geldiğinde burada görünür.")}</p>
        </EmptyState>
      ) : (
        <ul className={`${cardList} mt-8`} data-stagger>
          {reports.map((report) => (
            <li key={report._id} className={card}>
              <p className="mb-1 text-sm text-muted">
                {report.targetType === "book"
                  ? t("Kitap bildirimi")
                  : report.targetType === "comment"
                    ? t("Yorum bildirimi")
                    : t("Bölüm bildirimi")}
                {report.bookTitle ? ` · ${report.bookTitle}` : ""}
                {now > 0 && <> · {timeAgo(report.createdAt, now, locale)}</>}
              </p>
              {report.excerpt && <p className="mb-2 border-l-2 border-border pl-3 text-sm italic text-muted">“{report.excerpt}”</p>}
              <p className="mb-2 text-sm">{report.reason}</p>
              <p className="mb-3 text-xs text-muted">
                {t("Bildiren")}: {report.reporterName ? `@${report.reporterName}` : t("Bilinmeyen yazar")}
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                {report.bookId && (
                  <Link href={`/book/${report.bookId}`} className={buttonLink}>
                    {t("Yazıya git")}
                  </Link>
                )}
                <button onClick={() => void handleResolve(report._id)} className={buttonLink}>
                  {t("Çözüldü işaretle")}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
