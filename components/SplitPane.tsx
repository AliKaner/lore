"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { ChapterEditor, ChapterReader } from "@/components/Editor";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import type { WritingModes } from "@/lib/writingModes";
import { useBookNames } from "@/lib/bookNames";
import { useI18n } from "@/lib/i18n";

// A second page beside (or under) the one being written, so a writer can
// look at one chapter while writing in another. It edits drafts of their own
// in this writing; a published chapter is shown to read, because a live text
// is only changed from its own page, on purpose.

const SAVE_MS = 1500;
const NEW = "__new__";

function DraftEditor({ chapter, modes, lang }: { chapter: Doc<"chapters">; modes: WritingModes; lang: "tr" | "en" }) {
  const { t } = useI18n();
  const update = useMutation(api.chapters.update);
  const showToast = useToast();
  const names = useBookNames(chapter.bookId);
  const [title, setTitle] = useState(chapter.title);
  const [content, setContent] = useState(chapter.content);
  const [state, setState] = useState<"saved" | "pending" | "error">("saved");
  const latest = useRef({ title, content });
  const saved = useRef({ title: chapter.title, content: chapter.content });

  const flush = useCallback(async () => {
    const next = latest.current;
    if (next.title === saved.current.title && next.content === saved.current.content) return;
    try {
      await update({ chapterId: chapter._id, title: next.title, content: next.content });
      saved.current = next;
      setState(latest.current.title === next.title && latest.current.content === next.content ? "saved" : "pending");
    } catch (error) {
      setState("error");
      showToast(toastErrorMessage(error));
    }
  }, [update, chapter._id, showToast]);

  useEffect(() => {
    latest.current = { title, content };
    if (title === saved.current.title && content === saved.current.content) return;
    setState("pending");
    const timer = window.setTimeout(() => void flush(), SAVE_MS);
    return () => window.clearTimeout(timer);
  }, [title, content, flush]);

  // Closing the pane or leaving the page saves what is waiting.
  useEffect(() => () => void flush(), [flush]);

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder={t("Başlıksız bölüm")}
          aria-label={t("Bölüm başlığı")}
          className="title-input min-w-0 flex-1 border-none bg-transparent p-0 font-display text-3xl focus:outline-none"
        />
        <span className={`shrink-0 text-xs ${state === "error" ? "text-red-600" : "text-muted"}`} aria-live="polite">
          {state === "saved" ? t("Kaydedildi") : state === "pending" ? t("Kaydediliyor…") : t("Kaydedilemedi.")}
        </span>
      </div>
      <div className="mt-6">
        <ChapterEditor
          content={chapter.content}
          onChange={setContent}
          names={names}
          placeholder={t("Yazmaya başla…")}
          modes={modes}
          lang={lang}
        />
      </div>
    </div>
  );
}

function Chosen({ chapterId, bookId, modes, lang }: { chapterId: Id<"chapters">; bookId: Id<"books">; modes: WritingModes; lang: "tr" | "en" }) {
  const { t } = useI18n();
  const chapter = useQuery(api.chapters.get, { chapterId });
  if (chapter === undefined) return <p className="text-sm text-muted">{t("Yükleniyor…")}</p>;
  if (chapter === null) return <p className="text-sm text-muted">{t("Bu bölüm bulunamadı")}</p>;
  if (chapter.status === "published") {
    return (
      <div>
        <h2 className="font-display text-3xl">{chapter.title}</h2>
        <p className="mt-2 text-xs text-muted">
          {t("Yayındaki bölüm yalnızca okunur.")}{" "}
          <Link href={`/book/${bookId}/chapter/${chapter._id}/edit`} className="text-accent underline underline-offset-4">
            {t("Düzenlemek için aç")}
          </Link>
        </p>
        <div className="mt-6 text-[1.05rem] leading-[1.9]">
          <ChapterReader key={chapter._id} content={chapter.content} />
        </div>
      </div>
    );
  }
  return <DraftEditor key={chapter._id} chapter={chapter} modes={modes} lang={lang} />;
}

export default function SplitPane({
  bookId,
  excludeChapterId,
  layout,
  modes,
  lang,
  onClose,
}: {
  bookId: Id<"books">;
  excludeChapterId: Id<"chapters"> | undefined;
  layout: "side" | "stack";
  modes: WritingModes;
  lang: "tr" | "en";
  onClose: () => void;
}) {
  const { t } = useI18n();
  const me = useQuery(api.users.me);
  const tree = useQuery(api.chapters.getTree, { bookId });
  const create = useMutation(api.chapters.create);
  const showToast = useToast();
  const [picked, setPicked] = useState<Id<"chapters"> | null>(null);
  const [busy, setBusy] = useState(false);

  const mine = (tree ?? []).filter((chapter) => chapter.authorId === me?._id && chapter._id !== excludeChapterId);
  // Drop a choice that became the main page (or disappeared).
  const chosen = picked && mine.some((chapter) => chapter._id === picked) ? picked : null;

  async function choose(value: string) {
    if (value !== NEW) {
      setPicked((value || null) as Id<"chapters"> | null);
      return;
    }
    setBusy(true);
    try {
      setPicked(await create({ bookId, title: "", content: "", status: "draft" }));
    } catch (error) {
      showToast(toastErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label={t("İkinci sayfa")}
      className={
        layout === "side"
          ? "sticky top-14 h-[calc(100dvh-3.5rem)] w-[min(50%,44rem)] shrink-0 overflow-y-auto border-l border-border bg-surface px-6 pb-24 pt-6"
          : "mx-auto w-full max-w-[42rem] border-t border-border px-6 pb-40 pt-8"
      }
    >
      <div className="mb-6 flex items-center gap-2">
        <select
          value={chosen ?? ""}
          disabled={busy}
          onChange={(event) => void choose(event.target.value)}
          aria-label={t("İkinci sayfada hangi bölüm?")}
          className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 text-sm outline-none focus:border-accent"
        >
          <option value="">{t("Bir bölüm seç…")}</option>
          {mine.map((chapter) => (
            <option key={chapter._id} value={chapter._id}>
              {chapter.title || t("Başlıksız bölüm")}
              {chapter.status === "draft" ? ` · ${t("Taslak")}` : ""}
            </option>
          ))}
          <option value={NEW}>{t("+ Yeni bölüm")}</option>
        </select>
        <button type="button" onClick={onClose} className="h-9 rounded-lg px-3 text-sm text-muted hover:bg-accent-soft/60 hover:text-foreground">
          {t("Kapat")}
        </button>
      </div>
      {chosen ? (
        <Chosen key={chosen} chapterId={chosen} bookId={bookId} modes={modes} lang={lang} />
      ) : (
        <p className="text-sm leading-relaxed text-muted">{t("Yukarıdan bir bölüm seç ya da yeni bir bölüm aç; ana sayfayı yazarken yanında açık dursun.")}</p>
      )}
    </section>
  );
}
