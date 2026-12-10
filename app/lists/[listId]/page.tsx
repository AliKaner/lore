"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { ChevronDown, ChevronUp, Lock, Share2, X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { AdultBlur, ContentBadges } from "@/components/AdultGate";
import BookCover from "@/components/BookCover";
import DeleteButton from "@/components/DeleteButton";
import EmptyState from "@/components/EmptyState";
import NotFoundState from "@/components/NotFoundState";
import PageLoading from "@/components/PageLoading";
import ReadingListForm from "@/components/ReadingListForm";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useT } from "@/lib/i18n";
import { buttonQuiet, buttonSmall, card, cardList, iconButton, pageStandard, pageY, pillInactive, rowWrap } from "@/lib/ui";

export default function ReadingListPage({ params }: { params: Promise<{ listId: Id<"readingLists"> }> }) {
  const { listId } = use(params);
  const list = useQuery(api.readingLists.get, { listId });
  const updateList = useMutation(api.readingLists.update);
  const removeBook = useMutation(api.readingLists.removeBook);
  const reorder = useMutation(api.readingLists.reorder);
  const router = useRouter();
  const showToast = useToast();
  const t = useT();
  const [editing, setEditing] = useState(false);

  if (list === undefined) return <PageLoading width="standard" />;
  if (list === null) {
    return (
      <main className={`${pageStandard} ${pageY}`}>
        <NotFoundState title={t("Liste bulunamadı")} />
      </main>
    );
  }

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  async function handleShare() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast(t("Bağlantı kopyalandı."), "success");
    } catch {
      // panoya kopyalama desteklenmiyorsa sessizce geç
    }
  }

  return (
    <main className={`${pageStandard} ${pageY}`}>
      {editing && list.isOwner ? (
        <ReadingListForm
          initial={{ title: list.title, description: list.description ?? "", visibility: list.visibility }}
          submitLabel={t("Kaydet")}
          onCancel={() => setEditing(false)}
          onSubmit={async (values) => {
            await updateList({ listId, ...values });
            setEditing(false);
          }}
        />
      ) : (
        <header>
          <h1 className="font-display text-3xl">{list.title}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            <Link href={`/profile/${list.owner._id}`} className="link-draw hover:text-accent">
              {list.owner.username ? `@${list.owner.username}` : t("Yazar")}
            </Link>
            <span>{t("{n} kitap", { n: list.books.length })}</span>
            {list.visibility === "private" && (
              <span className="inline-flex items-center gap-1">
                <Lock aria-hidden="true" className="h-3.5 w-3.5" /> {t("Gizli")}
              </span>
            )}
          </p>
          {list.description && <p className="mt-4 max-w-2xl leading-relaxed text-foreground/80">{list.description}</p>}
          <div className={`${rowWrap} mt-5`}>
            {list.visibility === "public" && (
              <button type="button" onClick={() => void handleShare()} className={pillInactive}>
                <Share2 aria-hidden="true" /> {t("Paylaş")}
              </button>
            )}
            {list.isOwner && (
              <>
                <button type="button" onClick={() => setEditing(true)} className={`${buttonQuiet} ${buttonSmall}`}>
                  {t("Düzenle")}
                </button>
                <DeleteButton target={{ kind: "list", id: listId }} label={t("Sil")} onDeleted={() => router.push("/library")} />
              </>
            )}
          </div>
        </header>
      )}

      {list.books.length === 0 ? (
        <div className="mt-10">
          <EmptyState art="blank" compact title={t("Bu listede henüz kitap yok")}>
            {list.isOwner && <p className="text-sm text-muted">{t("Bir kitabın sayfasındaki “Listeye ekle” düğmesiyle kitap ekleyebilirsin.")}</p>}
          </EmptyState>
        </div>
      ) : (
        <ol data-stagger className={`${cardList} mt-8`}>
          {list.books.map((book, i) => (
            <li key={book._id} className={`${card} lift flex items-center gap-4`}>
              <Link href={`/book/${book._id}`} className="group flex min-w-0 flex-1 items-center gap-4">
                <AdultBlur adult={book.adult}>
                  <BookCover storageId={book.coverStorageId} title={book.title} kind={book.kind} genre={book.genre} className="h-24 w-16 shrink-0" />
                </AdultBlur>
                <span className="min-w-0">
                  <span className="block truncate font-medium group-hover:text-accent">{book.title}</span>
                  <ContentBadges adult={book.adult} smut={book.smut} />
                  {book.description && !book.adult && (
                    <span className="mt-1 line-clamp-2 block text-sm text-muted">{book.description}</span>
                  )}
                </span>
              </Link>
              {list.isOwner && (
                <div className="flex shrink-0 items-center">
                  <button
                    type="button"
                    disabled={i === 0}
                    aria-label={t("Yukarı taşı: {title}", { title: book.title })}
                    onClick={() => void run(() => reorder({ listId, bookId: book._id, direction: "up" }))}
                    className={iconButton}
                  >
                    <ChevronUp aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={i === list.books.length - 1}
                    aria-label={t("Aşağı taşı: {title}", { title: book.title })}
                    onClick={() => void run(() => reorder({ listId, bookId: book._id, direction: "down" }))}
                    className={iconButton}
                  >
                    <ChevronDown aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={t("Listeden çıkar: {title}", { title: book.title })}
                    onClick={() => void run(() => removeBook({ listId, bookId: book._id }))}
                    className={iconButton}
                  >
                    <X aria-hidden="true" />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </main>
  );
}
