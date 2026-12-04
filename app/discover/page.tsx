"use client";

import { useState } from "react";
import Link from "next/link";
import { Unauthenticated, usePaginatedQuery, useQuery } from "convex/react";
import { Search, X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import type { WritingKind } from "@/convex/writingKinds";
import BookCover from "@/components/BookCover";
import Loading from "@/components/Loading";
import { buttonLink, cardHover, cardList } from "@/lib/ui";
import { KIND_ORDER } from "@/lib/writingKinds";
import { useKindConfig, useWritingKinds } from "@/lib/localized";
import { useT } from "@/lib/i18n";

function TagSearch({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  const t = useT();
  const [draft, setDraft] = useState(value);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onChange(draft.trim());
      }}
      className="mb-4 flex items-center gap-2"
    >
      <div className="flex h-10 flex-1 items-center gap-2 rounded-full border border-border bg-surface px-4 sm:max-w-xs">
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
      <button type="submit" className={`${buttonLink} shrink-0`}>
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
    <div className="mb-4 flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-muted">{t("Popüler etiketler:")}</span>
      {tags.map(({ tag, count }) => (
        <button
          key={tag}
          type="button"
          aria-pressed={active === tag}
          onClick={() => onPick(active === tag ? "" : tag)}
          className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
            active === tag
              ? "border-accent bg-accent text-accent-contrast"
              : "border-border text-muted hover:border-border-hover hover:text-foreground"
          }`}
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
    <div role="group" aria-label={t("Türe göre filtrele")} className="mb-6 flex flex-wrap gap-2">
      {options.map((option) => {
        const active = option.kind === value;
        return (
          <button
            key={option.label}
            aria-pressed={active}
            onClick={() => onChange(option.kind)}
            className={`rounded-full border px-3 py-1 text-sm transition-colors ${
              active
                ? "border-accent bg-accent text-accent-contrast"
                : "border-border text-foreground hover:border-border-hover"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function BookCard({ book }: { book: Doc<"books"> }) {
  const t = useT();
  const cfg = useKindConfig(book);
  return (
    <li className={cardHover}>
      <Link href={`/book/${book._id}`} className="flex gap-3">
        <BookCover
          storageId={book.coverStorageId}
          title={book.title}
          kind={book.kind}
          genre={book.genre}
          placeholder={t("kapak yok")}
          className="h-20 w-14 rounded shrink-0"
        />
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-sapphire">
            {cfg.label}
          </p>
          <h2 className="font-medium">{book.title}</h2>
          {book.description && (
            <p className="text-muted text-sm mt-1">{book.description}</p>
          )}
          <p className="text-muted text-xs mt-2">
            {book.likeCount} beğeni · {book.shareCount} paylaşım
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

  if (community === undefined) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10">
        <Loading />
      </main>
    );
  }
  if (!community.open) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16">
        <h1 className="text-3xl font-semibold">{t("Keşfet yakında açılıyor")}</h1>
        <p className="mt-3 text-muted">
          {t("Keşfet, beğeniler, yorumlar ve okur dalları Booktions'ta {n} yazı olduğunda açılacak. O zamana kadar bir yazı yalnızca yazarının paylaştığı bağlantıyla okunur.", { n: community.threshold })}
        </p>
        <p className="mt-2 text-sm text-muted">
          {t("Şu an {count}/{total}.", { count: community.bookCount, total: community.threshold })}
        </p>
        <Link href="/new" className="mt-6 inline-block underline">
          {t("Sen de bir yazı başlat")}
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-semibold mb-1">{t("Keşfet")}</h1>
      <p className="text-muted mb-6 text-sm">
        {t("Herkese açık kitaplar, öyküler, şiirler, köşe yazıları ve röportajlar. Oku, beğen, yorum yap — kurmacada istediğin yerden kendi dalını yaz.")}
      </p>
      <TagSearch key={tag} value={tag} onChange={setTag} />
      <PopularTags active={tag} onPick={setTag} />
      <KindFilter value={kind} onChange={setKind} />
      <Unauthenticated>
        <p className="text-muted mb-6 text-sm">
          {t("Okumak için hesaba gerek yok.")}{" "}
          <Link href="/sign-in" className="underline">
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
          <ul className={cardList}>
            {tagResults.map((book) => (
              <BookCard key={book._id} book={book} />
            ))}
          </ul>
        )
      ) : status === "LoadingFirstPage" ? (
        <Loading label={t("Kitaplar yükleniyor…")} />
      ) : results.length === 0 ? (
        <p className="text-muted">
          {t("Burada henüz bir şey yok.")}{" "}
          <Link href="/new" className="underline">
            {t("İlkini sen yaz")}
          </Link>
          .
        </p>
      ) : (
        <ul className={cardList}>
          {results.map((book) => (
            <BookCard key={book._id} book={book} />
          ))}
        </ul>
      )}

      {!tag && status === "CanLoadMore" && (
        <button onClick={() => loadMore(20)} className={`${buttonLink} mt-6`}>
          {t("Daha fazla göster")}
        </button>
      )}
    </main>
  );
}
