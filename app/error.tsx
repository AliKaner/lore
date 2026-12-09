"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import EmptyState from "@/components/EmptyState";
import NotFoundState from "@/components/NotFoundState";
import { Busy, ListSkeleton } from "@/components/Skeleton";
import { buttonPrimary, pageNarrow, pageY } from "@/lib/ui";
import { useT } from "@/lib/i18n";

// The error page is for a real failure on our side. Everything else that
// can go wrong while a page loads gets a better answer:
//  - a mistyped or truncated link reaches Convex as an id that fails
//    validation: that is a missing page;
//  - a session that ended: sign in again, then come back here;
//  - a lost connection or a stale script after a deploy: try again by
//    itself, quietly, and only say so if it keeps failing.
type Kind = "bad-link" | "signed-out" | "connection" | "server";

function classify(error: unknown): Kind {
  const message = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  if (/ArgumentValidationError|does not match validator|Invalid argument/i.test(message)) return "bad-link";
  if (/Unauthenticated|not authenticated|Giriş yapmalısın|giriş yap|Oturum/i.test(message)) return "signed-out";
  if (/ChunkLoadError|Loading chunk|Failed to fetch|NetworkError|Load failed|WebSocket|Connection lost|Importing a module script failed/i.test(message)) {
    return "connection";
  }
  return "server";
}

const AUTO_RETRIES = 2;
const RETRY_AFTER_MS = 1400;
// Attempts survive the boundary being rebuilt after each retry.
const attempts = new Map<string, number>();

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const kind = classify(error);
  const tried = attempts.get(pathname) ?? 0;
  const retrying = kind === "connection" && tried < AUTO_RETRIES;
  const [, rerender] = useState(0);

  useEffect(() => {
    console.error(error);
  }, [error]);

  useEffect(() => {
    if (kind === "signed-out") {
      router.replace(`/sign-in?next=${encodeURIComponent(pathname)}`);
      return;
    }
    if (!retrying) return;
    const id = window.setTimeout(() => {
      attempts.set(pathname, tried + 1);
      retry();
      rerender((n) => n + 1);
    }, RETRY_AFTER_MS);
    return () => window.clearTimeout(id);
  }, [kind, retrying, router, pathname, tried, retry]);

  // The quiet cases show the page as still loading.
  if (kind === "signed-out" || retrying) {
    return (
      <main className={`${pageNarrow} ${pageY}`}>
        <Busy label={t("Yükleniyor…")}>
          <ListSkeleton rows={3} />
        </Busy>
      </main>
    );
  }

  if (kind === "bad-link") {
    return (
      <main className={`${pageNarrow} ${pageY}`}>
        <NotFoundState title={t("Bu bağlantı bir yere çıkmıyor")} />
      </main>
    );
  }

  const connection = kind === "connection";
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;
  return (
    <main className={`${pageNarrow} ${pageY}`}>
      <EmptyState
        art="lost"
        eyebrow={connection ? t("Bağlantı sorunu") : t("Sunucu hatası · 500")}
        title={connection ? t("Sunucuya ulaşamadık") : t("Bir şeyler ters gitti")}
        actions={
          <>
            <button
              onClick={() => {
                attempts.delete(pathname);
                retry();
              }}
              className={`${buttonPrimary} px-6`}
            >
              {t("Tekrar dene")}
            </button>
            <Link href="/" className="text-sm text-muted underline underline-offset-4 hover:text-foreground">
              {t("Ana sayfaya dön")}
            </Link>
          </>
        }
      >
        <p>
          {connection
            ? t("Bağlantın koptu ya da sayfanın yeni sürümü yükleniyor. Yazdıkların hem sunucuda hem bu cihazda duruyor; birazdan tekrar dene.")
            : t("Bu bizim tarafımızdaki bir hata; sen bir şey yanlış yapmadın. Taslakların hem sunucuya hem bu cihaza kaydedilir, tekrar denemek çoğu zaman yeter.")}
        </p>
        {digest && <p className="mt-2 text-xs text-muted/70">{t("Hata kodu")}: {digest}</p>}
      </EmptyState>
    </main>
  );
}
