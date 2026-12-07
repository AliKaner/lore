"use client";

import SegmentTrack from "@/components/SegmentTrack";
import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import Loading from "@/components/Loading";
import SignInPrompt from "@/components/SignInPrompt";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { timeAgo, useNow } from "@/lib/useNow";
import { useI18n } from "@/lib/i18n";
import { Trash2 } from "lucide-react";
import { groupGap, iconButton } from "@/lib/ui";

type Quote = FunctionReturnType<typeof api.quotes.mine>[number];
type Postit = FunctionReturnType<typeof api.postits.mine>[number];

const COLOR_DOT: Record<Postit["color"], string> = {
  caramel: "bg-caramel",
  sapphire: "bg-sapphire",
  rose: "bg-[#d9667f]",
  sage: "bg-[#6f9c7d]",
};

// A post-it is paper in its own colour, tinted from the page so it reads in
// light and dark alike.
const COLOR_PAPER: Record<Postit["color"], string> = {
  caramel: "border-caramel/50 bg-[color-mix(in_srgb,var(--caramel)_22%,var(--surface))]",
  sapphire: "border-sapphire/40 bg-[color-mix(in_srgb,var(--sapphire)_16%,var(--surface))]",
  rose: "border-[#d9667f]/45 bg-[color-mix(in_srgb,#d9667f_20%,var(--surface))]",
  sage: "border-[#6f9c7d]/50 bg-[color-mix(in_srgb,#6f9c7d_22%,var(--surface))]",
};

function Source({ item, locale, now }: { item: { bookId: string; chapterId: string; bookTitle: string | null; chapterTitle: string | null; createdAt: number }; locale: ReturnType<typeof useI18n>["locale"]; now: number }) {
  const { t } = useI18n();
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-muted">
      {item.bookTitle ? (
        <Link href={`/book/${item.bookId}/chapter/${item.chapterId}`} className="font-medium text-foreground/80 hover:text-accent">
          {item.bookTitle}
          {item.chapterTitle ? ` · ${item.chapterTitle}` : ""}
        </Link>
      ) : (
        <span>{t("Silinmiş yazı")}</span>
      )}
      {now > 0 && <span>· {timeAgo(item.createdAt, now, locale)}</span>}
    </p>
  );
}

function QuoteRow({ quote, now }: { quote: Quote; now: number }) {
  const remove = useMutation(api.quotes.remove);
  const showToast = useToast();
  const { t, locale } = useI18n();
  return (
    <li className="group lift relative rounded-2xl border border-border bg-surface px-4 py-3.5">
      <p className="whitespace-pre-line border-l-2 border-sapphire pl-3 font-display text-lg italic leading-snug">“{quote.quote}”</p>
      <Source item={quote} locale={locale} now={now} />
      <button
        type="button"
        aria-label={t("Alıntıyı sil")}
        onClick={() => void remove({ quoteId: quote._id }).catch((err) => showToast(toastErrorMessage(err)))}
        className={`${iconButton} absolute right-2 top-2 !h-8 !w-8 opacity-0 hover:!text-red-700 focus-visible:opacity-100 group-hover:opacity-100`}
      >
        <Trash2 aria-hidden="true" className="h-4 w-4" />
      </button>
    </li>
  );
}

function PostitRow({ postit, now }: { postit: Postit; now: number }) {
  const remove = useMutation(api.postits.remove);
  const showToast = useToast();
  const { t, locale } = useI18n();
  return (
    <li className={`group lift relative rounded-xl border px-5 py-4 shadow-[0_6px_16px_-10px_rgba(15,25,57,0.35)] ${COLOR_PAPER[postit.color]}`}>
      <p className="flex items-center gap-2.5 pr-8 font-display text-xl leading-snug">
        <span aria-hidden="true" className={`h-3 w-3 shrink-0 rounded-full ${COLOR_DOT[postit.color]}`} />
        {postit.name}
      </p>
      {postit.body && <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed text-foreground">{postit.body}</p>}
      <p className="mt-2.5 line-clamp-3 whitespace-pre-line border-l-2 border-foreground/25 pl-3 text-sm italic text-foreground/70">“{postit.quote}”</p>
      <Source item={postit} locale={locale} now={now} />
      <button
        type="button"
        aria-label={t("Postiti sil")}
        onClick={() => void remove({ postitId: postit._id }).catch((err) => showToast(toastErrorMessage(err)))}
        className={`${iconButton} absolute right-2 top-2 !h-8 !w-8 opacity-0 hover:!text-red-700 focus-visible:opacity-100 group-hover:opacity-100`}
      >
        <Trash2 aria-hidden="true" className="h-4 w-4" />
      </button>
    </li>
  );
}

export default function MyQuotesPage() {
  const me = useQuery(api.users.me);
  const quotes = useQuery(api.quotes.mine, me ? {} : "skip");
  const postits = useQuery(api.postits.mine, me ? {} : "skip");
  const [tab, setTab] = useState<"quotes" | "postits">("quotes");
  const now = useNow();
  const { t, num } = useI18n();

  return (
    <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6 sm:py-14">
      <h1 className="font-display text-5xl tracking-tight">{t("Alıntılarım")}</h1>
      <p className="mt-3 max-w-xl text-muted">
        {t("Okurken altını çizdiğin satırlar ve bıraktığın postitler, hep burada.")}
      </p>

      {me === undefined ? (
        <Loading />
      ) : me === null ? (
        <SignInPrompt title={t("Alıntılarını görmek için giriş yap")} />
      ) : (
        <>
          <SegmentTrack indicator="bg-surface shadow-sm" role="tablist" className={`${groupGap} inline-flex bg-accent-soft/60 text-sm`}>
            {(
              [
                ["quotes", t("Alıntılar"), quotes?.length],
                ["postits", t("Postitler"), postits?.length],
              ] as const
            ).map(([value, label, count]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                onClick={() => setTab(value)}
                className={`whitespace-nowrap px-4 transition-[background-color,color,box-shadow] duration-150 ${
                  tab === value ? "font-medium text-foreground" : "text-muted hover:text-foreground"
                }`}
              >
                {label}
                {count !== undefined && count > 0 ? ` (${num(count)})` : ""}
              </button>
            ))}
          </SegmentTrack>

          {tab === "quotes" ? (
            quotes === undefined ? (
              <Loading />
            ) : quotes.length === 0 ? (
              <p className={`${groupGap} menu-pop rounded-2xl border border-dashed border-border px-6 py-12 text-center text-muted`}>
                {t("Henüz bir şey altını çizmedin. Okurken sağdaki çizgiyi kullan.")}
              </p>
            ) : (
              <ul data-stagger className="mt-6 flex flex-col gap-3">
                {quotes.map((quote) => (
                  <QuoteRow key={quote._id} quote={quote} now={now} />
                ))}
              </ul>
            )
          ) : postits === undefined ? (
            <Loading />
          ) : postits.length === 0 ? (
            <p className={`${groupGap} menu-pop rounded-2xl border border-dashed border-border px-6 py-12 text-center text-muted`}>
              {t("Henüz bir postitin yok. Okurken sağdaki çizgiyi kullan.")}
            </p>
          ) : (
            <>
              <p className="mt-6 text-xs text-muted">{t("{n}/40 postit", { n: num(postits.length) })}</p>
              <ul data-stagger className="mt-3 flex flex-col gap-3">
                {postits.map((postit) => (
                  <PostitRow key={postit._id} postit={postit} now={now} />
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </main>
  );
}
