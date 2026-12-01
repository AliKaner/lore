"use client";

import { use, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import ReadAloud from "@/components/ReadAloud";
import Proposals from "@/components/Proposals";
import MarginCards from "@/components/MarginCards";
import { NoteLayer, NotesList } from "@/components/PassageNotes";
import ChapterBookmark from "@/components/Bookmark";
import ReaderTools from "@/components/ReaderTools";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, PencilLine, Play } from "lucide-react";
import SpeedReader from "@/components/SpeedReader";
import { useBookNames } from "@/lib/bookNames";
import { flowWords, type NameEntry } from "@/lib/editorExtensions";
import { readPref, writePref } from "@/lib/readingPrefs";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { ChapterReader } from "@/components/Editor";
import LikeButton from "@/components/LikeButton";
import ShareButton from "@/components/ShareButton";
import CommentSection from "@/components/CommentSection";
import QuoteCard from "@/components/QuoteCard";
import ReportButton from "@/components/ReportButton";
import Loading from "@/components/Loading";
import DeleteButton from "@/components/DeleteButton";
import { PublishDraftButton, useWhen } from "@/components/Drafts";
import NotFoundState from "@/components/NotFoundState";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { buttonLink, pillInactive } from "@/lib/ui";
import { isOpenToBranches } from "@/convex/writingKinds";
import { useKindConfig } from "@/lib/localized";
import { useI18n } from "@/lib/i18n";
import { ReadingTracker } from "@/components/Goals";
import { useCommunityOpen } from "@/lib/community";

const NO_NAMES: NameEntry[] = [];

export default function ChapterPage({
  params,
}: {
  params: Promise<{ bookId: Id<"books">; chapterId: Id<"chapters"> }>;
}) {
  const { bookId, chapterId } = use(params);
  const chapter = useQuery(api.chapters.get, { chapterId });
  const children = useQuery(api.chapters.listChildren, {
    bookId,
    parentChapterId: chapterId,
  });
  const me = useQuery(api.users.me);
  const book = useQuery(api.books.get, { bookId });
  const role = useQuery(api.members.myRole, { bookId });
  const markRead = useMutation(api.reading.markChapterRead);
  const markCanonical = useMutation(api.chapters.markCanonical);
  const showToast = useToast();
  const communityOpen = useCommunityOpen();
  const bookNames = useBookNames(bookId);
  const [bionic, setBionic] = useState(() => readPref("bionic", false));
  const [showNames, setShowNames] = useState(() => readPref("names", true));
  const [flowOpen, setFlowOpen] = useState(false);
  const bookmarkKey = `booktion:bookmark:${bookId}`;
  const [bookmark, setBookmark] = useState<number | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const value = Number(window.localStorage.getItem(bookmarkKey));
      return Number.isFinite(value) && value >= 0 && value <= 1 ? value : null;
    } catch {
      return null;
    }
  });
  const { t, num, locale } = useI18n();
  const [scrollProgress, setScrollProgress] = useState(0);
  const when = useWhen();
  const readerRef = useRef<HTMLDivElement>(null);
  const localizedCfg = useKindConfig(book);
  const content = chapter?.content ?? "";
  const words = useMemo(() => flowWords(content), [content]);
  const router = useRouter();
  const parent = useQuery(
    api.chapters.get,
    chapter?.parentChapterId ? { chapterId: chapter.parentChapterId } : "skip",
  );
  // The main line continues through the chosen child; the others are
  // branches.
  const next = children?.find((c) => c.isCanonical) ?? children?.[0];
  const branches = (children ?? []).filter((c) => c._id !== next?._id);
  const prevHref = parent ? `/book/${bookId}/chapter/${parent._id}` : null;
  const nextHref = next ? `/book/${bookId}/chapter/${next._id}` : null;

  // ← and → turn the page, as in an e-reader.
  const turnPage = useEffectEvent((event: KeyboardEvent) => {
    if (flowOpen || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("input, textarea, [contenteditable='true']")) return;
    if (event.key === "ArrowRight" && nextHref) router.push(nextHref);
    if (event.key === "ArrowLeft" && prevHref) router.push(prevHref);
  });
  useEffect(() => {
    window.addEventListener("keydown", turnPage);
    return () => window.removeEventListener("keydown", turnPage);
  }, []);
  useEffect(() => {
    const updateProgress = () => {
      const height = document.documentElement.scrollHeight - window.innerHeight;
      setScrollProgress(height > 0 ? Math.round((window.scrollY / height) * 100) : 0);
    };
    updateProgress();
    window.addEventListener("scroll", updateProgress, { passive: true });
    window.addEventListener("resize", updateProgress);
    return () => {
      window.removeEventListener("scroll", updateProgress);
      window.removeEventListener("resize", updateProgress);
    };
  }, []);

  function chooseBionic(value: boolean) {
    setBionic(value);
    writePref("bionic", value);
  }
  function chooseNames(value: boolean) {
    setShowNames(value);
    writePref("names", value);
  }

  function saveBookmark() {
    const height = document.documentElement.scrollHeight - window.innerHeight;
    const value = height > 0 ? Math.min(1, Math.max(0, window.scrollY / height)) : 0;
    setBookmark(value);
    try {
      window.localStorage.setItem(bookmarkKey, String(value));
    } catch {
      // Keep the bookmark for this visit even when storage is blocked.
    }
  }

  function goBookmark() {
    if (bookmark === null) return;
    const height = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo({ top: Math.max(0, bookmark * height), behavior: "smooth" });
  }

  useEffect(() => {
    if (chapter?.status === "published" && me) {
      void markRead({ chapterId });
    }
  }, [chapter?.status, me, chapterId, markRead]);

  if (chapter === undefined) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-10">
        <Loading />
      </main>
    );
  }
  if (chapter === null) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-10">
        <NotFoundState title={t("Bu bölüm bulunamadı")} />
      </main>
    );
  }

  const canBranch = me !== null && me !== undefined;
  const isAuthor = me?._id === chapter.authorId;
  // The owner decides the main line; co-authors write on as the owner does.
  const ownsBook = me?._id === book?.ownerId;
  const isBookOwner = ownsBook || role === "coauthor";
  const cfg = localizedCfg;
  const writeNextLabel = isBookOwner
    ? cfg.continueCta
    : (communityOpen || !!book?.classic) && book?.visibility === "public" && book && isOpenToBranches(book)
      ? cfg.branchCta
      : undefined;

  async function handleMarkCanonical(targetChapterId: Id<"chapters">) {
    try {
      await markCanonical({ chapterId: targetChapterId });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <Link href={`/book/${bookId}`} className="inline-flex items-center gap-1.5 text-sm text-muted">
        <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" /> {cfg.mapLabel}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-2 mt-2 mb-4">
        <h1 className="text-2xl font-semibold">{chapter.title}</h1>
        {isAuthor && (
          <Link
            href={`/book/${bookId}/chapter/${chapterId}/edit`}
            className={buttonLink}
          >
            {t("Düzenle")}
          </Link>
        )}
      </div>
      {isAuthor && (chapter.status === "draft" || book?.visibility === "private") && (
        <p className="-mt-2 mb-4 inline-flex items-center gap-2 rounded-full bg-caramel-soft px-3 py-1 text-xs text-foreground/80">
          <span className="h-1.5 w-1.5 rounded-full bg-caramel" aria-hidden="true" />
          {chapter.status === "draft"
            ? chapter.publishAt
              ? t("Taslak · {when} yayınlanacak", { when: when(chapter.publishAt) })
              : t("Taslak: bunu yalnızca sen görüyorsun")
            : t("Yazın gizli: bunu yalnızca sen görüyorsun")}
          {chapter.status === "draft" && (
            <PublishDraftButton
              chapterId={chapter._id}
              bookPrivate={book?.visibility === "private"}
              ownsBook={ownsBook}
              className="-my-0.5 -mr-2 ml-1 rounded-full bg-accent px-2.5 py-0.5 text-xs font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50"
            />
          )}
        </p>
      )}

      <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <div
          role="group"
          aria-label={t("Okuma modu")}
          className="inline-flex rounded-full border border-border p-0.5"
        >
          {[
            { value: false, label: t("Normal") },
            { value: true, label: t("Biyonik") },
          ].map((option) => (
            <button
              key={option.label}
              aria-pressed={bionic === option.value}
              onClick={() => chooseBionic(option.value)}
              title={
                option.value
                  ? t("Kelimelerin başı kalın: göz kelimeyi daha hızlı tanır")
                  : undefined
              }
              className={`rounded-full px-3 py-1 transition-colors ${
                bionic === option.value
                  ? "bg-accent text-accent-contrast"
                  : "text-muted hover:text-foreground"
              }`}
            >
              {option.value ? <><b>{t("Biy")}</b>{t("onik")}</> : option.label}
            </button>
          ))}
        </div>
        <button
          onClick={() => setFlowOpen(true)}
          disabled={words.length === 0}
          title={t("Kelimeler tek tek, seçtiğin hızda akar")}
          className={`${pillInactive} disabled:opacity-40`}
        >
          <Play aria-hidden="true" className="h-3.5 w-3.5" /> {t("Akış ile oku")}
        </button>
        {words.length > 0 && <ReadAloud container={readerRef} lang={book?.language ?? locale} />}
        <button type="button" onClick={saveBookmark} title={t("Buraya ayraç koy")} className={pillInactive}>
          ⚑ {t("Ayraç")}
        </button>
        {bookmark !== null && (
          <button type="button" onClick={goBookmark} title={t("Ayraçlı yere git")} className={pillInactive}>
            {t("Ayraçlı yere dön")}
          </button>
        )}
        {bookNames.length > 0 && (
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-muted">
            <input
              type="checkbox"
              checked={showNames}
              onChange={(event) => chooseNames(event.target.checked)}
              className="accent-[var(--caramel)]"
            />
            {t("Evrendeki adları vurgula")}
          </label>
        )}
        <span className="ml-auto" />
        <ChapterBookmark container={readerRef} chapterId={chapterId} />
        <ReadingTracker chapterId={chapterId} />
        <span className="text-xs text-muted tabular-nums">
          {t("{n} kelime", { n: num(words.length) })} · {t("~{n} dk", { n: Math.max(1, Math.round(words.length / 220)) })}
        </span>
      </div>

      <div
        ref={readerRef}
        className={`relative ${book?.kind === "poetry" ? "poem-reading" : ""} ${book?.kind === "lyrics" ? "poem-reading lyrics-reading" : ""}`}
      >
        <ChapterReader
          key={chapterId}
          content={chapter.content}
          names={showNames ? bookNames : NO_NAMES}
          bionic={bionic}
          lyrics={book?.kind === "lyrics"}
        />
        {showNames && <MarginCards container={readerRef} bookId={bookId} />}
        <NoteLayer container={readerRef} chapterId={chapterId} />
        <ReaderTools container={readerRef} chapterId={chapterId} />
      </div>
      <NotesList container={readerRef} chapterId={chapterId} />
      <section className="mt-10 rounded-2xl border border-accent/25 bg-accent-soft/35 p-5 text-center">
        <div className="mx-auto mb-4 flex max-w-xs items-center gap-3 text-xs text-muted">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-border">
            <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${scrollProgress}%` }} />
          </div>
          <span className="tabular-nums">{scrollProgress}%</span>
        </div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent">{t("Bölüm tamamlandı")}</p>
        <h2 className="mt-2 font-display text-2xl">{t("{n} kelimelik bir bölüm", { n: num(words.length) })}</h2>
        <p className="mt-2 text-sm text-muted">{t("İstersen ayraç koy, paylaş veya sonraki bölüme geç.")}</p>
      </section>

      {flowOpen && (
        <SpeedReader words={words} title={chapter.title} onClose={() => setFlowOpen(false)} />
      )}

      <div className="flex flex-wrap items-center gap-2 mt-6">
        {communityOpen && (
          <LikeButton
            targetType="chapter"
            targetId={chapterId}
            likeCount={chapter.likeCount}
          />
        )}
        <ShareButton
          targetType="chapter"
          targetId={chapterId}
          shareCount={chapter.shareCount}
        />
        <QuoteCard container={readerRef} title={chapter.title} />
        {canBranch && writeNextLabel && (
          <Link
            href={`/book/${bookId}/chapter/${chapterId}/write`}
            className={pillInactive}
          >
            <PencilLine aria-hidden="true" className="h-3.5 w-3.5" /> {writeNextLabel}
          </Link>
        )}
        {communityOpen && canBranch && !isAuthor && (
          <ReportButton targetType="chapter" targetId={chapterId} />
        )}
      </div>

      {book?.classic && (
        <p className="mt-8 text-xs text-muted">
          {book.classic.author}
          {book.classic.year ? `, ${book.classic.year}` : ""} ·{" "}
          <a href={book.classic.sourceUrl} target="_blank" rel="noreferrer" className="underline decoration-dotted underline-offset-2 hover:text-accent">
            {book.classic.source}
          </a>{" "}
          · {t(book.classic.license)}
        </p>
      )}

      {chapter.status === "published" && <Proposals bookId={bookId} chapterId={chapterId} />}

      {/* Turning the page */}
      <nav aria-label="Bölümler arasında" className="mt-12 grid gap-3 sm:grid-cols-2">
        {prevHref && parent ? (
          <Link
            href={prevHref}
            className="group rounded-xl border border-border bg-surface px-5 py-4 transition-colors hover:border-border-hover"
          >
            <span className="inline-flex items-center gap-1 text-xs text-muted">
              <ArrowLeft aria-hidden="true" className="h-3 w-3" /> {t("Önceki")}
            </span>
            <span className="mt-1 block truncate font-display text-lg text-foreground group-hover:text-accent">
              {parent.title}
            </span>
          </Link>
        ) : (
          <span className="hidden sm:block" />
        )}
        {children === undefined ? null : next && nextHref ? (
          <Link
            href={nextHref}
            className="group rounded-xl border border-accent/30 bg-accent-soft/50 px-5 py-4 text-right transition-colors hover:border-accent"
          >
            <span className="inline-flex items-center justify-end gap-1 text-xs text-accent">
              {t("Sonraki")} <ArrowRight aria-hidden="true" className="h-3 w-3" />
            </span>
            <span className="mt-1 block truncate font-display text-lg text-foreground group-hover:text-accent">
              {next.title}
            </span>
          </Link>
        ) : (
          <div className="rounded-xl border border-dashed border-border px-5 py-4 text-right">
            <span className="text-xs text-muted">{t("Burada bitiyor")}</span>
            <span className="mt-1 block text-sm text-muted">
              {isBookOwner ? t("Devamını yazmak sana kalmış.") : t("Henüz bir devamı yok.")}
            </span>
          </div>
        )}
      </nav>
      {(prevHref || nextHref) && (
        <p className="mt-2 hidden text-center text-[11px] text-muted sm:block">
          {t("← → tuşlarıyla da sayfa çevirebilirsin")}
        </p>
      )}

      {branches.length > 0 && (
        <div className="mt-10">
          <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">
            {t("Buradan ayrılan başka dallar")}
          </h2>
          <ul className="mt-3 flex flex-col gap-2">
            {branches.map((child) => (
              <li key={child._id} className="flex flex-wrap items-center gap-3">
                <Link
                  href={`/book/${bookId}/chapter/${child._id}`}
                  className="font-display text-lg text-foreground underline decoration-border-hover underline-offset-4 hover:text-accent"
                >
                  {child.title}
                </Link>
                {ownsBook && (
                  <button
                    onClick={() => void handleMarkCanonical(child._id)}
                    className={buttonLink}
                  >
                    {t("ana hat yap")}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {communityOpen && <CommentSection targetType="chapter" targetId={chapterId} />}

      {((isAuthor && children?.length === 0) || ownsBook) && (
        <div className="mt-12 border-t border-border pt-4">
          <DeleteButton
            target={{ kind: "chapter", id: chapterId }}
            label={t("Bu bölümü sil")}
            afterDelete={({ parentChapterId }) =>
              parentChapterId
                ? `/book/${bookId}/chapter/${parentChapterId}`
                : `/book/${bookId}`
            }
          />
        </div>
      )}
    </main>
  );
}
