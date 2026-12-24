"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import type { BookStatus, Genre } from "@/convex/writingKinds";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { pillActive, pillInactive } from "@/lib/ui";
import { useT } from "@/lib/i18n";
import { useKindConfig } from "@/lib/localized";
import { GENRE_LABELS, GENRE_ORDER } from "@/lib/genres";
import WorldPicker from "@/components/WorldPicker";
import Select from "@/components/Select";

const MAX_TAGS = 8;

function TagEditor({ bookId }: { bookId: Doc<"books">["_id"] }) {
  const tags = useQuery(api.bookTags.forBook, { bookId });
  const setTags = useMutation(api.bookTags.set);
  const showToast = useToast();
  const t = useT();
  const [draft, setDraft] = useState("");

  async function addTag(event: React.FormEvent) {
    event.preventDefault();
    const next = draft.trim();
    if (!next || !tags) return;
    setDraft("");
    try {
      await setTags({ bookId, tags: [...tags, next] });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  async function removeTag(tag: string) {
    if (!tags) return;
    try {
      await setTags({ bookId, tags: tags.filter((existing) => existing !== tag) });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {(tags ?? []).map((tag) => (
        <span key={tag} className={`${pillInactive} gap-1`}>
          {tag}
          <button type="button" onClick={() => void removeTag(tag)} aria-label={t("Etiketi kaldır")} className="text-muted hover:text-foreground">
            <X aria-hidden="true" className="h-3 w-3" />
          </button>
        </span>
      ))}
      {(tags ?? []).length < MAX_TAGS && (
        <form onSubmit={addTag}>
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={t("+ Etiket ekle")}
            aria-label={t("Etiket ekle")}
            maxLength={24}
            className="h-8 w-28 rounded-lg border border-dashed border-border bg-transparent px-3 text-sm outline-none focus:border-accent"
          />
        </form>
      )}
    </div>
  );
}

export default function BookTitleEditor({ book }: { book: Doc<"books"> }) {
  const untitled = useKindConfig(book).untitled;
  const t = useT();
  const updateBook = useMutation(api.books.update);
  const showToast = useToast();
  const [title, setTitle] = useState(book.title);
  const [description, setDescription] = useState(book.description ?? "");

  async function saveTitle() {
    const trimmed = title.trim() || untitled;
    setTitle(trimmed);
    if (trimmed === book.title) return;
    try {
      await updateBook({ bookId: book._id, title: trimmed });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  async function saveDescription() {
    if (description === (book.description ?? "")) return;
    try {
      await updateBook({ bookId: book._id, description: description || undefined });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  async function changeGenre(next: string) {
    try {
      await updateBook({ bookId: book._id, genre: next === "" ? null : (next as Genre) });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  async function setFlags(flags: { adult?: boolean; smut?: boolean }) {
    try {
      await updateBook({ bookId: book._id, ...flags });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }
  async function setStatus(status: BookStatus) {
    try {
      await updateBook({ bookId: book._id, status });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }
  async function toggleVisibility() {
    const next = book.visibility === "public" ? "private" : "public";
    try {
      await updateBook({ bookId: book._id, visibility: next });
      showToast(next === "public" ? t("Herkese açıldı.") : t("Gizli yapıldı."), "success");
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  return (
    <div className="mb-6 flex flex-col gap-2">
      <input
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        onBlur={() => void saveTitle()}
        placeholder={untitled}
        className="title-input w-full border-none bg-transparent p-0 text-2xl font-semibold focus:outline-none"
      />
      <textarea
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        onBlur={() => void saveDescription()}
        placeholder={t("Kısa bir açıklama ekle (opsiyonel)…")}
        rows={2}
        className="w-full resize-none border-none bg-transparent p-0 text-sm text-muted focus:outline-none"
      />
      <WorldPicker bookId={book._id} />
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => void toggleVisibility()} className={pillInactive}>
          {book.visibility === "public" ? t("Herkese açık") : t("Gizli — herkese aç")}
        </button>
        {(book.kind ?? "book") === "book" || book.kind === "story" ? (
          <Select
            data-size="sm"
            value={book.genre ?? ""}
            onChange={(event) => void changeGenre(event.target.value)}
            aria-label={t("Tür")}
            className={`${pillInactive} cursor-pointer pr-1.5`}
          >
            <option value="">{t("Tür yok")}</option>
            {GENRE_ORDER.map((genre) => (
              <option key={genre} value={genre}>
                {t(GENRE_LABELS[genre])}
              </option>
            ))}
          </Select>
        ) : null}
        <button
          type="button"
          aria-pressed={book.adult === true}
          onClick={() => void setFlags({ adult: !book.adult, ...(book.adult ? { smut: false } : {}) })}
          className={book.adult ? pillActive : pillInactive}
        >
          +18
        </button>
        <button
          type="button"
          aria-pressed={book.smut === true}
          onClick={() => void setFlags({ smut: !book.smut })}
          className={book.smut ? pillActive : pillInactive}
          title={t("Açık cinsel içerik; +18 de otomatik işaretlenir.")}
        >
          Smut
        </button>
        <button
          type="button"
          aria-pressed={book.status === "complete"}
          onClick={() => void setStatus(book.status === "complete" ? "ongoing" : "complete")}
          className={book.status === "complete" ? pillActive : pillInactive}
          title={t("Yazıyı bitirdiysen işaretle; Keşfet'te Tamamlananlar arasında görünür.")}
        >
          {t("Tamamlandı")}
        </button>
      </div>
      <TagEditor bookId={book._id} />
    </div>
  );
}
