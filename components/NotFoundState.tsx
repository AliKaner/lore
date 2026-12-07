"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useConvexAuth } from "convex/react";
import EmptyState from "@/components/EmptyState";
import { Busy, ListSkeleton } from "@/components/Skeleton";
import { buttonPrimary } from "@/lib/ui";
import { useT } from "@/lib/i18n";

// How long a "nothing here" answer waits before it is believed. Data can
// arrive a moment after the first empty answer (a session being confirmed,
// a record still syncing); showing "not found" for that moment is worse than
// showing the page is still on its way.
const SETTLE_MS = 900;

// For a writing, chapter or profile that can't be shown. We don't say which
// of the reasons it is: a private writing must look exactly like a missing
// one.
export default function NotFoundState({
  title,
  backHref,
  backLabel,
}: {
  title?: string;
  backHref?: string;
  backLabel?: string;
}) {
  const t = useT();
  const { isLoading, isAuthenticated } = useConvexAuth();
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    const id = window.setTimeout(() => setSettled(true), SETTLE_MS);
    return () => window.clearTimeout(id);
  }, []);

  if (!settled || isLoading) {
    return (
      <Busy label={t("Yükleniyor…")}>
        <ListSkeleton rows={2} />
      </Busy>
    );
  }

  // Signed-out visitors go back to the front page, writers to their desk.
  const home = backHref ?? (isAuthenticated ? "/my-writing" : "/");
  const homeLabel = backLabel ?? (isAuthenticated && !backHref ? t("Yazılarıma dön") : !isAuthenticated && !backHref ? t("Ana sayfaya dön") : t("Geri dön"));
  return (
    <EmptyState
      art="lost"
      eyebrow={t("Bu dal bir yere varmıyor")}
      title={title ?? t("Bu yazı bulunamadı")}
      actions={
        <>
          <Link href={home} className={`${buttonPrimary} px-6`}>
            {homeLabel}
          </Link>
          {isAuthenticated ? (
            <Link href="/new" className="text-sm text-muted underline underline-offset-4 hover:text-foreground">
              {t("Yeni bir yazı başlat")}
            </Link>
          ) : (
            <Link href="/sign-in" className="text-sm text-muted underline underline-offset-4 hover:text-foreground">
              {t("Giriş yap")}
            </Link>
          )}
        </>
      }
    >
      <p>
        {t("Silinmiş, yazarı tarafından gizlenmiş ya da bağlantı eksik kopyalanmış olabilir. Bağlantıyı sana gönderen kişiden yeniden isteyebilirsin.")}
      </p>
    </EmptyState>
  );
}
