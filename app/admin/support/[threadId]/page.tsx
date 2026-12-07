"use client";

import { use, useEffect } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import NotFoundState from "@/components/NotFoundState";
import PlusBadge from "@/components/PlusBadge";
import { Busy, ListSkeleton } from "@/components/Skeleton";
import SupportThread from "@/components/SupportThread";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import { buttonSecondary, buttonSmall } from "@/lib/ui";

export default function AdminSupportThreadPage({ params }: { params: Promise<{ threadId: Id<"supportThreads"> }> }) {
  const { threadId } = use(params);
  const { t } = useI18n();
  const showToast = useToast();
  const isAdmin = useQuery(api.support.amAdmin);
  const data = useQuery(api.support.adminThread, isAdmin ? { threadId } : "skip");
  const reply = useMutation(api.support.adminReply);
  const markRead = useMutation(api.support.adminMarkRead);
  const setStatus = useMutation(api.support.setStatus);
  const unread = data?.thread.unreadForAdmin ?? 0;

  useEffect(() => {
    if (unread > 0) void markRead({ threadId });
  }, [unread, markRead, threadId]);

  if (isAdmin === false || data === null) return <NotFoundState />;
  if (isAdmin === undefined || data === undefined) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6 sm:py-14">
        <Busy label={t("Yükleniyor…")}>
          <ListSkeleton rows={3} />
        </Busy>
      </main>
    );
  }

  const closed = data.thread.status === "closed";
  async function toggle() {
    try {
      await setStatus({ threadId, status: closed ? "open" : "closed" });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6 sm:py-14">
      <Link href="/admin/support" className="link-draw text-sm text-muted hover:text-foreground">← {t("Destek kutusu")}</Link>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <h1 className="flex items-center gap-2 font-display text-4xl tracking-tight">
          {data.username ? `@${data.username}` : t("Bilinmeyen yazar")}
          {data.hasPlus && <PlusBadge compact />}
        </h1>
        <button type="button" onClick={toggle} className={`${buttonSecondary} ${buttonSmall}`}>
          {closed ? t("Konuşmayı yeniden aç") : t("Konuşmayı kapat")}
        </button>
      </div>
      {closed && <p className="mt-2 text-sm text-muted">{t("Bu konuşma kapalı. Yazar yeni bir mesaj gönderirse yeniden açılır.")}</p>}

      <div className="mt-8 sm:mt-10">
        <SupportThread
          messages={data.messages}
          viewer="admin"
          onSend={(body) => reply({ threadId, body })}
          placeholder={t("Yanıtını yaz…")}
        />
      </div>
    </main>
  );
}
