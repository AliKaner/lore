"use client";

import type { WritingKind } from "@/convex/writingKinds";
import { useT } from "@/lib/i18n";
import { useWritingKinds } from "@/lib/localized";

// A small drawing of the desk a kind opens on, for the new-writing page:
// where the story map sits, where the poems are listed, where the folders are.
// It is a picture, not the editor, so it carries no controls.

const caret = <span aria-hidden="true" className="ml-0.5 inline-block h-3.5 w-px translate-y-0.5 bg-accent anim-blink" />;

// Sample names: the same in every language.
const CHARACTERS = ["Selin Aras", "Nermin Ata"];

export default function KindPreview({ kind }: { kind: WritingKind }) {
  const t = useT();
  const kinds = useWritingKinds();

  const bar: Partial<Record<WritingKind, [string, string]>> = {
    book: [t("Kayıp Tekne"), `${t("1.284 kelime")} · ${t("Taslak")}`],
    poetry: [t("Liman şiirleri"), `${t("{n} şiir", { n: 4 })} · ${t("Gizli")}`],
    diary: [t("Günlüğüm"), `${t("{n} sayfa", { n: 38 })} · ${t("Gizli")}`],
    project: [t("Liman evreni"), t("{n} belge", { n: 12 })],
  };
  const [crumb, meta] = bar[kind] ?? bar.book!;

  return (
    <div className="relative h-[400px] w-full overflow-hidden rounded-2xl border border-border bg-background font-serif text-foreground">
      <div className="flex h-10 items-center justify-between border-b border-border bg-surface px-4 text-xs text-muted">
        <span>{crumb}</span>
        <span>{meta}</span>
      </div>

      {kind === "poetry" ? (
        <div className="absolute inset-x-0 top-10 bottom-0 flex">
          <div className="flex flex-1 justify-center pt-10">
            <div className="w-72">
              <div className="mb-4 font-display text-3xl leading-tight">{t("Fener")}</div>
              <p className="text-sm leading-7 text-foreground/85">
                {t("Her gece başka bir gemi geçer")}
                <br />
                {t("ışık aynı kalır, deniz değişir")}
                <br />
                <br />
                {t("ben de öyle beklerim seni")}
                <br />
                {t("dönmeyeceğini bile bile")}
                {caret}
              </p>
            </div>
          </div>
          <div className="flex w-48 flex-col gap-2.5 border-l border-border bg-surface px-4 py-4 text-[13px]">
            <span className="text-xs text-muted">{kinds.poetry.mapLabel}</span>
            <span className="text-accent">{t("Fener")}</span>
            <span className="flex justify-between gap-2">
              {t("Sis")}
              <span className="text-sapphire">{t("{n} nazire", { n: 2 })}</span>
            </span>
            <span className="flex justify-between gap-2">
              {t("Rıhtım")}
              <span className="text-sapphire">{t("{n} nazire", { n: 1 })}</span>
            </span>
            <span>{t("Kış limanı")}</span>
            <span className="mt-1 text-muted">+ {kinds.poetry.continueCta}</span>
          </div>
        </div>
      ) : kind === "diary" ? (
        <div className="absolute inset-x-0 top-10 bottom-0 flex">
          <div className="flex w-48 flex-col gap-2.5 border-r border-border bg-surface px-4 py-4 text-[13px]">
            <span className="text-xs text-muted">{kinds.diary.mapLabel}</span>
            <span className="text-accent">{t("22 Aralık Salı")}</span>
            <span>{t("21 Aralık Pazartesi")}</span>
            <span>{t("19 Aralık Cumartesi")}</span>
            <span>{t("18 Aralık Cuma")}</span>
            <span className="mt-1 text-muted">+ {kinds.diary.continueCta}</span>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-3 px-10 py-9">
            <div className="flex items-start justify-between gap-3">
              <span className="font-display text-[28px] leading-tight">{t("22 Aralık Salı")}</span>
              <span className="shrink-0 whitespace-nowrap rounded-full bg-caramel-soft px-2.5 py-1 text-[11px] font-semibold">{t("Yalnızca sen")}</span>
            </div>
            <p className="max-w-sm text-sm leading-7 text-foreground/85">
              {t("Sabah sis vardı, vapur geç kalktı. Yolda o bitmeyen cümleyi düşündüm; sonunda yazdım.")}
            </p>
            <p className="max-w-sm text-sm leading-7 text-foreground/85">
              {t("Yarın erken kalkıp yürüyeceğim.")}
              {caret}
            </p>
          </div>
        </div>
      ) : kind === "project" ? (
        <div className="absolute inset-x-0 top-10 bottom-0 flex">
          <div className="flex w-48 flex-col gap-2 border-r border-border bg-surface p-3 text-[13px]">
            <div className="flex gap-1 rounded-lg bg-background p-1 text-xs">
              <span className="flex-1 rounded-md bg-accent-soft py-1 text-center">{t("Klasörler")}</span>
              <span className="flex-1 py-1 text-center text-muted">{t("Harita")}</span>
            </div>
            <span className="mt-1 text-muted">▾ {t("Karakterler")}</span>
            <span className="pl-4 text-accent">{CHARACTERS[0]}</span>
            <span className="pl-4">{CHARACTERS[1]}</span>
            <span className="text-muted">▾ {t("Mekânlar")}</span>
            <span className="pl-4">{t("Eski liman")}</span>
            <span className="text-muted">▸ {t("Notlar")}</span>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2.5 px-8 py-8">
            <span className="text-xs text-muted">
              {t("Karakterler")} / {CHARACTERS[0]}
            </span>
            <span className="font-display text-3xl leading-tight">{CHARACTERS[0]}</span>
            <p className="text-sm leading-relaxed text-foreground/85">
              {t("Fener bekçisinin kızı. Limandan ayrılan ilk kişi, geri dönen son kişi.")}
            </p>
            <div className="mt-1 flex flex-wrap gap-1.5 text-xs text-sapphire">
              <span className="rounded-full border border-border px-2.5 py-1">↔ {CHARACTERS[1]}</span>
              <span className="rounded-full border border-border px-2.5 py-1">↔ {t("Eski liman")}</span>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="absolute inset-x-0 top-10 bottom-0 pt-9 pl-16 pr-56">
            <div className="flex max-w-sm flex-col gap-2.5">
              <span className="text-[11px] uppercase tracking-[0.14em] text-sapphire">{t("Bölüm {n}", { n: 3 })}</span>
              <span className="font-display text-3xl leading-tight">{t("Dönüş")}</span>
              <p className="text-sm leading-7 text-foreground/85">
                {t("Tekne sabaha karşı limana girdiğinde rıhtımda kimse yoktu. Selin halatı tuttu, bir an bekledi; sis, fenerin ışığını ikiye bölüyordu.")}
              </p>
              <p className="text-sm leading-7 text-foreground/85">
                {t("Geri dönmek, gitmekten daha zordu.")}
                {caret}
              </p>
            </div>
          </div>
          <div className="absolute top-14 right-3.5 w-44 rounded-xl border border-border-hover bg-surface px-3 pt-2.5 pb-3">
            <div className="flex justify-between text-[11px] text-muted">
              <span>{kinds.book.mapLabel}</span>
              <span className="text-accent">{t("{n} dal", { n: 4 })}</span>
            </div>
            <svg aria-hidden="true" viewBox="0 0 144 78" className="mt-1.5 block h-auto w-full">
              <path
                d="M10 39 H44 M44 39 C58 39 58 16 72 16 H100 M44 39 C58 39 58 62 72 62 H86 M100 16 H132"
                fill="none"
                className="stroke-border-hover"
                strokeWidth="2"
              />
              <path d="M10 39 H100" fill="none" className="stroke-caramel" strokeWidth="2" />
              <circle cx="10" cy="39" r="4.5" className="fill-caramel" />
              <circle cx="44" cy="39" r="4.5" className="fill-caramel" />
              <circle cx="100" cy="39" r="6" className="fill-background stroke-caramel" strokeWidth="2.5" />
              <circle cx="100" cy="16" r="4.5" className="fill-sapphire" />
              <circle cx="132" cy="16" r="4.5" className="fill-sapphire" />
              <circle cx="86" cy="62" r="4.5" className="fill-sapphire" />
            </svg>
            <div className="mt-1 text-[10px] text-muted">
              {t("Ana hat")} · {t("Okur dalları")}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
