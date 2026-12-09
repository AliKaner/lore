"use client";
import PageLoading from "@/components/PageLoading";

import { useState } from "react";
import Link from "next/link";
import { Unauthenticated, usePaginatedQuery, useQuery } from "convex/react";
import { Search, X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import type { WritingKind } from "@/convex/writingKinds";
import BookCover from "@/components/BookCover";
import Loading from "@/components/Loading";
import { AdultBlur, ContentBadges } from "@/components/AdultGate";
import { buttonPrimary, buttonQuiet, buttonSecondary, buttonSmall, cardHover, cardList, pageStandard, pageY, pillActive, pillInactive, rowScroll, rowWrap } from "@/lib/ui";
import { KIND_ORDER } from "@/lib/writingKinds";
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

function KindFilter({
  value,
  onChange,
}: {
  value: WritingKind | undefined;
  onChange: (kind: WritingKind | undefined) => void;
}) {
  const t = useT();
  const kinds = useWritingKinds();
  const options: { kind: WritingKind | undefined; label: string }[] = [
    { kind: undefined, label: t("Tümü") },
    ...KIND_ORDER.map((kind) => ({ kind, label: kinds[kind].label })),
  ];
  return (
    <div role="group" aria-label={t("Türe göre filtrele")} className={`${rowScroll} mb-8`}>
      {options.map((option) => {
        const active = option.kind === value;
        return (
          <button
            key={option.label}
            aria-pressed={active}
            onClick={() => onChange(option.kind)}
            className={active ? pillActive : pillInactive}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function BookCard({ book }: { book: Doc<"books"> }) {
  const { t, num } = useI18n();
  const cfg = useKindConfig(book);
  return (
    <li className={cardHover}>
      <Link href={`/book/${book._id}`} className="flex gap-3">
        <AdultBlur adult={book.adult === true || book.smut === true}>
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
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-sapphire">
            {cfg.label}
          </p>
          <h2 className="flex flex-wrap items-center gap-2 font-medium">
            {book.title}
            <ContentBadges adult={book.adult} smut={book.smut} />
          </h2>
          {book.description && (
            <AdultBlur adult={book.adult === true || book.smut === true}>
              <p className="text-muted text-sm mt-1">{book.description}</p>
            </AdultBlur>
          )}
          <p className="text-muted text-xs mt-2">
            {t("{n} beğeni", { n: num(book.likeCount) })} · {t("{n} paylaşım", { n: num(book.shareCount) })}
          </p>
        </div>
      </Link>
    </li>
  );
}

export default function Home() {
  const [kind, setKind] = useState<WritingKind | undefined>(undefined);
  const [tag, setTag] = useState("");
  const community = useQuery(api.books.communityStatus);
  const { results, status, loadMore } = usePaginatedQuery(
    api.books.listPublic,
    community?.open && !tag ? (kind ? { kind } : {}) : "skip",
    { initialNumItems: 20 },
  );
  const tagResults = useQuery(api.bookTags.searchPublic, community?.open && tag ? { tag } : "skip");
  const t = useT();

  if (community === undefined) return <PageLoading width="standard" variant="shelf" />;
  if (!community.open) {
    return (
      <main className={`${pageStandard} ${pageY}`}>
        <h1 className="text-3xl font-semibold">{t("Keşfet yakında açılıyor")}</h1>
        <p className="mt-3 text-muted">
          {t("Keşfet, beğeniler, yorumlar ve okur dalları Booktions'ta {n} yazı olduğunda açılacak. O zamana kadar bir yazı yalnızca yazarının paylaştığı bağlantıyla okunur.", { n: community.threshold })}
        </p>
        <p className="mt-2 text-sm text-muted">
          {t("Şu an {count}/{total}.", { count: community.bookCount, total: community.threshold })}
        </p>
        <Link href="/new" className={`${buttonPrimary} mt-6`}>
          {t("Sen de bir yazı başlat")}
        </Link>
      </main>
    );
  }

  return (
    <main className={`${pageStandard} ${pageY}`}>
      <h1 className="mb-2 text-2xl font-semibold">{t("Keşfet")}</h1>
      <p className="mb-8 text-sm text-muted">
        {t("Herkese açık kitaplar, öyküler, şiirler, köşe yazıları ve röportajlar. Oku, beğen, yorum yap — kurmacada istediğin yerden kendi dalını yaz.")}
      </p>
      <TagSearch key={tag} value={tag} onChange={setTag} />
      <PopularTags active={tag} onPick={setTag} />
      <KindFilter value={kind} onChange={setKind} />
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
      ) : results.length === 0 ? (
        <p className="menu-pop text-muted">
          {t("Burada henüz bir şey yok.")}{" "}
          <Link href="/new" className="link-draw">
            {t("İlkini sen yaz")}
          </Link>
          .
        </p>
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
