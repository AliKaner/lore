"use client";

import { writingLanguage } from "@/lib/locale";
import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { ArrowLeft } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { ChapterEditor } from "@/components/Editor";
import Loading from "@/components/Loading";
import NotFoundState from "@/components/NotFoundState";
import { errorText } from "@/components/entity/shared";
import { buttonPrimary, inputBase, pageNarrow, pageY } from "@/lib/ui";
import { useWritingModes } from "@/lib/writingModes";
import { useI18n } from "@/lib/i18n";

// Writing a suggested change: the chapter's text to edit freely, a title
// and a note for its author. Nothing changes until they merge it.
export default function ProposePage({
  params,
}: {
  params: Promise<{ bookId: Id<"books">; chapterId: Id<"chapters"> }>;
}) {
  const { bookId, chapterId } = use(params);
  const { t, locale } = useI18n();
  const router = useRouter();
  const chapter = useQuery(api.chapters.get, { chapterId });
  const book = useQuery(api.books.get, { bookId });
  const access = useQuery(api.proposals.listForChapter, { chapterId });
  const create = useMutation(api.proposals.create);
  const [modes] = useWritingModes();
  const [title, setTitle] = useState<string | null>(null);
  const [content, setContent] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (chapter === undefined || book === undefined || access === undefined) {
    return (
      <main className={`${pageNarrow} ${pageY}`}>
        <Loading />
      </main>
    );
  }
  if (!chapter || !book || chapter.bookId !== book._id || !access?.canPropose) {
    return (
      <main className={`${pageNarrow} ${pageY}`}>
        <NotFoundState title={t("Bu bölüme öneri yapamazsın")} />
      </main>
    );
  }

  const back = `/book/${bookId}/chapter/${chapterId}`;
  const changed = (content ?? chapter.content) !== chapter.content || (title ?? chapter.title) !== chapter.title;

  return (
    <main className={`${pageNarrow} ${pageY}`}>
      <Link href={back} className="link-draw inline-flex items-center gap-1.5 text-sm text-muted transition-colors hover:text-foreground">
        <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" /> {t("Bölüme dön")}
      </Link>
      <p className="mt-8 text-[11px] font-semibold uppercase tracking-[0.16em] text-caramel">{t("Değişiklik önerisi")}</p>
      <p className="mt-1 max-w-xl text-sm text-muted">
        {t("Metni istediğin gibi düzenle. Bölümün yazarı farkı kelime kelime görür; birleştirirse bölüm senin halin olur.")}
      </p>
      <input
        value={title ?? chapter.title}
        onChange={(event) => setTitle(event.target.value)}
        className="mt-6 w-full bg-transparent font-display text-4xl outline-none"
      />
      <div className="mt-6">
        <ChapterEditor
          content={chapter.content}
          onChange={setContent}
          modes={modes}
          lang={book.language ?? writingLanguage(locale)}
        />
      </div>
      <div className="sticky bottom-0 mt-8 border-t border-border bg-background/90 py-4 backdrop-blur">
        <textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder={t("Yazara bir not: neyi neden değiştirdin?")}
          rows={2}
          maxLength={1000}
          className={`${inputBase} resize-none`}
        />
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <button
            type="button"
            disabled={!changed || busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await create({ chapterId, title: title ?? chapter.title, content: content ?? chapter.content, note });
                router.push(back);
              } catch (err) {
                setError(t(errorText(err)));
                setBusy(false);
              }
            }}
            className={buttonPrimary}
          >
            {busy ? t("Gönderiliyor…") : t("Öneriyi gönder")}
          </button>
          {!changed && <span className="text-sm text-muted">{t("Henüz bir şey değişmedi.")}</span>}
          {error && <span className="text-sm text-red-700 dark:text-red-300">{error}</span>}
        </div>
      </div>
    </main>
  );
}
