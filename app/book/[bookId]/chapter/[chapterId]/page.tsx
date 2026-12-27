"use client";
import { writingLanguage } from "@/lib/locale";
import PageLoading from "@/components/PageLoading";

import { use, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import ReadAloud from "@/components/ReadAloud";
import Proposals from "@/components/Proposals";
import MarginCards from "@/components/MarginCards";
import { NoteLayer, NotesList } from "@/components/PassageNotes";
import ChapterBookmark from "@/components/Bookmark";
import ReaderTools from "@/components/ReaderTools";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Highlighter, PencilLine, Play } from "lucide-react";
import SpeedReader from "@/components/SpeedReader";
import { useBookNames } from "@/lib/bookNames";
import { flowWords, type NameEntry } from "@/lib/editorExtensions";
import { readPref, writePref } from "@/lib/readingPrefs";
import FontSelect from "@/components/FontSelect";
import { fontById } from "@/lib/fonts";
import { LOOK_DEFAULTS, useWritingLook } from "@/lib/writingLook";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { ChapterReader } from "@/components/ChapterReader";
import LikeButton from "@/components/LikeButton";
import ShareButton from "@/components/ShareButton";
import CommentSection from "@/components/CommentSection";
import QuoteCard from "@/components/QuoteCard";
import ReportButton from "@/components/ReportButton";
import DeleteButton from "@/components/DeleteButton";
import { PublishDraftButton, useWhen } from "@/components/Drafts";
import NotFoundState from "@/components/NotFoundState";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { buttonLink, buttonPrimary, buttonQuiet, buttonSecondary, buttonSmall, iconButton, pageNarrow, pageY, pillInactive, rowWrap } from "@/lib/ui";
import { isOpenToBranches } from "@/convex/writingKinds";
import { useKindConfig } from "@/lib/localized";
import { useI18n } from "@/lib/i18n";
import { ReadingTracker } from "@/components/Goals";
import { useCommunityOpen } from "@/lib/community";

const NO_NAMES: NameEntry[] = [];

// What makes a chapter "read": 20 seconds on screen or 60% scrolled.
const READ_SECONDS = 20;
const READ_SCROLL_PERCENT = 60;

// The bar at the end of a chapter. It keeps the scroll position to itself, so
// scrolling redraws these two lines and not the whole page. It shows the
// furthest point reached, so scrolling back up never undoes "chapter complete".
function ReadProgress({ onReadEnough }: { onReadEnough: (enough: true) => void }) {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const update = () => {
      const height = document.documentElement.scrollHeight - window.innerHeight;
      const next = height > 0 ? Math.round((window.scrollY / height) * 100) : 0;
      setProgress((prev) => Math.max(prev, next));
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  const enough = progress >= READ_SCROLL_PERCENT;
  useEffect(() => {
    if (enough) onReadEnough(true);
  }, [enough, onReadEnough]);
  return (
    <div className="mx-auto mb-5 flex max-w-xs items-center gap-3 text-xs text-muted">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-border">
        <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${progress}%` }} />
      </div>
      <span className="tabular-nums">{progress}%</span>
    </div>
  );
}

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
  const planCards = useQuery(api.planCards.list, { bookId });
  const markRead = useMutation(api.reading.markChapterRead);
  const markCanonical = useMutation(api.chapters.markCanonical);
  const showToast = useToast();
  const communityOpen = useCommunityOpen();
  const bookNames = useBookNames(bookId);
  const [bionic, setBionic] = useState(() => readPref("bionic", false));
  const [showNames, setShowNames] = useState(() => readPref("names", true));
  const [flowOpen, setFlowOpen] = useState(false);
  const { t, num, locale } = useI18n();
  // Set once, when enough of the chapter has been scrolled past to count as read.
  const [readEnough, setReadEnough] = useState(false);
  const when = useWhen();
  const [look, changeLook] = useWritingLook();
  const readingFont = fontById(look.font);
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
  function chooseBionic(value: boolean) {
    setBionic(value);
    writePref("bionic", value);
  }
  function chooseNames(value: boolean) {
    setShowNames(value);
    writePref("names", value);
  }

  // A chapter counts as read (and earns its points) once the reader has
  // stayed on it a while or got through most of it — not merely by opening it.
  const signedIn = !!me;
  useEffect(() => {
    if (chapter?.status !== "published" || !signedIn) return;
    if (readEnough) {
      void markRead({ chapterId });
      return;
    }
    let seconds = 0;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      seconds += 1;
      if (seconds >= READ_SECONDS) {
        window.clearInterval(timer);
        void markRead({ chapterId });
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [chapter?.status, signedIn, chapterId, markRead, readEnough]);

  if (chapter === undefined) return <PageLoading width="narrow" variant="reading" />;
  // The chapter's real book decides what is shown (and, in the book layout,
  // whether the +18 gate applies): a link that pairs a chapter with some
  // other book's id shows nothing.
  if (chapter === null || chapter.bookId !== bookId) {
    return (
      <main className={`${pageNarrow} ${pageY}`}>
        <NotFoundState title={t("Bu bölüm bulunamadı")} />
      </main>
    );
  }

  const canBranch = me !== null && me !== undefined;
  const isAuthor = me?._id === chapter.authorId;
  const quoteSource = [book?.title, book?.classic?.author].filter(Boolean).join(" · ");
  // The owner decides the main line; co-authors write on as the owner does.
  const ownsBook = me?._id === book?.ownerId;
  const isBookOwner = ownsBook || role === "coauthor";
  const cfg = localizedCfg;
  const chapterPlan = planCards?.find((card) => card.chapterId === chapterId);
  // A quote from here may become a public page only while anyone may read the passage.
  const quotable =
    chapter.status === "published" &&
    book?.visibility === "public" &&
    book.trashedAt === undefined &&
    book.adult !== true &&
    book.smut !== true;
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
    <main className={`${pageNarrow} ${pageY}`}>
      <Link href={`/book/${bookId}`} className="link-draw inline-flex items-center gap-1.5 text-sm text-muted transition-colors hover:text-foreground">
        <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" /> {cfg.mapLabel}
      </Link>
      <div className="mb-5 mt-4 flex items-start justify-between gap-3">
        <h1 className="min-w-0 text-2xl font-semibold">{chapter.title}</h1>
        {isAuthor && (
          <Link
            href={`/book/${bookId}/chapter/${chapterId}/edit`}
            className={`${buttonQuiet} ${buttonSmall} -mr-2 shrink-0`}
          >
            <PencilLine aria-hidden="true" className="h-3.5 w-3.5" /> {t("Düzenle")}
          </Link>
        )}
      </div>
      {isAuthor && (chapter.status === "draft" || book?.visibility === "private") && (
        <p className="mb-5 inline-flex flex-wrap items-center gap-2 rounded-full bg-caramel-soft px-3 py-1 text-xs text-foreground/80">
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
              className={`${buttonPrimary} !h-6 !rounded-lg !px-2.5 !text-xs !shadow-none -my-0.5 -mr-2 ml-1`}
            />
          )}
        </p>
      )}
      {isBookOwner && chapterPlan?.synopsis && (
        <section className="mb-6 rounded-2xl border border-border bg-surface px-5 py-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">{t("Bölüm özeti")}</p>
          <p className="mt-1 text-sm leading-relaxed text-foreground/80">{chapterPlan.synopsis}</p>
        </section>
      )}

      <div className="mb-8 flex flex-col gap-3 text-sm">
        <div className={rowWrap}>
          <div
            role="group"
            aria-label={t("Okuma modu")}
            className="inline-flex shrink-0 rounded-full border border-border p-0.5"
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
                className={`whitespace-nowrap rounded-full px-3.5 py-1 transition-[background-color,color,transform] duration-150 ${
                  bionic === option.value
                    ? "bg-accent text-accent-contrast"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {option.value ? <><b>{t("Biy")}</b>{t("onik")}</> : option.label}
              </button>
            ))}
          </div>
          <FontSelect
            preview={false}
            value={look.font}
            onChange={(font) => changeLook({ font })}
            ariaLabel={t("Yazı tipi")}
            className="max-w-[10.5rem] rounded-full border border-border bg-background px-3 py-1.5 text-xs text-foreground outline-none transition-colors hover:border-border-hover focus:border-accent"
          />
          <button
            onClick={() => setFlowOpen(true)}
            disabled={words.length === 0}
            title={t("Kelimeler tek tek, seçtiğin hızda akar")}
            className={`${pillInactive} disabled:opacity-40`}
          >
            <Play aria-hidden="true" className="h-3.5 w-3.5" /> {t("Akış ile oku")}
          </button>
          {words.length > 0 && <ReadAloud container={readerRef} lang={book?.language ?? writingLanguage(locale)} />}
          {bookNames.length > 0 && (
            <button
              type="button"
              aria-pressed={showNames}
              onClick={() => chooseNames(!showNames)}
              title={t("Evrendeki adları vurgula")}
              aria-label={t("Evrendeki adları vurgula")}
              className={`${iconButton} border ${showNames ? "border-accent bg-accent-soft/60 !text-foreground" : "border-border"} !h-8 !w-8`}
            >
              <Highlighter aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <div className={rowWrap}>
          <ChapterBookmark container={readerRef} chapterId={chapterId} />
          <ReadingTracker chapterId={chapterId} />
          <span className="ml-auto whitespace-nowrap text-xs tabular-nums text-muted">
            {t("{n} kelime", { n: num(words.length) })} · {t("~{n} dk", { n: Math.max(1, Math.round(words.length / 220)) })}
          </span>
        </div>
      </div>

      <div
        ref={readerRef}
        className={`relative ${book?.kind === "poetry" ? "poem-reading" : ""} ${book?.kind === "lyrics" ? "poem-reading lyrics-reading" : ""}`}
        style={look.font === LOOK_DEFAULTS.font ? undefined : { fontFamily: readingFont.css, fontSize: `${readingFont.scale}em` }}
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
        <ReaderTools container={readerRef} chapterId={chapterId} title={chapter.title} source={quoteSource} shareable={quotable} />
      </div>
      <NotesList container={readerRef} chapterId={chapterId} />
      <section className="mt-12 rounded-2xl border border-accent/25 bg-accent-soft/35 p-6 text-center sm:mt-16">
        <ReadProgress onReadEnough={setReadEnough} />
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent">{t("Bölüm tamamlandı")}</p>
        <h2 className="mt-2 font-display text-2xl">{t("{n} kelimelik bir bölüm", { n: num(words.length) })}</h2>
        <p className="mt-2 text-sm text-muted">{t("İstersen ayraç koy, paylaş veya sonraki bölüme geç.")}</p>
      </section>

      {flowOpen && (
        <SpeedReader words={words} title={chapter.title} onClose={() => setFlowOpen(false)} />
      )}

      <div className={`${rowWrap} mt-8`}>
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
          path={`/book/${bookId}/chapter/${chapterId}`}
          title={book?.adult === true || book?.smut === true ? t("Yetişkinlere göre bir yazı") : `${chapter.title} — ${book?.title ?? "Booktions"}`}
        />
        <QuoteCard container={readerRef} title={chapter.title} source={quoteSource} chapterId={chapterId} shareable={quotable} />
        {canBranch && writeNextLabel && (
          <Link
            href={`/book/${bookId}/chapter/${chapterId}/write`}
            className={`${buttonSecondary} ${buttonSmall}`}
          >
            <PencilLine aria-hidden="true" className="h-3.5 w-3.5" /> {writeNextLabel}
          </Link>
        )}
        {communityOpen && canBranch && !isAuthor && (
          <ReportButton targetType="chapter" targetId={chapterId} />
        )}
      </div>

      {book?.classic && (
        <p className="mt-10 text-xs text-muted">
          {book.classic.author}
          {book.classic.year ? `, ${book.classic.year}` : ""} ·{" "}
          <a href={book.classic.sourceUrl} target="_blank" rel="noreferrer" className="link-draw hover:text-accent">
            {book.classic.source}
          </a>{" "}
          · {t(book.classic.license)}
        </p>
      )}

      {chapter.status === "published" && <Proposals bookId={bookId} chapterId={chapterId} />}

      {/* Turning the page */}
      <nav aria-label={t("Bölümler arasında")} className="mt-12 grid gap-3 sm:mt-16 sm:grid-cols-2">
        {prevHref && parent ? (
          <Link
            href={prevHref}
            className="group lift rounded-2xl border border-border bg-surface px-5 py-4 hover:border-border-hover"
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
            className="group lift rounded-2xl border border-accent/30 bg-accent-soft/50 px-5 py-4 text-right hover:border-accent"
          >
            <span className="inline-flex items-center justify-end gap-1 text-xs text-accent">
              {t("Sonraki")} <ArrowRight aria-hidden="true" className="h-3 w-3" />
            </span>
            <span className="mt-1 block truncate font-display text-lg text-foreground group-hover:text-accent">
              {next.title}
            </span>
          </Link>
        ) : (
          <div className="rounded-2xl border border-dashed border-border px-5 py-4 text-right">
            <span className="text-xs text-muted">{t("Burada bitiyor")}</span>
            <span className="mt-1 block text-sm text-muted">
              {isBookOwner ? t("Devamını yazmak sana kalmış.") : t("Henüz bir devamı yok.")}
            </span>
          </div>
        )}
      </nav>
      {(prevHref || nextHref) && (
        <p className="mt-3 hidden text-center text-[11px] text-muted sm:block">
          {t("← → tuşlarıyla da sayfa çevirebilirsin")}
        </p>
      )}

      {branches.length > 0 && (
        <div className="mt-12 sm:mt-16">
          <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">
            {t("Buradan ayrılan başka dallar")}
          </h2>
          <ul data-stagger className="mt-4 flex flex-col gap-3">
            {branches.map((child) => (
              <li key={child._id} className="flex items-center justify-between gap-3">
                <Link
                  href={`/book/${bookId}/chapter/${child._id}`}
                  className="link-draw min-w-0 truncate font-display text-lg text-foreground hover:text-accent"
                >
                  {child.title}
                </Link>
                {ownsBook && (
                  <button
                    onClick={() => void handleMarkCanonical(child._id)}
                    className={`${buttonLink} shrink-0 whitespace-nowrap`}
                  >
                    {t("ana hat yap")}
                  </button>
                )}
              </li>
            ))}
          </ul>
          {communityOpen && <CommentSection targetType="chapter" targetId={chapterId} question />}
        </div>
      )}

      {communityOpen && <CommentSection targetType="chapter" targetId={chapterId} />}

      {((isAuthor && children?.length === 0) || ownsBook) && (
        <div className="mt-16 border-t border-border pt-5">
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
