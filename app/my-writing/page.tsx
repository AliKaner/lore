"use client";
import SegmentTrack from "@/components/SegmentTrack";
import { Busy, ShelfSkeleton } from "@/components/Skeleton";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import BookCover from "@/components/BookCover";
import TrashBookButton from "@/components/TrashBookButton";
import Invitations from "@/components/Invitations";
import BookSpine, { spineWidth } from "@/components/BookSpine";
import SignInPrompt from "@/components/SignInPrompt";
import EmptyState from "@/components/EmptyState";
import { buttonPrimary, buttonSecondary, buttonSmall, groupGap, inputBase, pageWide, pageY, sectionGap, pageTitle } from "@/lib/ui";
import { useWritingKinds } from "@/lib/localized";
import { useI18n } from "@/lib/i18n";
import { KINDS, type KindConfig } from "@/lib/writingKinds";
import { GoalsCard } from "@/components/Goals";
import Drafts from "@/components/Drafts";
import { NewBadgeToaster } from "@/components/Badges";
import { LayoutGrid, Rows3 } from "lucide-react";
import { ContentBadges } from "@/components/AdultGate";

// Which view "Diğer yazıların" uses, remembered on this device.
const SHELF_KEY = "booktion:raf-gorunumu";
const shelfListeners = new Set<() => void>();
function readShelfView(): "covers" | "spines" {
  try {
    return window.localStorage.getItem(SHELF_KEY) === "sirtlar" ? "spines" : "covers";
  } catch {
    return "covers";
  }
}
function useShelfView() {
  const view = useSyncExternalStore(
    (listener) => {
      shelfListeners.add(listener);
      return () => shelfListeners.delete(listener);
    },
    readShelfView,
    () => "covers" as const,
  );
  function setView(next: "covers" | "spines") {
    try {
      window.localStorage.setItem(SHELF_KEY, next === "spines" ? "sirtlar" : "kapaklar");
    } catch {}
    for (const listener of shelfListeners) listener();
  }
  return [view, setView] as const;
}

// A quiet way into the trash, only when something is in it.
function TrashLink() {
  const trashed = useQuery(api.books.trashed);
  const { t, num } = useI18n();
  if (!trashed || trashed.length === 0) return null;
  return (
    <Link href="/my-writing/trash" className="text-xs text-muted underline decoration-dotted underline-offset-4 hover:text-foreground">
      {t("Çöp kutusu ({n})", { n: num(trashed.length) })}
    </Link>
  );
}
import { timeAgo, useNow } from "@/lib/useNow";

type DeskBook = FunctionReturnType<typeof api.books.myDesk>[number];

type I18n = ReturnType<typeof useI18n>;

function greeting(now: number) {
  if (!now) return "Masana hoş geldin";
  const hour = new Date(now).getHours();
  if (hour < 5) return "İyi geceler";
  if (hour < 12) return "Günaydın";
  if (hour < 18) return "İyi günler";
  return "İyi akşamlar";
}

// The writing kinds in the reader's language, picked for a book.
function useCfg() {
  const kinds = useWritingKinds();
  return (book: DeskBook): KindConfig => kinds[book.kind ?? "book"];
}

function continueHref(book: DeskBook) {
  return book.lastChapter
    ? `/book/${book._id}/chapter/${book.lastChapter._id}/edit`
    : `/book/${book._id}/write`;
}

// The writing as its readers see it, from the first page.
function readHref(book: DeskBook) {
  return book.rootChapterId ? `/book/${book._id}/chapter/${book.rootChapterId}` : null;
}

// "3 bölüm" / "3 chapters": the count with its kind's own unit, spelled out
// per unit so English gets each plural right (not just "+s").
const UNIT_COUNT: Record<string, string> = {
  Bölüm: "{n} bölüm",
  Şiir: "{n} şiir",
  Şarkı: "{n} şarkı",
  Yazı: "{n} yazı",
  Röportaj: "{n} röportaj",
  Sayfa: "{n} sayfa",
  Belge: "{n} belge",
};

function stats(book: DeskBook, { t, num }: I18n) {
  const parts: string[] = [];
  const chapters = book.chapterCount ?? 0;
  const count = UNIT_COUNT[KINDS[book.kind ?? "book"].unit];
  if (chapters > 0 && count) parts.push(t(count, { n: num(chapters) }));
  parts.push(t("{n} kelime", { n: num(book.wordCount ?? 0) }));
  return parts.join(" · ");
}

function Visibility({ book }: { book: DeskBook }) {
  const open = book.visibility === "public";
  const { t } = useI18n();
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs ${open ? "text-sapphire" : "text-muted"}`}
      title={open ? t("Bağlantısı olan herkes okuyabilir") : t("Yalnızca sen görürsün")}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${open ? "bg-sapphire" : "bg-border-hover"}`} />
      {open ? t("Bağlantıyla açık") : t("Gizli")}
    </span>
  );
}

function BookIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
      <path d="M10 5.5C8.5 4.3 6.3 3.8 3 4v11c3.3-.2 5.5.3 7 1.5 1.5-1.2 3.7-1.7 7-1.5V4c-3.3-.2-5.5.3-7 1.5zM10 5.5v11" />
    </svg>
  );
}

// The writing the writer was last in, front and centre.
function ContinueCard({ book, now }: { book: DeskBook; now: number }) {
  const cfg = useCfg()(book);
  const i18n = useI18n();
  const { t, locale } = i18n;
  return (
    <section className="relative overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_24px_60px_-40px_rgba(15,25,57,0.45)]">
      <span
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-1 bg-[linear-gradient(90deg,transparent,var(--caramel),transparent)] opacity-70"
      />
      <TrashBookButton bookId={book._id} title={book.title} words={book.wordCount ?? 0} className="absolute right-3 top-3 z-10" />
      <div className="flex flex-col gap-6 p-6 sm:flex-row sm:items-center sm:p-8">
        <BookCover
          storageId={book.coverStorageId}
          title={book.title}
          kind={book.kind}
          genre={book.genre}
          placeholder={cfg.label}
          className="hidden h-36 w-24 shrink-0 rounded-md shadow-[0_12px_30px_-18px_rgba(15,25,57,0.6)] sm:block"
        />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-caramel">
            {t("Kaldığın yerden devam et")}
          </p>
          <h2 className="mt-2 truncate font-display text-3xl leading-tight">
            <Link href={`/book/${book._id}`} className="hover:text-accent">
              {book.title}
            </Link>
          </h2>
          {book.lastChapter ? (
            <p className="mt-2 text-[15px] text-foreground">
              <span className="text-muted">{t("Son çalıştığın:")} </span>
              <span className="font-display italic">{book.lastChapter.title}</span>
              {book.lastChapter.status === "draft" && (
                <span className="ml-2 rounded-full bg-caramel-soft px-2 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wider text-foreground/70">
                  {t("taslak")}
                </span>
              )}
            </p>
          ) : (
            <p className="mt-2 text-[15px] text-muted">{t("Henüz bir şey yazılmamış.")}</p>
          )}
          <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            <span>{cfg.label}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{stats(book, i18n)}</span>
            {book.lastEditedAt && now > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{t("{when} düzenlendi", { when: timeAgo(book.lastEditedAt, now, locale) })}</span>
              </>
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3 self-start sm:flex-col sm:items-stretch sm:self-center">
          <Link
            href={continueHref(book)}
            className={`${buttonPrimary} group !h-12 !px-7 text-[15px]`}
          >
            {/* A project is opened, not started; a diary is written today. */}
            {book.kind === "project" ? t("Projeyi aç") : book.lastChapter ? t("Devam et") : book.kind === "diary" ? t("Bugünü yaz") : t("Yazmaya başla")}
            <span aria-hidden="true" className="transition-transform group-hover:translate-x-0.5">
              →
            </span>
          </Link>
          {readHref(book) && (
            <Link
              href={readHref(book)!}
              title={t("Okurların gördüğü gibi, baştan oku")}
              className={buttonSecondary}
            >
              <BookIcon />
              {t("Oku")}
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

function DeskRow({ book, now }: { book: DeskBook; now: number }) {
  const cfg = useCfg()(book);
  const i18n = useI18n();
  const { t, locale } = i18n;
  const read = readHref(book);
  return (
    <li className="group">
      <div className="relative">
        <Link href={`/book/${book._id}`} className="block">
          <BookCover
            storageId={book.coverStorageId}
            title={book.title}
            kind={book.kind}
            genre={book.genre}
            className="aspect-[2/3] w-full rounded-md shadow-[0_18px_36px_-22px_rgba(15,25,57,0.6)] transition-transform duration-300 group-hover:-translate-y-1"
          />
        </Link>
        {/* On hover: the trash can in the corner. */}
        <div className="absolute right-2 top-2 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100">
          <TrashBookButton bookId={book._id} title={book.title} words={book.wordCount ?? 0} className="bg-surface/95 shadow-md" />
        </div>
        {/* On hover: carry on writing, or read it as readers do. */}
        <div className="pointer-events-none absolute inset-x-2 bottom-2 flex gap-1.5 opacity-0 transition-[opacity,transform] duration-300 group-hover:-translate-y-1 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:-translate-y-1 group-focus-within:pointer-events-auto group-focus-within:opacity-100">
          <Link href={continueHref(book)} className="flex-1 whitespace-nowrap rounded-xl bg-accent py-1.5 text-center text-xs font-medium text-accent-contrast shadow-lg transition-colors hover:bg-accent-hover">
            {book.lastChapter ? t("Devam et") : t("Başla")}
          </Link>
          {read && (
            <Link href={read} className="shrink-0 whitespace-nowrap rounded-xl bg-surface/95 px-3 py-1.5 text-xs shadow-lg transition-colors hover:text-accent">
              {t("Oku")}
            </Link>
          )}
        </div>
      </div>
      <p className="mt-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-sapphire">{cfg.label}</p>
      <Link href={`/book/${book._id}`} className="mt-0.5 line-clamp-2 block font-display text-lg leading-snug hover:text-accent">
        {book.title}
      </Link>
      <p className="mt-1 text-xs tabular-nums text-muted">{stats(book, i18n)}</p>
      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
        {book.lastEditedAt && now > 0 && <span>{timeAgo(book.lastEditedAt, now, locale)}</span>}
        <Visibility book={book} />
      </p>
    </li>
  );
}

export default function MyWritingsPage() {
  const me = useQuery(api.users.me);
  const books = useQuery(api.books.myDesk, me ? {} : "skip");
  const shared = useQuery(api.members.sharedWithMe, me ? {} : "skip");
  const now = useNow();
  const { t, num } = useI18n();
  const [shelfView, setShelfView] = useShelfView();
  const [bookFilter, setBookFilter] = useState("");

  const totalWords = (books ?? []).reduce((sum, b) => sum + (b.wordCount ?? 0), 0);
  const [first, ...rest] = books ?? [];
  const shownRest = rest.filter((book) => book.title.toLocaleLowerCase().includes(bookFilter.trim().toLocaleLowerCase()));

  return (
    <main className={`${pageWide} ${pageY}`}>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div>
          {me && (
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sapphire">
              {me.username ? `${t(greeting(now))}, @${me.username}` : t(greeting(now))}
            </p>
          )}
          <h1 className={`mt-2 ${pageTitle}`}>{t("Yazılarım")}</h1>
          {books && books.length > 0 && (
            <p className="mt-1 text-sm tabular-nums text-muted">
              {t("{n} yazı", { n: books.length })} · {t("{n} kelime", { n: num(totalWords) })}
            </p>
          )}
        </div>
        {me && <TrashLink />}
      </div>
      {me && <Invitations />}

      {me === undefined ? (
        <Busy label={t("Yükleniyor…")}>
          <ShelfSkeleton count={6} />
        </Busy>
      ) : me === null ? (
        <SignInPrompt title={t("Yazılarını görmek için giriş yap")} />
      ) : books === undefined ? (
        <Busy label={t("Yazıların yükleniyor…")}>
          <ShelfSkeleton count={6} />
        </Busy>
      ) : books.length === 0 ? (
        <EmptyState
          art="blank"
          eyebrow={t("Masan hazır")}
          title={t("İlk yazın burada başlayacak")}
          actions={
            <Link href="/new" className={`${buttonPrimary} px-6`}>
              {t("Bir tür seç, yazmaya başla")}
            </Link>
          }
        >
          <p>
            {t("Roman, öykü, şiir, köşe yazısı, röportaj ya da günlük: her tür kendi şablonuyla açılır. Yazdıkça taslağın kendiliğinden kaydedilir.")}
          </p>
        </EmptyState>
      ) : (
        <>
          {/* The desk uses the width: what you are writing on the left, the day's goals in a column on the right. */}
          <div className={`${groupGap} grid gap-x-8 gap-y-6 xl:grid-cols-[minmax(0,1fr)_21rem]`}>
            {first && <ContinueCard book={first} now={now} />}
            <div className="xl:col-start-2 xl:row-span-2 xl:row-start-1">
              <div className="xl:sticky xl:top-6">
                <GoalsCard stacked />
              </div>
            </div>
            <div className="min-w-0 xl:col-start-1">
          {me && <NewBadgeToaster userId={me._id} />}
          <Drafts skip={first?.lastChapter?._id} />
          {rest.length > 0 && (
            <>
              <div className={`${sectionGap} mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3`}>
                <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">
                  {t("Diğer yazıların")}
                </h2>
                <div className="flex items-center gap-2.5">
                  <input
                    type="search"
                    value={bookFilter}
                    onChange={(event) => setBookFilter(event.target.value)}
                    placeholder={t("Yazı ara")}
                    aria-label={t("Yazı ara")}
                    className={`${inputBase} !h-10 !w-40 !py-0`}
                  />
                  <SegmentTrack indicator="bg-surface shadow-sm" size="sm" role="radiogroup" aria-label={t("Görünüm")} className="inline-flex bg-accent-soft/60">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={shelfView === "covers"}
                      title={t("Kapaklar")}
                      onClick={() => setShelfView("covers")}
                      className={`inline-flex w-7 items-center justify-center transition-[background-color,color,box-shadow] duration-150 ${
                        shelfView === "covers" ? "text-foreground" : "text-muted hover:text-foreground"
                      }`}
                    >
                      <LayoutGrid aria-hidden="true" className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={shelfView === "spines"}
                      title={t("Raf (sırtlar)")}
                      onClick={() => setShelfView("spines")}
                      className={`inline-flex w-7 items-center justify-center transition-[background-color,color,box-shadow] duration-150 ${
                        shelfView === "spines" ? "text-foreground" : "text-muted hover:text-foreground"
                      }`}
                    >
                      <Rows3 aria-hidden="true" className="h-3.5 w-3.5 rotate-90" />
                    </button>
                  </SegmentTrack>
                </div>
              </div>
              {shownRest.length === 0 ? (
                <p className="text-sm text-muted">{t("Bu adla bir yazı yok.")}</p>
              ) : shelfView === "covers" ? (
                <ul data-stagger className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:grid-cols-5">
                  {shownRest.map((book) => (
                    <DeskRow key={book._id} book={book} now={now} />
                  ))}
                </ul>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-border bg-surface px-4 pb-3 pt-6">
                  <div className="flex items-end gap-1">
                    {shownRest.map((book) => (
                      <Link
                        key={book._id}
                        href={`/book/${book._id}`}
                        title={book.title}
                        className="transition-transform hover:-translate-y-1"
                      >
                        <BookSpine
                          title={book.title}
                          kind={book.kind}
                          genre={book.genre}
                          className="h-56"
                          style={{ width: spineWidth(book.wordCount ?? 0) }}
                        />
                      </Link>
                    ))}
                  </div>
                  <div aria-hidden="true" className="mt-1.5 h-2 rounded-full bg-[linear-gradient(to_bottom,rgba(0,0,0,0.12),transparent)]" />
                </div>
              )}
            </>
          )}
          <p className={`${groupGap} text-center text-xs text-muted`}>
            {t("Bir yazıyı okutmak için sayfasındaki “Paylaş” düğmesiyle bağlantısını gönder.")}
          </p>
            </div>
          </div>
        </>
      )}

      {shared && shared.length > 0 && (
        <section className={sectionGap}>
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-muted">{t("Birlikte yazdıkların")}</h2>
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
            {shared.map((book) => (
              <li key={book._id} className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
                <Link href={`/book/${book._id}`} className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 font-display text-xl leading-snug hover:text-accent">
                    <span className="truncate">{book.title}</span>
                    <ContentBadges adult={book.adult} smut={book.smut} />
                  </p>
                  <p className="text-xs text-muted">{t("@{name} ile birlikte", { name: book.ownerName ?? "—" })}</p>
                </Link>
                <Link href={`/book/${book._id}/board`} className="hidden shrink-0 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-sm text-muted transition-colors hover:bg-accent-soft/60 hover:text-foreground sm:inline-flex">
                  {t("Mantar pano")}
                </Link>
                <Link href={book.rootChapterId ? `/book/${book._id}/chapter/${book.rootChapterId}` : `/book/${book._id}/write`} className={`${buttonSecondary} ${buttonSmall}`}>
                  {book.rootChapterId ? t("Oku") : t("Başla")}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
