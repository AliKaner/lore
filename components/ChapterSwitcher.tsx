"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useQuery } from "convex/react";
import { ChevronDown, ChevronLeft, ChevronRight, CornerDownRight, Plus } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { ChapterSummary } from "@/convex/chapters";
import { useT } from "@/lib/i18n";
import { usePopupPosition } from "@/lib/popupPosition";
import { iconButton } from "@/lib/ui";

// The order a writer moves through: the main line from first to last, then
// each branch in turn, so "next" never wanders off into a side path.
export function writingOrder(chapters: ChapterSummary[]) {
  const children = new Map<string, ChapterSummary[]>();
  for (const chapter of chapters) {
    const key = chapter.parentChapterId ?? "root";
    children.set(key, [...(children.get(key) ?? []), chapter]);
  }
  for (const list of children.values()) {
    list.sort((a, b) => (a.isCanonical === b.isCanonical ? a.order - b.order : a.isCanonical ? -1 : 1));
  }
  const rows: { chapter: ChapterSummary; branch: boolean }[] = [];
  const lines: { start: ChapterSummary; branch: boolean }[] = (children.get("root") ?? []).map((start, i) => ({ start, branch: i > 0 }));
  for (let i = 0; i < lines.length; i++) {
    let chapter: ChapterSummary | undefined = lines[i].start;
    while (chapter) {
      rows.push({ chapter, branch: lines[i].branch });
      const [main, ...others]: ChapterSummary[] = children.get(chapter._id) ?? [];
      lines.push(...others.map((start) => ({ start, branch: true })));
      chapter = main;
    }
  }
  return rows;
}

const KEYS = { previous: "Alt+PageUp", next: "Alt+PageDown" };

const itemRow = "flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm transition-colors hover:bg-accent-soft/40";

// Moving between the chapters without leaving the writing screen: the one
// before, the one after, or any of them from the list. Alt+PageUp and
// Alt+PageDown do the same from the keyboard.
export default function ChapterSwitcher({
  bookId,
  authorId,
  chapterId,
  parentChapterId,
  onGo,
}: {
  bookId: Id<"books">;
  authorId: Id<"users">;
  // Missing while a new chapter has not been saved yet.
  chapterId?: Id<"chapters">;
  parentChapterId?: Id<"chapters">;
  onGo: (href: string) => void;
}) {
  const t = useT();
  const tree = useQuery(api.chapters.getTree, { bookId });
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const popupPosition = usePopupPosition(boxRef, open, 288);
  // Only the writer's own chapters can be opened for writing.
  const rows = useMemo(() => writingOrder(tree ?? []).filter((row) => row.chapter.authorId === authorId), [tree, authorId]);

  const at = rows.findIndex((row) => row.chapter._id === chapterId);
  // A chapter not saved yet sits right after the one it continues.
  const after = at >= 0 ? at : rows.findIndex((row) => row.chapter._id === parentChapterId);
  const previous = at >= 0 ? rows[at - 1] : rows[after];
  const next = at >= 0 ? rows[at + 1] : undefined;
  const href = (id: Id<"chapters">) => `/book/${bookId}/chapter/${id}/edit`;

  function go(target: string) {
    setOpen(false);
    onGo(target);
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Escape") setOpen(false);
    if (!event.altKey || (event.key !== "PageUp" && event.key !== "PageDown")) return;
    const target = event.key === "PageUp" ? previous : next;
    if (!target) return;
    event.preventDefault();
    go(href(target.chapter._id));
  });
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  if (rows.length === 0) return null;
  const last = at >= 0 && !next ? rows[at] : undefined;

  return (
    <div ref={boxRef} className="relative flex shrink-0 items-center">
      <button
        type="button"
        disabled={!previous}
        onClick={() => previous && go(href(previous.chapter._id))}
        title={[t("Önceki bölüm"), KEYS.previous].join(" · ")}
        aria-label={t("Önceki bölüm")}
        className={`${iconButton} disabled:opacity-30 max-sm:hidden`}
      >
        <ChevronLeft aria-hidden="true" className="h-4 w-4" />
      </button>
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={t("Bölümler")}
        title={t("Bölümler")}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-10 items-center gap-1 rounded-lg px-2 text-xs tabular-nums text-muted transition-colors hover:bg-accent-soft/60 hover:text-foreground"
      >
        {at >= 0 ? at + 1 : rows.length + 1}/{at >= 0 ? rows.length : rows.length + 1}
        <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        disabled={!next}
        onClick={() => next && go(href(next.chapter._id))}
        title={[t("Sonraki bölüm"), KEYS.next].join(" · ")}
        aria-label={t("Sonraki bölüm")}
        className={`${iconButton} disabled:opacity-30 max-sm:hidden`}
      >
        <ChevronRight aria-hidden="true" className="h-4 w-4" />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={t("Bölümler")}
          className="menu-pop fixed z-[60] max-h-[min(24rem,calc(100dvh-5rem))] w-[min(18rem,calc(100vw-1rem))] overflow-y-auto rounded-2xl border border-border bg-surface p-1.5 shadow-[0_24px_50px_-24px_rgba(15,25,57,0.45)]"
          style={{ ...popupPosition, transformOrigin: "0 0" }}
        >
          {rows.map((row, i) => (
            <button
              key={row.chapter._id}
              type="button"
              aria-current={row.chapter._id === chapterId || undefined}
              onClick={() => (row.chapter._id === chapterId ? setOpen(false) : go(href(row.chapter._id)))}
              className={`${itemRow} ${row.chapter._id === chapterId ? "bg-accent-soft/70 font-medium" : ""}`}
            >
              <span className="w-6 shrink-0 text-right text-xs tabular-nums text-muted">{i + 1}</span>
              {row.branch && <CornerDownRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-muted" />}
              <span className="min-w-0 truncate">{row.chapter.title}</span>
            </button>
          ))}
          {last && (
            <button type="button" onClick={() => go(`/book/${bookId}/chapter/${last.chapter._id}/write`)} className={`${itemRow} text-accent`}>
              <Plus aria-hidden="true" className="h-4 w-4 shrink-0" />
              {t("Yeni bölüm")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
