"use client";

import Link from "next/link";
import NewBookButton from "@/components/NewBookButton";
import { KIND_ORDER } from "@/lib/writingKinds";
import { useWritingKinds } from "@/lib/localized";
import { useT } from "@/lib/i18n";

export default function ChooseKindPage() {
  const t = useT();
  const kinds = useWritingKinds();
  return (
    <main className="mx-auto max-w-5xl px-5 py-14 sm:px-8">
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
        className="mt-10 flex w-full flex-col gap-2 rounded-lg border border-border bg-surface p-7 text-left transition-colors hover:border-accent disabled:opacity-60 sm:flex-row sm:items-center sm:gap-6"
      >
        <span className="min-w-0 flex-1">
          <span className="font-display text-3xl">{kinds.book.label}</span>
          <span className="mt-1.5 block text-sm leading-relaxed text-muted">{kinds.book.pitch}</span>
        </span>
        <span className="shrink-0 text-sm font-medium text-accent">{kinds.book.firstUnitCta} →</span>
      </NewBookButton>
      <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {KIND_ORDER.filter((kind) => kind !== "book").map((kind) => {
          const cfg = kinds[kind];
          const featured = kind === "book";
          return (
            <li key={kind} className={featured ? "lg:col-span-4" : undefined}>
              <NewBookButton
                kind={kind}
                className={`flex h-full w-full flex-col gap-3 rounded-lg border border-border bg-surface p-6 text-left transition-colors hover:border-accent disabled:opacity-60 ${
                  featured ? "lg:min-h-48 lg:flex-row lg:items-end lg:justify-between lg:gap-10" : ""
                }`}
              >
                <span className="font-display text-2xl">{cfg.label}</span>
                <span className={`text-sm leading-relaxed text-muted ${featured ? "lg:max-w-2xl" : ""}`}>{cfg.pitch}</span>
                <span className="mt-auto pt-2 text-sm font-medium text-accent">
                  {cfg.firstUnitCta} →
                </span>
              </NewBookButton>
            </li>
          );
        })}
      </ul>
      <Link
        href="/import"
        className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-border px-6 py-5 transition-colors hover:border-accent"
      >
        <span>
          <span className="block font-display text-xl">{t("Elinde yazılmış bir metin mi var?")}</span>
          <span className="text-sm text-muted">{t("Word, Google Docs, Markdown ya da düz metin dosyasını getir; bölümlerine kendiliğinden ayrılır.")}</span>
        </span>
        <span className="text-sm font-medium text-accent">{t("İçe aktar")} →</span>
      </Link>
    </main>
  );
}
