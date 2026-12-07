"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useConvexAuth, useQuery } from "convex/react";
import { ArrowLeft } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import ChapterForm from "@/components/ChapterForm";
import SignInPrompt from "@/components/SignInPrompt";
import Loading from "@/components/Loading";
import DeleteButton from "@/components/DeleteButton";
import EmptyState from "@/components/EmptyState";
import NotFoundState from "@/components/NotFoundState";
import { buttonLink, buttonPrimary } from "@/lib/ui";
import { useT } from "@/lib/i18n";
import { useOnline } from "@/lib/useOnline";
import { readOfflineCopy, saveOfflineCopy } from "@/lib/offlineCopies";

export default function EditChapterPage({
  params,
}: {
  params: Promise<{ bookId: Id<"books">; chapterId: Id<"chapters"> }>;
}) {
  const { bookId, chapterId } = use(params);
  const { isLoading: authLoading, isAuthenticated } = useConvexAuth();
  const ready = !authLoading && isAuthenticated;
  const chapter = useQuery(api.chapters.get, ready ? { chapterId } : "skip");
  const book = useQuery(api.books.get, ready ? { bookId } : "skip");
  const me = useQuery(api.users.me, ready ? {} : "skip");
  const t = useT();
  const online = useOnline();
  // The copy kept on this device, for opening without a connection.
  const [copy] = useState(() => (typeof window === "undefined" ? null : readOfflineCopy(chapterId)));
  useEffect(() => {
    if (chapter && book && me && chapter.authorId === me._id) saveOfflineCopy(chapter, book);
  }, [chapter, book, me]);

  const backLink = (
    <Link href={`/book/${bookId}/chapter/${chapterId}`} className={`${buttonLink} link-draw inline-flex items-center gap-1.5`}>
      <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" /> {t("Bölüme dön")}
    </Link>
  );

  if (authLoading) {
    return (
      <main className="mx-auto max-w-2xl px-4 pb-16 pt-8 sm:px-6 sm:pt-10">
        {backLink}
        <div className="mt-6">
          <Loading />
        </div>
      </main>
    );
  }

  if (!isAuthenticated) {
    return (
      <main className="mx-auto max-w-2xl px-4 pb-16 pt-8 sm:px-6 sm:pt-10">
        {backLink}
        <SignInPrompt title={t("Bu bölümü düzenlemek için giriş yap")} />
      </main>
    );
  }

  if (chapter === undefined || me === undefined || book === undefined) {
    // No connection: write on the copy; it is saved when the connection is back.
    if (!online && copy) {
      return (
        <ChapterForm
          key={copy.chapter._id}
          bookId={bookId}
          existingChapter={copy.chapter}
          kind={copy.book.kind}
          backHref={`/book/${bookId}/chapter/${chapterId}`}
          backLabel={t("Bölüme dön")}
          eyebrow={t("Çevrimdışı · bu cihazdaki kopya")}
        />
      );
    }
    return (
      <main className="mx-auto max-w-2xl px-4 pb-16 pt-8 sm:px-6 sm:pt-10">
        {backLink}
        <div className="mt-6">
          <Loading />
        </div>
      </main>
    );
  }

  if (me === null) {
    return (
      <main className="mx-auto max-w-2xl px-4 pb-16 pt-8 sm:px-6 sm:pt-10">
        {backLink}
        <SignInPrompt title={t("Bu bölümü düzenlemek için giriş yap")} />
      </main>
    );
  }

  if (chapter === null) {
    return (
      <main className="mx-auto max-w-2xl px-4 pb-16 pt-8 sm:px-6 sm:pt-10">
        <NotFoundState title={t("Bu bölüm bulunamadı")} />
      </main>
    );
  }

  if (book === null) {
    return (
      <main className="mx-auto max-w-2xl px-4 pb-16 pt-8 sm:px-6 sm:pt-10">
        <NotFoundState title={t("Bu yazı bulunamadı")} />
      </main>
    );
  }

  if (chapter.bookId !== book._id) {
    return (
      <main className="mx-auto max-w-2xl px-4 pb-16 pt-8 sm:px-6 sm:pt-10">
        <NotFoundState title={t("Bu bölüm bu yazıya ait değil")} />
      </main>
    );
  }

  if (chapter.authorId !== me._id) {
    return (
      <main className="mx-auto max-w-2xl px-4 pb-16 pt-8 sm:px-6 sm:pt-10">
        {backLink}
        <EmptyState
          art="locked"
          eyebrow={t("Düzenleme")}
          title={t("Bu bölümü yalnızca yazarı düzenleyebilir")}
          actions={
            <Link href={`/book/${bookId}/chapter/${chapterId}`} className={`${buttonPrimary} px-6`}>
              {t("Bölümü oku")}
            </Link>
          }
        >
          <p>
            {t("Bir şey eklemek istiyorsan, yazı okurlara açıksa bölümün altındaki düğmeyle kendi dalını yazabilirsin.")}
          </p>
        </EmptyState>
      </main>
    );
  }

  return (
    <ChapterForm
      key={chapter._id}
      bookId={bookId}
      existingChapter={chapter}
      kind={book?.kind}
      backHref={`/book/${bookId}/chapter/${chapterId}`}
      backLabel={t("Bölüme dön")}
      eyebrow={chapter.status === "draft" ? t("Taslak") : t("Yayında · düzenleniyor")}
      footer={
        <DeleteButton
          target={{ kind: "chapter", id: chapter._id }}
          label={t("Bu bölümü sil")}
          afterDelete={({ parentChapterId }) =>
            parentChapterId ? `/book/${bookId}/chapter/${parentChapterId}` : `/book/${bookId}`
          }
        />
      }
    />
  );
}
