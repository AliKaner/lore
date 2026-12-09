"use client";

import Link from "next/link";
import NewBookButton from "@/components/NewBookButton";
import { KIND_ORDER } from "@/lib/writingKinds";
import { useWritingKinds } from "@/lib/localized";
import { useT } from "@/lib/i18n";
import { cardHover, groupGap, pageStandard, pageY } from "@/lib/ui";

export default function ChooseKindPage() {
  const t = useT();
  const kinds = useWritingKinds();
  return (
    <main className={`${pageStandard} ${pageY}`}>
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sapphire">
        {t("Yeni yazı")}
      </p>
      <h1 className="mt-3 font-display text-5xl font-normal leading-tight">
        {t("Bugün ne yazmak istiyorsun?")}
      </h1>
      <p className="mt-3 max-w-xl text-muted">
        {t("Her tür kendi masasıyla gelir: şablonu, başlığı, kimin görebileceği ve okurların neler yapabileceği ona göre ayarlanır.")}
      </p>
      <NewBookButton
        kind="book"
        className={`${cardHover} ${groupGap} flex w-full flex-col gap-2 p-7 text-left hover:!border-accent disabled:opacity-60 sm:flex-row sm:items-center sm:gap-6`}
      >
        <span className="min-w-0 flex-1">
          <span className="font-display text-3xl">{kinds.book.label}</span>
          <span className="mt-1.5 block text-sm leading-relaxed text-muted">{kinds.book.pitch}</span>
        </span>
        <span className="shrink-0 whitespace-nowrap text-sm font-medium text-accent">{kinds.book.firstUnitCta} →</span>
      </NewBookButton>
      <ul data-stagger className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {KIND_ORDER.filter((kind) => kind !== "book" && kind !== "project").map((kind) => {
          const cfg = kinds[kind];
          return (
            <li key={kind}>
              <NewBookButton
                kind={kind}
                className={`${cardHover} flex h-full w-full flex-col gap-3 !p-6 text-left hover:!border-accent disabled:opacity-60`}
              >
                <span className="font-display text-2xl">{cfg.label}</span>
                <span className="text-sm leading-relaxed text-muted">{cfg.pitch}</span>
                <span className="mt-auto pt-2 text-sm font-medium text-accent">
                  {cfg.firstUnitCta} →
                </span>
              </NewBookButton>
            </li>
          );
        })}
      </ul>
      <NewBookButton
        kind="project"
        className={`${cardHover} ${groupGap} flex w-full flex-col gap-2 p-7 text-left hover:!border-accent disabled:opacity-60 sm:flex-row sm:items-center sm:gap-6`}
      >
        <span className="min-w-0 flex-1">
          <span className="font-display text-3xl">{kinds.project.label}</span>
          <span className="mt-1.5 block text-sm leading-relaxed text-muted">{kinds.project.pitch}</span>
        </span>
        <span className="shrink-0 whitespace-nowrap text-sm font-medium text-accent">{kinds.project.firstUnitCta} →</span>
      </NewBookButton>
      <Link
        href="/import"
        className={`${groupGap} lift flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl border border-dashed border-border px-6 py-5 transition-colors hover:border-accent`}
      >
        <span>
          <span className="block font-display text-xl">{t("Elinde yazılmış bir metin mi var?")}</span>
          <span className="text-sm text-muted">{t("Word, Google Docs, Markdown ya da düz metin dosyasını getir; bölümlerine kendiliğinden ayrılır.")}</span>
        </span>
        <span className="whitespace-nowrap text-sm font-medium text-accent">{t("İçe aktar")} →</span>
      </Link>
    </main>
  );
}
