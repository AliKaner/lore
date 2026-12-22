"use client";

import { useState } from "react";
import Link from "next/link";
import KindPreview from "@/components/KindPreview";
import NewBookButton from "@/components/NewBookButton";
import type { WritingKind } from "@/convex/writingKinds";
import { CREATABLE_KINDS } from "@/lib/writingKinds";
import { useWritingKinds } from "@/lib/localized";
import { useT } from "@/lib/i18n";
import { cardHover, groupGap, pageWide, pageY } from "@/lib/ui";

export default function ChooseKindPage() {
  const t = useT();
  const kinds = useWritingKinds();
  // The kind whose desk the preview shows: the one last pointed at.
  const [previewed, setPreviewed] = useState<WritingKind>("book");
  return (
    <main className={`${pageWide} ${pageY}`}>
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sapphire">
        {t("Yeni yazı")}
      </p>
      <h1 className="mt-3 font-display text-5xl font-normal leading-tight">
        {t("Bugün ne yazmak istiyorsun?")}
      </h1>
      <p className="mt-3 max-w-xl text-muted">
        {t("Bir tür seç; masanın nasıl görüneceğini yanında gör. Seçtiğin an o masayla başlarsın.")}
      </p>
      <div className={`${groupGap} flex flex-col gap-8 lg:flex-row lg:items-start`}>
        <div className="flex w-full flex-col gap-3 lg:max-w-md">
          <ul data-stagger className="flex flex-col gap-3">
            {CREATABLE_KINDS.map((kind) => {
              const cfg = kinds[kind];
              const active = kind === previewed;
              return (
                <li key={kind}>
                  <NewBookButton
                    kind={kind}
                    onPreview={() => setPreviewed(kind)}
                    className={`${cardHover} flex w-full flex-col gap-1.5 !p-5 text-left hover:!border-accent disabled:opacity-60 ${active ? "lg:!border-accent lg:bg-accent-soft/40" : ""}`}
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="font-display text-3xl leading-none">{cfg.label}</span>
                      <span className="whitespace-nowrap text-sm font-medium text-accent">{cfg.firstUnitCta} →</span>
                    </span>
                    <span className="text-sm leading-relaxed text-muted">{cfg.pitch}</span>
                  </NewBookButton>
                </li>
              );
            })}
          </ul>
          <Link
            href="/import"
            className="lift mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-2xl border border-dashed border-border px-5 py-4 transition-colors hover:border-accent"
          >
            <span>
              <span className="block text-sm">{t("Elinde yazılmış bir metin mi var?")}</span>
              <span className="text-xs text-muted">{t("Word, Google Docs, Markdown ya da düz metin dosyasını getir; bölümlerine kendiliğinden ayrılır.")}</span>
            </span>
            <span className="whitespace-nowrap text-sm font-medium text-accent">{t("İçe aktar")} →</span>
          </Link>
        </div>
        {/* On a phone a tap starts the writing at once, so there is no
            pointing first and no preview to follow it. */}
        <section aria-label={t("Önizleme")} className="hidden min-w-0 flex-1 flex-col gap-3 lg:flex">
          <span className="text-xs text-muted">
            {t("Önizleme")} · {kinds[previewed].label}
          </span>
          <KindPreview kind={previewed} />
          <ul className="flex flex-wrap gap-2">
            {kinds[previewed].traits.map((trait) => (
              <li key={trait} className="rounded-full border border-border bg-surface px-3 py-1.5 text-[13px] text-foreground/85">
                {trait}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
