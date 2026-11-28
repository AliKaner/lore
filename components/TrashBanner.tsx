"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { intlLocale, useI18n } from "@/lib/i18n";

const TRASH_DAYS = 30;

// Restore a writing from the trash, or delete it for good now (two steps).
export function TrashActions({ bookId, compact = false }: { bookId: Id<"books">; compact?: boolean }) {
  const restore = useMutation(api.books.restore);
  const destroy = useMutation(api.books.deleteForever);
  const showToast = useToast();
  const router = useRouter();
  const { t } = useI18n();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  async function run(action: "restore" | "destroy") {
    setBusy(true);
    try {
      if (action === "restore") {
        await restore({ bookId });
        showToast(t("Yazı geri yüklendi."), "success");
      } else {
        await destroy({ bookId });
        showToast(t("Yazı kalıcı olarak silindi."), "success");
        router.push("/my-writing/trash");
      }
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setBusy(false);
      setAsking(false);
    }
  }

  const size = compact ? "px-3 py-1 text-xs" : "px-4 py-1.5 text-sm";
  if (asking) {
    return (
      <span className="inline-flex flex-wrap items-center gap-2 text-sm">
        <span>{t("Geri alınamaz.")}</span>
        <button type="button" disabled={busy} onClick={() => void run("destroy")} className={`rounded-full bg-red-700 font-medium text-white hover:bg-red-800 disabled:opacity-50 ${size}`}>
          {t("Evet, kalıcı sil")}
        </button>
        <button type="button" onClick={() => setAsking(false)} className="underline">
          {t("Vazgeç")}
        </button>
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" disabled={busy} onClick={() => void run("restore")} className={`rounded-full bg-accent font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50 ${size}`}>
        {t("Geri yükle")}
      </button>
      <button type="button" disabled={busy} onClick={() => setAsking(true)} className={`rounded-full text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/40 ${size}`}>
        {t("Kalıcı sil")}
      </button>
    </span>
  );
}

// On a trashed writing's own page, for its owner.
export default function TrashBanner({ bookId, trashedAt }: { bookId: Id<"books">; trashedAt: number }) {
  const { t, locale } = useI18n();
  const goes = new Date(trashedAt + TRASH_DAYS * 86_400_000).toLocaleDateString(intlLocale(locale), { day: "numeric", month: "long" });
  return (
    <div role="status" className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-red-300 bg-red-50 px-5 py-4 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
      <span className="min-w-[14rem] flex-1">
        {t("Bu yazı çöp kutusunda; yalnızca sen görüyorsun. {date} tarihinde kalıcı olarak silinecek.", { date: goes })}
      </span>
      <TrashActions bookId={bookId} />
    </div>
  );
}
