"use client";
import PageLoading from "@/components/PageLoading";

import { useState } from "react";
import Link from "next/link";
import type { FunctionReturnType } from "convex/server";
import { Unauthenticated, usePaginatedQuery, useQuery } from "convex/react";
import { Search, X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { DiscoverSort } from "@/convex/books";
import type { Genre, WritingKind } from "@/convex/writingKinds";
import BookCover from "@/components/BookCover";
import EmptyState from "@/components/EmptyState";
import BookStatusBadge from "@/components/BookStatusBadge";
import Loading from "@/components/Loading";
import { AdultBlur, AdultItem, ContentBadges } from "@/components/AdultGate";
import { buttonPrimary, buttonQuiet, buttonSecondary, buttonSmall, cardHover, cardList, pageStandard, pageY, pillActive, pillInactive, rowScroll, rowWrap, pageTitle } from "@/lib/ui";
import { GENRE_LABELS, GENRE_ORDER } from "@/lib/genres";
import { CREATABLE_KINDS } from "@/lib/writingKinds";
import { useKindConfig, useWritingKinds } from "@/lib/localized";
import { useI18n, useT } from "@/lib/i18n";

function TagSearch({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  const t = useT();
  const [draft, setDraft] = useState(value);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onChange(draft.trim());
      }}
      className="mb-5 flex items-center gap-2.5"
    >
      <div className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-border bg-surface px-3.5 transition-colors focus-within:border-accent hover:border-border-hover sm:max-w-xs">
        <Search aria-hidden="true" className="h-4 w-4 shrink-0 text-muted" />
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={t("Etikete göre ara (ör. zaman yolculuğu)")}
          aria-label={t("Etikete göre ara (ör. zaman yolculuğu)")}
          className="w-full bg-transparent text-sm outline-none"
        />
        {draft && (
          <button
            type="button"
            onClick={() => {
              setDraft("");
              onChange("");
            }}
            aria-label={t("Aramayı temizle")}
            className="shrink-0 text-muted hover:text-foreground"
          >
            <X aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      <button type="submit" className={`${buttonQuiet} ${buttonSmall}`}>
        {t("Ara")}
      </button>
    </form>
  );
}

function PopularTags({ active, onPick }: { active: string; onPick: (tag: string) => void }) {
  const t = useT();
  const tags = useQuery(api.bookTags.popularTags, {});
  if (!tags || tags.length === 0) return null;
  return (
    <div className={`${rowWrap} mb-5`}>
      <span className="text-xs text-muted">{t("Popüler etiketler:")}</span>
      {tags.map(({ tag, count }) => (
        <button
          key={tag}
          type="button"
          aria-pressed={active === tag}
          onClick={() => onPick(active === tag ? "" : tag)}
          className={`${active === tag ? pillActive : pillInactive} !h-8 !px-3 !text-xs`}
        >
          {tag} <span className="tabular-nums opacity-70">{count}</span>
        </button>
      ))}
    </div>
  );
}

function Pills<T extends string>({
  label,
  options,
  value,
  onChange,
  last = false,
}: {
  label: string;
  options: { value: T | undefined; label: string }[];
  value: T | undefined;
  onChange: (value: T | undefined) => void;
  last?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className={`${rowScroll} ${last ? "mb-8" : "mb-3"}`}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.label}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={active ? pillActive : pillInactive}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

type DiscoverBook = FunctionReturnType<typeof api.books.listPublic>["page"][number];

function BookCard({ book }: { book: DiscoverBook }) {
  const { t, num } = useI18n();
  const cfg = useKindConfig(book);
  const me = useQuery(api.users.me);
  return (
    <li className={cardHover}>
      <AdultItem adult={book.adult === true || book.smut === true} exempt={me?._id === book.ownerId}>
        <Link href={`/book/${book._id}`} className="flex gap-3">
          <AdultBlur>
            <BookCover
              storageId={book.coverStorageId}
              title={book.title}
              kind={book.kind}
              genre={book.genre}
              placeholder={t("kapak yok")}
              className="h-20 w-14 rounded shrink-0"
            />
          </AdultBlur>
          <div>
            <p className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-sapphire">
              {cfg.label}
              <BookStatusBadge status={book.status} />
            </p>
            <h2 className="mt-1 flex flex-wrap items-center gap-2 font-medium">
              {book.title}
              <ContentBadges adult={book.adult} smut={book.smut} />
            </h2>
            {book.description && (
              <AdultBlur className="">
                <p className="text-muted text-sm mt-1">{book.description}</p>
              </AdultBlur>
            )}
            <p className="text-muted text-xs mt-2">
              {book.author && <>@{book.author} · </>}
              {t("{n} beğeni", { n: num(book.likeCount) })} · {t("{n} paylaşım", { n: num(book.shareCount) })}
            </p>
          </div>
        </Link>
      </AdultItem>
    </li>
  );
}

export default function Home() {
  const [sort, setSort] = useState<DiscoverSort>("new");
  const [kind, setKind] = useState<WritingKind | undefined>(undefined);
  const [genre, setGenre] = useState<Genre | undefined>(undefined);
  const [tag, setTag] = useState("");
  const community = useQuery(api.books.communityStatus);
  const kinds = useWritingKinds();
  const t = useT();
  const filters = { sort, ...(kind ? { kind } : {}), ...(genre ? { genre } : {}) };
  const { results, status, loadMore } = usePaginatedQuery(
    api.books.listPublic,
    community?.open && !tag ? filters : "skip",
    { initialNumItems: 20 },
  );
  const tagResults = useQuery(api.bookTags.searchPublic, community?.open && tag ? { tag, ...filters } : "skip");

  if (community === undefined) return <PageLoading width="standard" variant="shelf" />;
  if (!community.open) {
    return (
      // Until then the classics are the way in; the running count stays ours.
      <main className={`${pageStandard} ${pageY}`}>
        <EmptyState
          art="cast"
          eyebrow={t("Keşfet")}
          title={t("Keşfet yakında açılıyor")}
          actions={
            <>
              <Link href="/books" className={buttonPrimary}>
                {t("Klasikleri oku")}
              </Link>
              <Link href="/new" className={buttonSecondary}>
                {t("Sen de bir yazı başlat")}
              </Link>
            </>
          }
        >
          {t("Keşfet, beğeniler, yorumlar ve okur dalları Booktions'ta {n} yazı olduğunda açılacak. O zamana kadar bir yazı yalnızca yazarının paylaştığı bağlantıyla okunur.", { n: community.threshold })}
        </EmptyState>
      </main>
    );
  }

  // Genres belong to books and stories only.
  const fiction = kind === undefined || kind === "book" || kind === "story";
  const narrowed = sort !== "new" || kind !== undefined || genre !== undefined;
  const nothingFound = (
    <p className="menu-pop text-muted">
      {narrowed ? (
        t("Bu seçimle eşleşen bir yazı yok.")
      ) : (
        <>
          {t("Burada henüz bir şey yok.")}{" "}
          <Link href="/new" className="link-draw">
            {t("İlkini sen yaz")}
          </Link>
          .
        </>
      )}
    </p>
  );

  return (
    <main className={`${pageStandard} ${pageY}`}>
      <h1 className={`mb-2 ${pageTitle}`}>{t("Keşfet")}</h1>
      <p className="mb-8 text-sm text-muted">
        {t("Herkese açık kitaplar, şiirler, günlükler ve projeler. Oku, beğen, yorum yap — kurmacada istediğin yerden kendi dalını yaz.")}
      </p>
      <TagSearch key={tag} value={tag} onChange={setTag} />
      <PopularTags active={tag} onPick={setTag} />
      <Pills<DiscoverSort>
        label={t("Sırala")}
        value={sort}
        onChange={(next) => setSort(next ?? "new")}
        options={[
          { value: "new", label: t("Yeni") },
          { value: "popular", label: t("Popüler") },
          { value: "rising", label: t("Yükselenler") },
          { value: "complete", label: t("Tamamlananlar") },
        ]}
      />
      <Pills<WritingKind>
        label={t("Türe göre filtrele")}
        value={kind}
        onChange={(next) => {
          setKind(next);
          if (next !== undefined && next !== "book" && next !== "story") setGenre(undefined);
        }}
        last={!fiction}
        options={[{ value: undefined, label: t("Tümü") }, ...CREATABLE_KINDS.map((value) => ({ value, label: kinds[value].label }))]}
      />
      {fiction && (
        <Pills<Genre>
          label={t("Edebî türe göre filtrele")}
          value={genre}
          onChange={setGenre}
          last
          options={[{ value: undefined, label: t("Tümü") }, ...GENRE_ORDER.map((value) => ({ value, label: t(GENRE_LABELS[value]) }))]}
        />
      )}
      <Unauthenticated>
        <p className="mb-8 text-sm text-muted">
          {t("Okumak için hesaba gerek yok.")}{" "}
          <Link href="/sign-in" className="link-draw">
            {t("Giriş yap")}
          </Link>{" "}
          {t("— beğenmek, yorum yapmak veya kendi hikayeni yazmak istediğinde gerekecek.")}
        </p>
      </Unauthenticated>

      {tag ? (
        tagResults === undefined ? (
          <Loading label={t("Kitaplar yükleniyor…")} />
        ) : tagResults.length === 0 ? (
          <p className="text-muted">{t("“{tag}” etiketiyle bir kitap bulunamadı.", { tag })}</p>
        ) : (
          <ul data-stagger className={cardList}>
            {tagResults.map((book) => (
              <BookCard key={book._id} book={book} />
            ))}
          </ul>
        )
      ) : status === "LoadingFirstPage" ? (
        <Loading label={t("Kitaplar yükleniyor…")} />
      ) : results.length === 0 && status !== "CanLoadMore" ? (
        nothingFound
      ) : (
        <ul data-stagger className={cardList}>
          {results.map((book) => (
            <BookCard key={book._id} book={book} />
          ))}
        </ul>
      )}

      {!tag && status === "CanLoadMore" && (
        <button onClick={() => loadMore(20)} className={`${buttonSecondary} mt-8`}>
          {t("Daha fazla göster")}
        </button>
      )}
    </main>
  );
}
