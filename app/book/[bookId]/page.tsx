"use client";
import PageLoading from "@/components/PageLoading";

import { use, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { ArrowRight, ChevronDown, ChevronUp } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import AdultGate, { ContentBadges } from "@/components/AdultGate";
import ChapterTree from "@/components/ChapterTree";
import CommentSection from "@/components/CommentSection";
import LikeButton from "@/components/LikeButton";
import ShareButton from "@/components/ShareButton";
import FavoriteButton from "@/components/FavoriteButton";
import AddToList from "@/components/AddToList";
import BookCover from "@/components/BookCover";
import ShelfCover from "@/components/ShelfCover";
import BookStatusBadge from "@/components/BookStatusBadge";
import BookTitleEditor from "@/components/BookTitleEditor";
import ImageUploader from "@/components/ImageUploader";
import ReportButton from "@/components/ReportButton";
import Loading from "@/components/Loading";
import DeleteButton from "@/components/DeleteButton";
import TrashBanner from "@/components/TrashBanner";
import FindReplace from "@/components/FindReplace";
import BetaReaders from "@/components/BetaReaders";
import ShareToGroups from "@/components/ShareToGroups";
import TypoInbox from "@/components/TypoInbox";
import NotFoundState from "@/components/NotFoundState";
import ExportMenu from "@/components/ExportMenu";
import CoAuthors from "@/components/CoAuthors";
import WorkDiaryPanel from "@/components/WorkDiaryPanel";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { buttonPrimary, pageWide, pageY, rowWrap, sectionGap } from "@/lib/ui";
import { useKindConfig } from "@/lib/localized";
import { useI18n } from "@/lib/i18n";
import { AVERAGE_WPM, FLOW_WPM, readingTime } from "@/lib/readingTime";
import { useCommunityOpen } from "@/lib/community";
import BookUniverse from "@/components/BookUniverse";
import BookTextSearch from "@/components/BookTextSearch";

// Only projects have the workspace (and the editor inside it): fetched when one is opened.
const ProjectWorkspace = dynamic(() => import("@/components/ProjectWorkspace"), {
  loading: () => <PageLoading width="wide" variant="book" />,
});

// A classic's cover credit is stored as written when the cover was set, in
// Turkish ("Standard Ebooks kapak tablosu · kamu malı"); the usual shape is
// read back into the reader's language, anything else is shown as given.
function coverCreditText(credit: string, t: (text: string, vars?: Record<string, string>) => string): string {
  const match = /^(.+?) kapak tablosu · kamu malı$/u.exec(credit);
  return match ? t("{source} kapak tablosu · kamu malı", { source: match[1] }) : t(credit);
}

export default function BookPage({
  params,
}: {
  params: Promise<{ bookId: Id<"books"> }>;
}) {
  const { bookId } = use(params);
  const book = useQuery(api.books.get, { bookId });
  const chapters = useQuery(api.chapters.getTree, { bookId });
  const me = useQuery(api.users.me);
  const role = useQuery(api.members.myRole, { bookId });
  const openProposals = useQuery(api.proposals.openCount, { bookId });
  const setBookCover = useMutation(api.files.setBookCover);
  const showToast = useToast();
  const communityOpen = useCommunityOpen();
  const { t, num } = useI18n();
  const cfg = useKindConfig(book);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const reads = useQuery(api.reading.readInBook, { bookId });
  // The cover is drawn as the book's owner chose to have their books look.
  const owner = useQuery(api.users.publicProfile, book ? { userId: book.ownerId } : "skip");
  if (book === undefined) return <PageLoading width="wide" variant="book" />;
  if (book === null) {
    return (
      <main className={`${pageWide} ${pageY}`}>
        <NotFoundState />
      </main>
    );
  }

  async function handleCoverUpload(storageId: Id<"_storage">) {
    try {
      await setBookCover({ bookId, storageId });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  // A project is a tree of folders and documents, with a workspace of its own.
  if (book.kind === "project") {
    return (
      <>
        {me?._id === book.ownerId && book.trashedAt !== undefined && (
          <div className={`${pageWide} pt-8`}>
            <TrashBanner bookId={bookId} trashedAt={book.trashedAt} />
          </div>
        )}
        <ProjectWorkspace book={book} canWrite={book.trashedAt === undefined && (role === "owner" || role === "coauthor")} />
      </>
    );
  }

  const isOwner = me?._id === book.ownerId;
  // Owner and co-authors write here and plan on the corkboard.
  const isWriter = role === "owner" || role === "coauthor";
  const words = book.wordCount ?? (chapters ?? []).reduce((sum, c) => sum + (c.words ?? 0), 0);
  const mainLine = (chapters ?? []).filter((c) => c.isCanonical).length;
  // The main line in reading order, and where the reader is on it.
  type ChapterRow = NonNullable<typeof chapters>[number];
  const byParent = new Map<string, ChapterRow[]>();
  for (const c of chapters ?? []) {
    const key = c.parentChapterId ?? "root";
    byParent.set(key, [...(byParent.get(key) ?? []), c]);
  }
  const line: ChapterRow[] = [];
  let step: ChapterRow | undefined = (byParent.get("root") ?? []).find((c) => c.isCanonical) ?? byParent.get("root")?.[0];
  while (step && line.length < 2000) {
    line.push(step);
    const kids: ChapterRow[] = byParent.get(step._id) ?? [];
    step = kids.find((c) => c.isCanonical) ?? kids[0];
  }
  const readIds = new Set<string>((reads ?? []).map((r) => r.chapterId));
  const furthest = line.reduce((at, c, i) => (readIds.has(c._id) ? i : at), -1);
  const progress = {
    read: line.filter((c) => readIds.has(c._id)).length,
    next: furthest >= 0 ? (line[furthest + 1] ?? null) : null,
  };
  const hasBranches = (chapters?.length ?? 0) > mainLine;
  const tool =
    "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-accent-soft/50 hover:text-accent";

  return (
    <AdultGate adult={book.adult === true} exempt={isOwner}>
    <main className={`book-opening ${pageWide} pb-24 pt-8`}>
      {isOwner && book.trashedAt !== undefined && <TrashBanner bookId={bookId} trashedAt={book.trashedAt} />}
      {/* The book itself: cover, name, who wrote it, how long, read it. */}
      <section className="relative grid gap-8 sm:grid-cols-[13rem_1fr] sm:gap-12">
        {owner?.shelfStyle ? (
          <ShelfCover book={book} model={owner.shelfStyle.book} className="mx-auto w-44 self-start sm:w-52" />
        ) : (
          <BookCover
            storageId={book.coverStorageId}
            title={book.title}
            kind={book.kind}
            genre={book.genre}
            author={book.classic?.author}
            overlay={!!book.classic}
            priority
            className="mx-auto aspect-[2/3] w-44 rounded-md sm:w-52"
          />
        )}
        <div className="min-w-0 sm:pt-2">
          <p className="flex flex-wrap items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-sapphire">
            {cfg.label}
            {book.classic && (
              <span className="rounded-full bg-caramel-soft px-2 py-0.5 normal-case tracking-normal text-foreground/80">
                {t("Klasik · Kamu malı")}
              </span>
            )}
            {book.visibility === "private" && (
              <span className="rounded-full bg-accent-soft px-2 py-0.5 normal-case tracking-normal text-foreground/80">{t("Gizli")}</span>
            )}
            {!book.classic && <BookStatusBadge status={book.status} />}
            <ContentBadges adult={book.adult} smut={book.smut} />
          </p>
          <h1 className="mt-4 font-display text-4xl leading-[1.05] tracking-tight sm:text-6xl">{book.title}</h1>
          {book.classic && (
            <p className="mt-4 text-lg">
              <Link href={`/profile/${book.ownerId}`} className="link-draw transition-colors hover:text-accent">
                {book.classic.author}
              </Link>
              {book.classic.year && <span className="text-muted"> · {book.classic.year}</span>}
            </p>
          )}
          {book.description && <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-foreground/80">{book.description}</p>}

          <dl data-stagger className="mt-8 flex flex-wrap gap-x-10 gap-y-4">
            {[
              [t("Bölüm"), num(mainLine)],
              [t("Okuma"), readingTime(words, AVERAGE_WPM, t, num)],
              [t("Hızlı okuma"), readingTime(words, FLOW_WPM, t, num)],
              ...(chapters && chapters.length > mainLine ? [[t("Dal"), num(chapters.length - mainLine)]] : []),
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">{label}</dt>
                <dd className="mt-0.5 font-display text-2xl tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>

          <div className={`${rowWrap} mt-8`}>
            {book.rootChapterId && progress.next ? (
              <Link href={`/book/${bookId}/chapter/${progress.next._id}`} className={`${buttonPrimary} group !h-11 !px-6 text-[15px]`}>
                {t("Okumaya devam et")} <ArrowRight aria-hidden="true" className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
              </Link>
            ) : book.rootChapterId ? (
              <Link href={`/book/${bookId}/chapter/${book.rootChapterId}`} className={`${buttonPrimary} group !h-11 !px-6 text-[15px]`}>
                {t("Okumaya başla")} <ArrowRight aria-hidden="true" className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
              </Link>
            ) : isWriter ? (
              <Link href={`/book/${bookId}/write`} className={`${buttonPrimary} !h-11 !px-6 text-[15px]`}>
                {cfg.firstUnitCta}
              </Link>
            ) : (
              <p className="text-sm text-muted">{t("Henüz bir şey yazılmamış.")}</p>
            )}
            <ShareButton
              targetType="book"
              targetId={bookId}
              shareCount={book.shareCount}
              path={`/book/${bookId}`}
              title={book.adult === true || book.smut === true ? t("Yetişkinlere göre bir yazı") : book.title}
            />
            {communityOpen && <LikeButton targetType="book" targetId={bookId} likeCount={book.likeCount} />}
            {communityOpen && <FavoriteButton targetType="book" targetId={bookId} />}
            {communityOpen && me && <AddToList bookId={bookId} />}
            {isOwner && <ExportMenu bookId={bookId} />}
            {communityOpen && !isOwner && me && <ReportButton targetType="book" targetId={bookId} />}
          </div>

          {progress.read > 0 && mainLine > 0 && (
            <div className="mt-6 max-w-sm">
              <div className="flex justify-between gap-3 text-xs text-muted">
                <span className="truncate">{progress.next ? t("Sıradaki: {title}", { title: progress.next.title }) : t("Bitirdin")}</span>
                <span className="shrink-0 tabular-nums">{t("{n}/{m} bölüm", { n: num(progress.read), m: num(mainLine) })}</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-border">
                <div className="h-full rounded-full bg-caramel" style={{ width: `${Math.min(100, (progress.read / mainLine) * 100)}%` }} />
              </div>
            </div>
          )}

          {book.classic && (
            <p className="mt-8 max-w-2xl text-sm leading-relaxed text-muted">
              {t("İstediğin bölümden kendi dalını açıp hikâyeyi devam ettirebilirsin; ana hat özgün metin olarak kalır.")}
            </p>
          )}
        </div>
      </section>

      {/* Below the book itself: the contents and the story's world in the main column, with the writer's tools and co-authors beside them on a wide screen. */}
      <div className={`${sectionGap} grid gap-x-12 gap-y-12 ${isWriter ? "lg:grid-cols-[minmax(0,1fr)_20rem]" : ""} lg:items-start`}>
        {isWriter && (
          <section className="rounded-2xl border border-border bg-surface p-3 lg:col-start-2 lg:row-start-1">
            <p className="px-2.5 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">{t("Yazar araçları")}</p>
            <div data-stagger className="flex flex-col">
              <Link href={`/book/${bookId}/board`} className={tool}>
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-caramel" />
                {t("Mantar pano")}
              </Link>
              {isOwner && (
                <Link href={`/world/timeline?book=${bookId}`} className={tool}>
                  {t("Zaman çizelgesi")}
                </Link>
              )}
              <Link href={`/book/${bookId}/stats`} className={tool}>
                {t("Okur istatistikleri")}
              </Link>
              <FindReplace bookId={bookId} className={tool} />
              {isOwner && <BetaReaders bookId={bookId} className={tool} />}
              {isOwner && <ShareToGroups bookId={bookId} className={tool} />}
              {isOwner && <TypoInbox bookId={bookId} className={tool} />}
              {isOwner && !!openProposals && (
                <span className="mx-2.5 my-1 rounded-full bg-caramel-soft px-3 py-1.5 text-sm">{t("{n} açık öneri", { n: openProposals })}</span>
              )}
              {isOwner && (
                <button type="button" onClick={() => setSettingsOpen((o) => !o)} aria-expanded={settingsOpen} className={`${tool} justify-between border-t border-border/60`}>
                  {t("Ad, açıklama ve kapak")} {settingsOpen ? <ChevronUp aria-hidden="true" className="h-4 w-4" /> : <ChevronDown aria-hidden="true" className="h-4 w-4" />}
                </button>
              )}
            </div>
          </section>
        )}

        <div className="min-w-0 lg:col-start-1 lg:row-span-3 lg:row-start-1">
          {isOwner && settingsOpen && (
            <section className="mb-12 grid gap-6 rounded-2xl border border-border bg-surface p-5 sm:grid-cols-[1fr_auto]">
              <BookTitleEditor book={book} />
              <ImageUploader
                label={t("Kitap kapağı")}
                aiSubject="cover"
                storageId={book.coverStorageId}
                onUploaded={(storageId) => void handleCoverUpload(storageId)}
              />
            </section>
          )}

          {isOwner && (book.kind === "diary" || book.kind === "journal") && (
            <div className="mb-12">
              <WorkDiaryPanel bookId={bookId} />
            </div>
          )}

          <section>
            <h2 className="mb-4 font-display text-2xl">{hasBranches ? cfg.mapLabel : t("İçindekiler")}</h2>
            {chapters !== undefined && chapters.length > 0 && (
              <div className="mb-5">
                <BookTextSearch bookId={bookId} />
              </div>
            )}
            {chapters === undefined ? <Loading /> : <ChapterTree
                chapters={chapters}
                bookId={bookId}
                read={readIds}
                original={book.classic ? { ownerId: book.ownerId, author: book.classic.author } : undefined}
              />}
          </section>

          <div className="mt-16 empty:hidden">
            <BookUniverse bookId={bookId} isOwner={isOwner} />
          </div>

          {book.classic && (
            <section className="mt-16 border-t border-border pt-8">
              <h2 className="font-display text-2xl">{t("Künye")}</h2>
              <dl className="mt-5 grid gap-x-10 gap-y-3.5 text-sm sm:grid-cols-[9rem_1fr]">
                <dt className="text-muted">{t("Eserin yazarı")}</dt>
                <dd>
                  <Link href={`/profile/${book.ownerId}`} className="link-draw transition-colors hover:text-accent">
                    {book.classic.author}
                  </Link>
                </dd>
                {book.classic.year && (
                  <>
                    <dt className="text-muted">{t("İlk yayın")}</dt>
                    <dd>{book.classic.year}</dd>
                  </>
                )}
                <dt className="text-muted">{t("Metnin kaynağı")}</dt>
                <dd>
                  <a href={book.classic.sourceUrl} target="_blank" rel="noreferrer" className="link-draw transition-colors hover:text-accent">
                    {book.classic.source}
                  </a>
                </dd>
                <dt className="text-muted">{t("Lisans")}</dt>
                <dd>{t(book.classic.license)}</dd>
                {book.classic.coverCredit && (
                  <>
                    <dt className="text-muted">{t("Kapak")}</dt>
                    <dd>{coverCreditText(book.classic.coverCredit, t)}</dd>
                  </>
                )}
              </dl>
            </section>
          )}
        </div>

        {isWriter && (
          <div className="flex min-w-0 flex-col gap-10 lg:col-start-2 lg:row-start-2">
            <div className="[&>section]:mt-0">
              <CoAuthors bookId={bookId} />
            </div>

            {isOwner && book.trashedAt === undefined && (
              <div className="border-t border-border pt-5">
                <DeleteButton
                  target={{ kind: "book", id: bookId }}
                  label={t("Bu yazıyı sil")}
                  afterDelete={() => "/my-writing"}
                />
              </div>
            )}
          </div>
        )}
      </div>
      {communityOpen && (
        <section className="mt-16 max-w-2xl">
          <CommentSection targetType="book" targetId={bookId} />
        </section>
      )}
    </main>
    </AdultGate>
  );
}
