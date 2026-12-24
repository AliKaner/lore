"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { buttonDanger, buttonPrimary, buttonQuiet, buttonSmall, inputBase, pageStandard, pageY, sectionGap } from "@/lib/ui";
import EmptyState from "@/components/EmptyState";
import { Busy, Skeleton, SkeletonLines } from "@/components/Skeleton";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { CategoryChip, StatusChip, WISH_STATUSES, WishAuthor, WishVoteButton, type WishStatus } from "@/components/WishBits";
import { intlLocale, useI18n } from "@/lib/i18n";
import Select from "@/components/Select";

export default function WishPostPage({ params }: { params: Promise<{ postId: Id<"wishPosts"> }> }) {
  const { postId } = use(params);
  const { t, locale } = useI18n();
  const router = useRouter();
  const showToast = useToast();
  const found = useQuery(api.wishlist.get, { postId });
  const addComment = useMutation(api.wishlist.addComment);
  const removeComment = useMutation(api.wishlist.removeComment);
  const removePost = useMutation(api.wishlist.removePost);
  const setStatus = useMutation(api.wishlist.setStatus);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [confirming, setConfirming] = useState<Id<"wishComments"> | "post" | null>(null);
  const [busy, setBusy] = useState(false);

  const date = (time: number) => new Date(time).toLocaleDateString(intlLocale(locale), { day: "numeric", month: "short", year: "numeric" });
  const backLink = (
    <Link href="/wishlist" className="link-draw inline-block text-sm text-muted hover:text-foreground">← {t("İstek listesine dön")}</Link>
  );

  if (found === undefined) {
    return (
      <main className={`${pageStandard} ${pageY}`}>
        <Busy label={t("Yükleniyor…")}>
          <Skeleton className="h-4 w-40" />
          <div className="mt-6 flex gap-4">
            <Skeleton className="h-24 w-20 rounded-xl" />
            <div className="flex-1">
              <Skeleton className="h-9 w-3/4" />
              <SkeletonLines lines={4} className="mt-5" />
            </div>
          </div>
        </Busy>
      </main>
    );
  }
  if (found === null) {
    return (
      <main className={`${pageStandard} ${pageY}`}>
        {backLink}
        <EmptyState art="lost" title={t("Bu istek bulunamadı")} actions={<Link href="/wishlist" className={buttonPrimary}>{t("İstek listesine dön")}</Link>}>
          {t("Silinmiş ya da hiç var olmamış olabilir.")}
        </EmptyState>
      </main>
    );
  }

  const { post, comments, viewerIsAdmin } = found;

  async function run(action: () => Promise<unknown>, done?: string) {
    setBusy(true);
    try {
      await action();
      if (done) showToast(done, "success");
      return true;
    } catch (err) {
      showToast(toastErrorMessage(err));
      return false;
    } finally {
      setBusy(false);
      setConfirming(null);
    }
  }

  async function submitComment(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    try {
      await addComment({ postId, body: text });
      setText("");
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setSending(false);
    }
  }

  async function deletePost() {
    if (await run(() => removePost({ postId }), t("İstek silindi."))) router.push("/wishlist");
  }

  return (
    <main className={`${pageStandard} ${pageY}`}>
      {backLink}

      <article className="mt-6 flex gap-4 sm:gap-6">
        <WishVoteButton postId={post.id} voteCount={post.voteCount} voted={post.iVoted} status={post.status} large />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <CategoryChip category={post.category} />
            <StatusChip status={post.status} />
          </div>
          <h1 className="mt-3 font-display text-3xl leading-tight tracking-tight sm:text-4xl">{post.title}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
            <WishAuthor username={post.authorUsername} hasPlus={post.authorHasPlus} isAdmin={post.authorIsAdmin} />
            <span>{date(post.createdAt)}</span>
            <span>{t("{n} beğeni", { n: post.voteCount })}</span>
          </div>
          <p className="mt-6 whitespace-pre-wrap break-words leading-relaxed">{post.body}</p>

          {(viewerIsAdmin || post.mine) && (
            <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-border pt-5 text-sm">
              {viewerIsAdmin && (
                <label className="flex items-center gap-2 text-muted">
                  {t("Durumu değiştir")}
                  <Select
                    value={post.status}
                    disabled={busy}
                    onChange={(event) => void run(() => setStatus({ postId, status: event.target.value as WishStatus }), t("Durum güncellendi."))}
                    className="h-10 rounded-lg border border-border bg-surface px-3 text-sm text-foreground outline-none transition-colors hover:border-border-hover focus:border-accent"
                  >
                    {WISH_STATUSES.map((entry) => (
                      <option key={entry.id} value={entry.id}>{t(entry.label)}</option>
                    ))}
                  </Select>
                </label>
              )}
              {confirming === "post" ? (
                <span className="ml-auto inline-flex flex-wrap items-center justify-end gap-x-3 gap-y-2 text-muted">
                  {t("Bu istek, oyları ve yorumlarıyla birlikte silinsin mi?")}
                  <button type="button" disabled={busy} onClick={() => void deletePost()} className={`${buttonDanger} ${buttonSmall}`}>{t("Evet, sil")}</button>
                  <button type="button" onClick={() => setConfirming(null)} className={`${buttonQuiet} ${buttonSmall}`}>{t("Vazgeç")}</button>
                </span>
              ) : (
                <button type="button" onClick={() => setConfirming("post")} className={`${buttonQuiet} ${buttonSmall} ml-auto hover:!text-red-700`}>{t("İsteği sil")}</button>
              )}
            </div>
          )}
        </div>
      </article>

      <section className={sectionGap}>
        <h2 className="font-display text-2xl">{t("Yorumlar")} <span className="text-base text-muted">({comments.length})</span></h2>
        <form onSubmit={(event) => void submitComment(event)} className="mt-5 flex flex-col items-start gap-3">
          <textarea
            value={text}
            maxLength={2000}
            rows={3}
            onChange={(event) => setText(event.target.value)}
            placeholder={t("Bir yorum yaz…")}
            className={`${inputBase} bg-transparent`}
          />
          <button type="submit" disabled={sending || !text.trim()} className={buttonPrimary}>
            {sending ? t("Gönderiliyor…") : t("Gönder")}
          </button>
        </form>

        {comments.length === 0 ? (
          <p className="mt-6 text-sm text-muted">{t("Henüz yorum yok. İlk yorumu sen yaz.")}</p>
        ) : (
          <ul data-stagger className="mt-8 flex flex-col gap-3">
            {comments.map((comment) => (
              <li key={comment.id} className="group rounded-2xl border border-border bg-surface p-4 text-sm">
                <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                  <WishAuthor username={comment.authorUsername} hasPlus={comment.authorHasPlus} isAdmin={comment.authorIsAdmin} />
                  <span>{date(comment.createdAt)}</span>
                  {(comment.mine || viewerIsAdmin) &&
                    (confirming === comment.id ? (
                      <span className="ml-auto inline-flex items-center gap-1.5">
                        <span>{t("Yorum silinsin mi?")}</span>
                        <button type="button" disabled={busy} onClick={() => void run(() => removeComment({ commentId: comment.id }), t("Yorum silindi."))} className="rounded-lg px-2 py-1 font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:text-red-300 dark:hover:bg-red-950/40">{t("Evet, sil")}</button>
                        <button type="button" onClick={() => setConfirming(null)} className="rounded-lg px-2 py-1 hover:text-foreground">{t("Vazgeç")}</button>
                      </span>
                    ) : (
                      <button type="button" onClick={() => setConfirming(comment.id)} className="ml-auto rounded-lg px-2 py-1 opacity-0 transition-opacity hover:text-red-700 focus:opacity-100 group-hover:opacity-100 max-sm:opacity-100">{t("Sil")}</button>
                    ))}
                </div>
                <p className="whitespace-pre-wrap break-words leading-relaxed">{comment.body}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
