"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { buttonLink, buttonSecondary, card, cardList, pageNarrow, pageY } from "@/lib/ui";
import SignInPrompt from "@/components/SignInPrompt";
import Loading from "@/components/Loading";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useT } from "@/lib/i18n";

export default function ModerationPage() {
  const me = useQuery(api.users.me);
  const reports = useQuery(api.reports.listForMyBooks, me ? {} : "skip");
  const resolve = useMutation(api.reports.resolve);
  const hideBranch = useMutation(api.chapters.hideBranch);
  const unhideBranch = useMutation(api.chapters.unhideBranch);
  const hidden = useQuery(api.chapters.hiddenBranches, me ? {} : "skip");
  const showToast = useToast();
  const t = useT();

  async function handleResolve(reportId: Id<"reports">) {
    try {
      await resolve({ reportId });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  async function handleHideBranch(chapterId: Id<"chapters">) {
    try {
      await hideBranch({ chapterId });
      showToast(t("Dal gizlendi."), "success");
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  async function handleUnhide(chapterId: Id<"chapters">) {
    try {
      await unhideBranch({ chapterId });
      showToast(t("Dal yeniden açıldı."), "success");
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  return (
    <main className={`${pageNarrow} ${pageY}`}>
      <h1 className="font-display text-4xl tracking-tight">{t("Moderasyon")}</h1>
      <p className="mb-8 mt-2 text-sm text-muted">
        {t("Kitaplarındaki bölümler veya kitapların hakkında yapılan bildirimler.")}
      </p>

      {me === undefined ? (
        <Loading />
      ) : me === null ? (
        <SignInPrompt title={t("Bildirimlerini görmek için giriş yap")} />
      ) : reports === undefined ? (
        <Loading />
      ) : reports.length === 0 ? (
        <p className="text-muted text-sm">{t("Açık bildirim yok.")}</p>
      ) : (
        <ul className={cardList} data-stagger>
          {reports.map((report) => (
            <li key={report._id} className={card}>
              <p className="text-sm text-muted mb-1">
                {report.targetType === "book"
                  ? t("Kitap bildirimi")
                  : report.targetType === "comment"
                    ? t("Yorum bildirimi")
                    : t("Bölüm bildirimi")}
              </p>
              {report.excerpt && <p className="mb-2 border-l-2 border-border pl-3 text-sm italic text-muted">“{report.excerpt}”</p>}
              <p className="text-sm mb-3">{report.reason}</p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                {report.targetType === "chapter" && (
                  <button
                    onClick={() =>
                      void handleHideBranch(report.targetId as Id<"chapters">)
                    }
                    className={`${buttonSecondary} !h-8 !px-4`}
                  >
                    {t("Dalı gizle")}
                  </button>
                )}
                <button
                  onClick={() => void handleResolve(report._id)}
                  className={buttonLink}
                >
                  {t("Çözüldü işaretle")}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {me && hidden !== undefined && hidden.length > 0 && (
        <section className="mt-12">
          <h2 className="font-display text-2xl tracking-tight">{t("Gizlediğin dallar")}</h2>
          <p className="mb-4 mt-1 text-sm text-muted">
            {t("Yazarları bunları yeniden yayımlayamaz; yeniden açarsan taslak olarak geri döner.")}
          </p>
          <ul className={cardList}>
            {hidden.map((branch) => (
              <li key={branch._id} className={`${card} flex flex-wrap items-center justify-between gap-x-4 gap-y-2`}>
                <div className="min-w-0">
                  <p className="truncate text-sm">{branch.title || t("Başlıksız")}</p>
                  <p className="truncate text-xs text-muted">
                    {branch.authorName ?? t("Bilinmeyen yazar")} · {branch.bookTitle}
                  </p>
                </div>
                <button onClick={() => void handleUnhide(branch._id)} className={`${buttonSecondary} !h-8 !px-4`}>
                  {t("Yeniden aç")}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
