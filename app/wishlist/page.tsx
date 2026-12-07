"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { buttonPrimary } from "@/lib/ui";
import EmptyState from "@/components/EmptyState";
import { Busy, Skeleton } from "@/components/Skeleton";
import WishPostForm from "@/components/WishPostForm";
import {
  CategoryChip,
  StatusChip,
  WISH_CATEGORIES,
  WISH_STATUSES,
  WishAuthor,
  WishVoteButton,
  type WishCategory,
  type WishStatus,
} from "@/components/WishBits";
import { intlLocale, useI18n } from "@/lib/i18n";

type Sort = "top" | "new";

const filterChip = (active: boolean) =>
  `rounded-full border px-3 py-1 text-sm transition-colors ${
    active ? "border-accent bg-accent-soft text-foreground" : "border-border text-muted hover:border-border-hover"
  }`;

export default function WishlistPage() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [sort, setSort] = useState<Sort>("top");
  const [category, setCategory] = useState<WishCategory | "all">("all");
  const [status, setStatus] = useState<WishStatus | "all">("all");
  const [adding, setAdding] = useState(false);
  const nextUp = useQuery(api.wishlist.nextUp, {});
  const posts = useQuery(api.wishlist.list, {
    sort,
    category: category === "all" ? undefined : category,
    status,
  });

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
      <section className="relative overflow-hidden rounded-2xl border border-border bg-surface px-6 py-8 sm:px-10 sm:py-10">
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-[linear-gradient(90deg,transparent,var(--caramel),transparent)] opacity-70" />
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-caramel-strong">{t("İstek listesi")}</p>
        <h1 className="mt-2 font-display text-3xl leading-tight tracking-tight sm:text-4xl">
          {t("En çok beğenilen istek, bir sonraki güncellemede yapılır.")}
        </h1>
        <div className="mt-5">
          {nextUp === undefined ? (
            <Skeleton className="h-14 w-full max-w-md rounded-xl" />
          ) : nextUp === null ? (
            <p className="text-muted">{t("Henüz bir istek yok. İlkini sen paylaş, sıradaki sen ol.")}</p>
          ) : (
            <Link href={`/wishlist/${nextUp.id}`} className="group inline-flex max-w-full items-center gap-4 rounded-xl border border-border bg-background px-4 py-3 transition-colors hover:border-accent">
              <span className="font-display text-3xl tabular-nums text-accent">{nextUp.voteCount}</span>
              <span className="min-w-0">
                <span className="block text-xs uppercase tracking-[0.12em] text-muted">{t("Şu an sırada")} · {t("{n} beğeni", { n: nextUp.voteCount })}</span>
                <span className="block truncate font-display text-xl group-hover:text-accent">{nextUp.title}</span>
              </span>
              <StatusChip status={nextUp.status} />
            </Link>
          )}
        </div>
      </section>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full border border-border p-0.5" role="tablist" aria-label={t("Sırala")}>
          {([["top", "En çok beğenilenler"], ["new", "Yeni"]] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={sort === id}
              onClick={() => setSort(id)}
              className={`rounded-full px-4 py-1.5 text-sm transition-colors ${sort === id ? "bg-accent text-accent-contrast" : "text-muted hover:text-foreground"}`}
            >
              {t(label)}
            </button>
          ))}
        </div>
        {!adding && (
          <button type="button" onClick={() => setAdding(true)} className={`${buttonPrimary} rounded-xl`}>
            {t("+ Yeni istek")}
          </button>
        )}
      </div>

      {adding && (
        <div className="mt-5">
          <WishPostForm onCancel={() => setAdding(false)} onCreated={(postId) => router.push(`/wishlist/${postId}`)} />
        </div>
      )}

      <div className="mt-5 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("Kategori")}>
          <button type="button" aria-pressed={category === "all"} onClick={() => setCategory("all")} className={filterChip(category === "all")}>{t("Tümü")}</button>
          {WISH_CATEGORIES.map((entry) => (
            <button key={entry.id} type="button" aria-pressed={category === entry.id} onClick={() => setCategory(entry.id)} className={filterChip(category === entry.id)}>
              {t(entry.label)}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("Durum")}>
          <button type="button" aria-pressed={status === "all"} onClick={() => setStatus("all")} className={filterChip(status === "all")}>{t("Tümü")}</button>
          {WISH_STATUSES.map((entry) => (
            <button key={entry.id} type="button" aria-pressed={status === entry.id} onClick={() => setStatus(entry.id)} className={filterChip(status === entry.id)}>
              {t(entry.label)}
            </button>
          ))}
        </div>
      </div>

      {posts === undefined ? (
        <Busy label={t("Yükleniyor…")} className="mt-6 flex flex-col gap-3">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-2xl" />
          ))}
        </Busy>
      ) : posts.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            compact
            art="blank"
            title={category === "all" && status === "all" ? t("Henüz bir istek yok") : t("Bu süzgece uyan istek yok")}
            actions={
              !adding && (
                <button type="button" onClick={() => setAdding(true)} className={`${buttonPrimary} rounded-xl`}>
                  {t("+ Yeni istek")}
                </button>
              )
            }
          >
            {t("Booktions’ta görmek istediğin bir şey mi var? Yaz, herkes oylasın.")}
          </EmptyState>
        </div>
      ) : (
        <ul className="mt-6 flex flex-col gap-3">
          {posts.map((post) => (
            <li key={post.id} className="flex gap-4 rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-border-hover sm:p-5">
              <WishVoteButton postId={post.id} voteCount={post.voteCount} voted={post.iVoted} status={post.status} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <CategoryChip category={post.category} />
                  <StatusChip status={post.status} />
                </div>
                <Link href={`/wishlist/${post.id}`} className="group mt-2 block">
                  <h2 className="font-display text-xl leading-snug group-hover:text-accent">{post.title}</h2>
                  <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted">{post.preview}</p>
                </Link>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                  <WishAuthor username={post.authorUsername} hasPlus={post.authorHasPlus} isAdmin={post.authorIsAdmin} />
                  <span>{new Date(post.createdAt).toLocaleDateString(intlLocale(locale), { day: "numeric", month: "short", year: "numeric" })}</span>
                  <Link href={`/wishlist/${post.id}`} className="hover:text-foreground">{t("{n} yorum", { n: post.commentCount })}</Link>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
