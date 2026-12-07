"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import EmptyState from "@/components/EmptyState";
import NotFoundState from "@/components/NotFoundState";
import PlusBadge from "@/components/PlusBadge";
import { Busy, ListSkeleton } from "@/components/Skeleton";
import { useI18n } from "@/lib/i18n";
import { timeAgo, useNow } from "@/lib/useNow";

export default function AdminSupportPage() {
  const { t, locale } = useI18n();
  const now = useNow();
  const isAdmin = useQuery(api.support.amAdmin);
  const [status, setStatus] = useState<"open" | "closed">("open");
  const inbox = useQuery(api.support.adminInbox, isAdmin ? { status } : "skip");

  // A page that doesn't say it exists for anyone else.
  if (isAdmin === false) return <NotFoundState />;
  if (isAdmin === undefined || inbox === undefined) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
        <Busy label={t("Yükleniyor…")}>
          <ListSkeleton rows={4} />
        </Busy>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-caramel">{t("Yönetim")}</p>
      <h1 className="mt-2 font-display text-5xl tracking-tight">{t("Destek kutusu")}</h1>
      <p className="mt-3 text-muted">
        {inbox.unreadTotal > 0 ? t("{count} okunmamış mesaj", { count: inbox.unreadTotal }) : t("Okunmamış mesaj yok.")}
      </p>

      <div className="mt-6 flex gap-2" role="tablist">
        {(["open", "closed"] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={status === value}
            onClick={() => setStatus(value)}
            className={`rounded-full border px-3 py-1 text-sm ${status === value ? "border-accent bg-accent-soft/60" : "border-border text-muted hover:text-foreground"}`}
          >
            {value === "open" ? t("Açık konuşmalar") : t("Kapatılanlar")}
          </button>
        ))}
      </div>

      {inbox.threads.length === 0 ? (
        <EmptyState compact title={status === "open" ? t("Açık konuşma yok") : t("Kapalı konuşma yok")}>
          <p>{t("Yeni mesajlar geldiğinde burada görünür.")}</p>
        </EmptyState>
      ) : (
        <ul className="mt-6 flex flex-col gap-3">
          {inbox.threads.map((thread) => (
            <li key={thread.threadId}>
              <Link
                href={`/admin/support/${thread.threadId}`}
                className={`flex items-start justify-between gap-4 rounded-2xl border p-4 transition-colors hover:border-accent ${
                  thread.hasPlus ? "border-caramel/60 bg-caramel/5" : "border-border bg-surface"
                }`}
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 font-medium">
                    <span className="truncate">{thread.username ? `@${thread.username}` : t("Bilinmeyen yazar")}</span>
                    {thread.hasPlus && <PlusBadge compact />}
                  </p>
                  <p className={`mt-1 line-clamp-2 text-sm ${thread.unreadForAdmin > 0 ? "text-foreground" : "text-muted"}`}>{thread.preview}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <span className="text-xs text-muted">{timeAgo(thread.lastMessageAt, now, locale)}</span>
                  {thread.unreadForAdmin > 0 && (
                    <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-accent-contrast">{thread.unreadForAdmin}</span>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
