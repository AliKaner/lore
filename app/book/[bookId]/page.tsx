"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { ArrowRight, ChevronDown, ChevronUp } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import ChapterTree from "@/components/ChapterTree";
import LikeButton from "@/components/LikeButton";
import ShareButton from "@/components/ShareButton";
import FavoriteButton from "@/components/FavoriteButton";
import BookCover from "@/components/BookCover";
import BookTitleEditor from "@/components/BookTitleEditor";
import ImageUploader from "@/components/ImageUploader";
import ReportButton from "@/components/ReportButton";
import Loading from "@/components/Loading";
import DeleteButton from "@/components/DeleteButton";
import TrashBanner from "@/components/TrashBanner";
import FindReplace from "@/components/FindReplace";
import BetaReaders from "@/components/BetaReaders";
import NotFoundState from "@/components/NotFoundState";
import ExportMenu from "@/components/ExportMenu";
import CoAuthors from "@/components/CoAuthors";
import WorkDiaryPanel from "@/components/WorkDiaryPanel";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { buttonPrimary } from "@/lib/ui";
import { useEntityKinds, useKindConfig } from "@/lib/localized";
import { useI18n } from "@/lib/i18n";
import { AVERAGE_WPM, FLOW_WPM, readingTime } from "@/lib/readingTime";
import { useCommunityOpen } from "@/lib/community";
import { ENTITY_KIND_ORDER } from "@/convex/entityKinds";
import { KindGlyph } from "@/components/entity/shared";

export default function BookPage({
  params,
}: {
  params: Promise<{ bookId: Id<"books"> }>;
}) {
  const { bookId } = use(params);
  const book = useQuery(api.books.get, { bookId });
  const chapters = useQuery(api.chapters.getTree, { bookId });
  const entities = useQuery(api.entities.listForBook, { bookId });
  const me = useQuery(api.users.me);
  const role = useQuery(api.members.myRole, { bookId });
  const openProposals = useQuery(api.proposals.openCount, { bookId });
  const setBookCover = useMutation(api.files.setBookCover);
  const showToast = useToast();
  const communityOpen = useCommunityOpen();
  const { t, num } = useI18n();
  const cfg = useKindConfig(book);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const coverUrl = useQuery(api.files.getUrl, book?.coverStorageId ? { storageId: book.coverStorageId } : "skip");
  const reads = useQuery(api.reading.readInBook, { bookId });
  const entityKinds = useEntityKinds();

  if (book === undefined) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10">
        <Loading />
      </main>
    );
  }
  if (book === null) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10">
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
    <main className="book-opening mx-auto max-w-6xl px-4 pb-16 pt-8 sm:px-6 lg:px-10">
      {isOwner && book.trashedAt !== undefined && <TrashBanner bookId={bookId} trashedAt={book.trashedAt} />}
      {/* The book itself: cover, name, who wrote it, how long, read it. */}
      <section className="relative grid gap-8 sm:grid-cols-[13rem_1fr] sm:gap-10">
        {/* The cover, blurred, as the light behind the top of the page. */}
        <div aria-hidden="true" className="pointer-events-none absolute -inset-x-40 -top-10 bottom-0 -z-10 overflow-hidden [mask-image:radial-gradient(ellipse_55%_75%_at_35%_30%,black_35%,transparent_100%)]">
          {coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={coverUrl} alt="" className="h-full w-full scale-125 object-cover opacity-25 blur-3xl saturate-150" />
          ) : (
            <div className="h-full w-full bg-[radial-gradient(ellipse_at_15%_0%,var(--caramel-soft),transparent_60%)] opacity-70" />
          )}
        </div>
        <BookCover
          storageId={book.coverStorageId}
          title={book.title}
          kind={book.kind}
          genre={book.genre}
          author={book.classic?.author}
          overlay={!!book.classic}
          className="mx-auto aspect-[2/3] w-44 rounded-md shadow-[0_28px_60px_-28px_rgba(15,25,57,0.7)] sm:w-52"
        />
        <div className="min-w-0 sm:pt-2">
          <p className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-sapphire">
            {cfg.label}
            {book.classic && (
              <span className="rounded-full bg-caramel-soft px-2 py-0.5 normal-case tracking-normal text-foreground/80">
                {t("Klasik · Kamu malı")}
              </span>
            )}
            {book.visibility === "private" && (
              <span className="rounded-full bg-accent-soft px-2 py-0.5 normal-case tracking-normal text-foreground/80">{t("Gizli")}</span>
            )}
          </p>
          <h1 className="mt-3 font-display text-4xl leading-[1.05] tracking-tight sm:text-6xl">{book.title}</h1>
          {book.classic && (
            <p className="mt-3 text-lg">
              <Link href={`/profile/${book.ownerId}`} className="underline decoration-border-hover underline-offset-4 hover:text-accent">
                {book.classic.author}
              </Link>
              {book.classic.year && <span className="text-muted"> · {book.classic.year}</span>}
            </p>
          )}
          {book.description && <p className="mt-4 max-w-2xl text-[17px] leading-relaxed text-foreground/80">{book.description}</p>}

          <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3">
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

          <div className="mt-7 flex flex-wrap items-center gap-2">
            {book.rootChapterId && progress.next ? (
              <Link href={`/book/${bookId}/chapter/${progress.next._id}`} className={`${buttonPrimary} inline-flex h-11 items-center gap-1.5 rounded-full px-6 text-[15px]`}>
                {t("Okumaya devam et")} <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
            ) : book.rootChapterId ? (
              <Link href={`/book/${bookId}/chapter/${book.rootChapterId}`} className={`${buttonPrimary} inline-flex h-11 items-center gap-1.5 rounded-full px-6 text-[15px]`}>
                {t("Okumaya başla")} <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
            ) : isWriter ? (
              <Link href={`/book/${bookId}/write`} className={`${buttonPrimary} h-11 rounded-full px-6 text-[15px]`}>
                {cfg.firstUnitCta}
              </Link>
            ) : (
              <p className="text-sm text-muted">{t("Henüz bir şey yazılmamış.")}</p>
            )}
            <ShareButton targetType="book" targetId={bookId} shareCount={book.shareCount} />
            {communityOpen && <LikeButton targetType="book" targetId={bookId} likeCount={book.likeCount} />}
            {communityOpen && <FavoriteButton targetType="book" targetId={bookId} />}
            {isOwner && <ExportMenu bookId={bookId} />}
            {communityOpen && !isOwner && me && <ReportButton targetType="book" targetId={bookId} />}
          </div>

          {progress.read > 0 && mainLine > 0 && (
            <div className="mt-5 max-w-sm">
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
            <p className="mt-6 max-w-2xl text-sm text-muted">
              {t("İstediğin bölümden kendi dalını açıp hikâyeyi devam ettirebilirsin; ana hat özgün metin olarak kalır.")}
            </p>
          )}
        </div>
      </section>

      {/* Below the book itself, two columns on a wide screen: the contents on the left, the writer's tools and the story's world beside them. */}
      <div className="mt-12 grid gap-x-10 gap-y-10 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        {isWriter && (
          <section className="rounded-2xl border border-border bg-surface p-3 lg:col-start-2 lg:row-start-1">
            <p className="px-2.5 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">{t("Yazar araçları")}</p>
            <div className="flex flex-col">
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
            <section className="mb-10 grid gap-6 rounded-2xl border border-border bg-surface p-5 sm:grid-cols-[1fr_auto]">
              <BookTitleEditor book={book} />
              <ImageUploader
                label={t("Kitap kapağı")}
                storageId={book.coverStorageId}
                onUploaded={(storageId) => void handleCoverUpload(storageId)}
              />
            </section>
          )}

          {isOwner && (book.kind === "diary" || book.kind === "journal") && (
            <div className="mb-10">
              <WorkDiaryPanel bookId={bookId} />
            </div>
          )}

          <section>
            <h2 className="mb-3 font-display text-2xl">{hasBranches ? cfg.mapLabel : t("İçindekiler")}</h2>
            {chapters === undefined ? <Loading /> : <ChapterTree
                chapters={chapters}
                bookId={bookId}
                read={readIds}
                original={book.classic ? { ownerId: book.ownerId, author: book.classic.author } : undefined}
              />}
          </section>

          {book.classic && (
            <section className="mt-14 border-t border-border pt-8">
              <h2 className="font-display text-2xl">{t("Künye")}</h2>
              <dl className="mt-4 grid gap-x-10 gap-y-3 text-sm sm:grid-cols-[9rem_1fr]">
                <dt className="text-muted">{t("Eserin yazarı")}</dt>
                <dd>
                  <Link href={`/profile/${book.ownerId}`} className="hover:text-accent">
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
                  <a href={book.classic.sourceUrl} target="_blank" rel="noreferrer" className="underline decoration-dotted underline-offset-2 hover:text-accent">
                    {book.classic.source}
                  </a>
                </dd>
                <dt className="text-muted">{t("Lisans")}</dt>
                <dd>{t(book.classic.license)}</dd>
                {book.classic.coverCredit && (
                  <>
                    <dt className="text-muted">{t("Kapak")}</dt>
                    <dd>{t(book.classic.coverCredit)}</dd>
                  </>
                )}
              </dl>
            </section>
          )}
        </div>

        <div className={`flex min-w-0 flex-col gap-8 lg:col-start-2 ${isWriter ? "lg:row-start-2" : "lg:row-start-1"}`}>
          {entities && entities.length > 0 && (
            <section>
              <h2 className="mb-3 font-display text-2xl">{t("Evreni")}</h2>
              <div className="flex flex-col gap-5">
                {ENTITY_KIND_ORDER.filter((kind) => entities.some((e) => e.kind === kind)).map((kind) => (
                  <div key={kind}>
                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">
                      {entityKinds[kind].plural}
                    </p>
                    <ul className="flex flex-wrap gap-2">
                      {entities
                        .filter((e) => e.kind === kind)
                        .map((entity) => (
                          <li key={entity._id}>
                            <Link
                              href={isOwner ? `/world/${entity._id}` : `/book/${bookId}/world/${entity._id}`}
                              title={entity.summary ?? undefined}
                              className="flex items-center gap-2 rounded-full border border-border py-1 pl-1 pr-3 transition-colors hover:border-border-hover hover:text-accent"
                            >
                              {entity.coverUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={entity.coverUrl} alt="" className="h-8 w-8 rounded-full object-cover" />
                              ) : (
                                <span className="inline-flex h-8 w-8 items-center justify-center">
                                  <KindGlyph kind={entity.kind} />
                                </span>
                              )}
                              <span className="text-sm">{entity.name}</span>
                            </Link>
                          </li>
                        ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          )}

          {isWriter && (
            <div className="[&>section]:mt-0">
              <CoAuthors bookId={bookId} />
            </div>
          )}

          {isOwner && book.trashedAt === undefined && (
            <div className="border-t border-border pt-4">
              <DeleteButton
                target={{ kind: "book", id: bookId }}
                label={t("Bu yazıyı sil")}
                afterDelete={() => "/my-writing"}
              />
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
