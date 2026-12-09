"use client";

import { use } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import { ArrowLeft, CornerDownRight } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { ChapterSummary } from "@/convex/chapters";
import EmptyState from "@/components/EmptyState";
import Loading from "@/components/Loading";
import NotFoundState from "@/components/NotFoundState";
import { laneColor } from "@/components/ChapterTree";
import { useI18n } from "@/lib/i18n";
import { buttonSecondary, pageStandard, pageY } from "@/lib/ui";

type Chapter = ChapterSummary;
// A branch: the chapters written one after another from where it left the
// main line, plus the further branches that left from inside it.
type Thread = { chain: Chapter[]; subs: { at: Chapter; threads: Thread[] }[] };

const sizeOf = (thread: Thread): number =>
  thread.chain.length + thread.subs.reduce((sum, sub) => sum + sub.threads.reduce((inner, t) => inner + sizeOf(t), 0), 0);

// Every chapter written off the book's main line — by readers and by the
// author alike — gathered by the chapter each branch left from.
export default function FanFicPage({ params }: { params: Promise<{ bookId: Id<"books"> }> }) {
  const { bookId } = use(params);
  const { t, num } = useI18n();
  const book = useQuery(api.books.get, { bookId });
  const chapters = useQuery(api.chapters.getTree, { bookId });
  const authors = useQuery(api.members.chapterAuthors, { bookId });

  if (book === undefined || chapters === undefined) {
    return (
      <main className={`${pageStandard} ${pageY}`}>
        <Loading />
      </main>
    );
  }
  if (book === null) {
    return (
      <main className={`${pageStandard} ${pageY}`}>
        <NotFoundState />
      </main>
    );
  }

  const kids = new Map<string, Chapter[]>();
  for (const chapter of chapters) {
    const key = chapter.parentChapterId ?? "root";
    kids.set(key, [...(kids.get(key) ?? []), chapter]);
  }
  for (const list of kids.values()) {
    list.sort((a, b) => (a.isCanonical === b.isCanonical ? a.order - b.order : a.isCanonical ? -1 : 1));
  }
  const thread = (start: Chapter): Thread => {
    const chain: Chapter[] = [];
    const subs: Thread["subs"] = [];
    let step: Chapter | undefined = start;
    while (step && chain.length < 2000) {
      chain.push(step);
      const [next, ...others]: Chapter[] = kids.get(step._id) ?? [];
      if (others.length > 0) subs.push({ at: step, threads: others.map(thread) });
      step = next;
    }
    return { chain, subs };
  };

  // The main line, then the branches leaving from each of its chapters.
  const [root, ...otherRoots] = kids.get("root") ?? [];
  const groups: { origin: Chapter | null; index: number; threads: Thread[] }[] = [];
  if (otherRoots.length > 0) groups.push({ origin: null, index: 0, threads: otherRoots.map(thread) });
  let step: Chapter | undefined = root;
  for (let index = 1; step && index < 2000; index++) {
    const [next, ...others]: Chapter[] = kids.get(step._id) ?? [];
    if (others.length > 0) groups.push({ origin: step, index, threads: others.map(thread) });
    step = next;
  }
  const total = groups.reduce((sum, g) => sum + g.threads.reduce((inner, th) => inner + sizeOf(th), 0), 0);
  const branchCount = groups.reduce((sum, g) => sum + g.threads.length, 0);

  const byline = (chapter: Chapter) => {
    const name = authors?.[chapter.authorId];
    return name ? `@${name}` : "";
  };

  const renderThread = (item: Thread, lane: number): React.ReactNode => (
      <div key={item.chain[0]._id} className="rounded-xl border border-border bg-surface p-4" style={{ borderLeft: `3px solid ${laneColor(lane)}` }}>
        <ol className="flex flex-col">
          {item.chain.map((chapter) => (
            <li key={chapter._id} className="border-b border-border/60 py-2.5 first:pt-0 last:border-b-0 last:pb-0">
              <Link href={`/book/${bookId}/chapter/${chapter._id}`} className="group block">
                <span className="flex items-center gap-2">
                  <span className="min-w-0 truncate font-display text-lg group-hover:text-accent">{chapter.title || t("(başlıksız bölüm)")}</span>
                  {chapter.status === "draft" && <span className="shrink-0 text-[11px] text-muted">{t("taslak")}</span>}
                </span>
                <span className="block truncate text-xs text-muted">
                  {byline(chapter) ? `${byline(chapter)} · ` : ""}
                  {t("{n} kelime", { n: num(chapter.words ?? 0) })}
                </span>
              </Link>
            </li>
          ))}
        </ol>
        {item.subs.map((sub) => (
          <div key={sub.at._id} className="mt-4 border-t border-border pt-3">
            <p className="flex items-center gap-1.5 text-xs text-muted">
              <CornerDownRight aria-hidden="true" className="h-3.5 w-3.5" />
              {t("{title} bölümünden ayrılan dallar", { title: sub.at.title || t("(başlıksız bölüm)") })}
            </p>
            <div className="mt-3 flex flex-col gap-3">
              {sub.threads.map((inner) => renderThread(inner, lane + 1))}
            </div>
          </div>
        ))}
      </div>
  );

  return (
    <main className={`${pageStandard} ${pageY}`}>
      <Link href={`/book/${bookId}`} className="inline-flex items-center gap-1.5 text-sm text-muted transition-colors hover:text-foreground">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {book.title}
      </Link>
      <h1 className="mt-4 font-display text-4xl tracking-tight">{t("Fan-fic")}</h1>
      <p className="mt-2 max-w-xl text-muted">
        {t("Ana hattın dışında yazılan bölümler: okurların ve yazarın açtığı dallar.")}
      </p>

      {total === 0 ? (
        <EmptyState
          compact
          art="blank"
          title={t("Henüz fan-fic yok")}
          actions={
            <Link href={`/book/${bookId}`} className={buttonSecondary}>
              {t("Kitaba dön")}
            </Link>
          }
        >
          {t("Bu kitabın ana hattının dışında yazılmış bir bölüm yok. Okurken bir bölümden kendi dalını açabilirsin.")}
        </EmptyState>
      ) : (
        <>
          <p className="mt-5 text-sm text-muted">
            {t("{n} dal · {m} bölüm", { n: num(branchCount), m: num(total) })}
          </p>
          <div className="mt-6 flex flex-col gap-10">
            {groups.map((group) => (
              <section key={group.origin?._id ?? "root"} id={group.origin ? `from-${group.origin._id}` : "from-start"} className="scroll-mt-24">
                <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">
                  {group.origin ? (
                    <>
                      {t("{n}. bölümden ayrılan dallar", { n: num(group.index) })} ·{" "}
                      <Link href={`/book/${bookId}/chapter/${group.origin._id}`} className="normal-case tracking-normal text-foreground hover:text-accent">
                        {group.origin.title || t("(başlıksız bölüm)")}
                      </Link>
                    </>
                  ) : (
                    t("Başlangıçtan ayrılan dallar")
                  )}
                </h2>
                <div className="mt-3 flex flex-col gap-3">
                  {group.threads.map((item) => renderThread(item, 1))}
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </main>
  );
}
