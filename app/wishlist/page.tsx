"use client";

import SegmentTrack from "@/components/SegmentTrack";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { buttonPrimary, cardHover, groupGap, pageStandard, pageY } from "@/lib/ui";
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
import Select from "@/components/Select";

type Sort = "top" | "new";

const filterSelect = "rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none transition-colors hover:border-border-hover focus:border-accent";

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
    <main className={`${pageStandard} ${pageY}`}>
      <section className="relative overflow-hidden rounded-2xl border border-border bg-surface px-5 py-5 sm:px-7 sm:py-6">
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-[linear-gradient(90deg,transparent,var(--caramel),transparent)] opacity-70" />
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-caramel-strong">{t("İstek listesi")}</p>
        <h1 className="mt-1.5 font-display text-2xl leading-tight tracking-tight sm:text-3xl">
          {t("En çok beğenilen istek, bir sonraki güncellemede yapılır.")}
        </h1>
        <div className="mt-3">
          {nextUp === undefined ? (
            <Skeleton className="h-14 w-full max-w-md rounded-xl" />
          ) : nextUp === null ? (
            <p className="text-sm text-muted">{t("Henüz bir istek yok. İlkini sen paylaş, sıradaki sen ol.")}</p>
          ) : (
            <Link href={`/wishlist/${nextUp.id}`} className="group inline-flex max-w-full items-center gap-3 rounded-lg border border-border bg-background px-3.5 py-2 transition-colors hover:border-accent">
              <span className="font-display text-2xl tabular-nums text-accent">{nextUp.voteCount}</span>
              <span className="min-w-0">
                <span className="block text-xs uppercase tracking-[0.12em] text-muted">{t("Şu an sırada")} · {t("{n} beğeni", { n: nextUp.voteCount })}</span>
                <span className="block truncate font-display text-lg group-hover:text-accent">{nextUp.title}</span>
              </span>
              <StatusChip status={nextUp.status} />
            </Link>
          )}
        </div>
      </section>

      <div className={`${groupGap} flex flex-wrap items-center gap-3`}>
        <SegmentTrack indicator="bg-accent" className="inline-flex shrink-0 border border-border !p-[3px]" role="tablist" aria-label={t("Sırala")}>
          {([["top", "En çok beğenilenler"], ["new", "Yeni"]] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={sort === id}
              onClick={() => setSort(id)}
              className={`whitespace-nowrap px-4 text-sm transition-colors ${sort === id ? "text-accent-contrast" : "text-muted hover:text-foreground"}`}
            >
              {t(label)}
            </button>
          ))}
        </SegmentTrack>
        <Select
          value={category}
          onChange={(event) => setCategory(event.target.value as WishCategory | "all")}
          aria-label={t("Kategori")}
          className={filterSelect}
        >
          <option value="all">{t("Tüm kategoriler")}</option>
          {WISH_CATEGORIES.map((entry) => <option key={entry.id} value={entry.id}>{t(entry.label)}</option>)}
        </Select>
        <Select
          value={status}
          onChange={(event) => setStatus(event.target.value as WishStatus | "all")}
          aria-label={t("Durum")}
          className={filterSelect}
        >
          <option value="all">{t("Tüm durumlar")}</option>
          {WISH_STATUSES.map((entry) => <option key={entry.id} value={entry.id}>{t(entry.label)}</option>)}
        </Select>
        {!adding && (
          <button type="button" onClick={() => setAdding(true)} className={`${buttonPrimary} ml-auto`}>
            {t("+ Yeni istek")}
          </button>
        )}
      </div>

      {adding && (
        <div className="mt-6">
          <WishPostForm onCancel={() => setAdding(false)} onCreated={(postId) => router.push(`/wishlist/${postId}`)} />
        </div>
      )}
      {posts === undefined ? (
        <Busy label={t("Yükleniyor…")} className={`${groupGap} flex flex-col gap-3`}>
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-2xl" />
          ))}
        </Busy>
      ) : posts.length === 0 ? (
        <div className={groupGap}>
          <EmptyState
            compact
            art="blank"
            title={category === "all" && status === "all" ? t("Henüz bir istek yok") : t("Bu süzgece uyan istek yok")}
            actions={
              !adding && (
                <button type="button" onClick={() => setAdding(true)} className={buttonPrimary}>
                  {t("+ Yeni istek")}
                </button>
              )
            }
          >
            {t("Booktions’ta görmek istediğin bir şey mi var? Yaz, herkes oylasın.")}
          </EmptyState>
        </div>
      ) : (
        <ul data-stagger className={`${groupGap} flex flex-col gap-3`}>
          {posts.map((post) => (
            <li key={post.id} className={`${cardHover} flex gap-4 !p-4 sm:!p-5`}>
              <WishVoteButton postId={post.id} voteCount={post.voteCount} voted={post.iVoted} status={post.status} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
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
                  <Link href={`/wishlist/${post.id}`} className="link-draw hover:text-foreground">{t("{n} yorum", { n: post.commentCount })}</Link>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
