"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import Select from "@/components/Select";

const STATUS: { id: "idea" | "writing" | "revise" | "done"; label: string }[] = [
  { id: "idea", label: "Fikir" },
  { id: "writing", label: "Yazılıyor" },
  { id: "revise", label: "Revizyon" },
  { id: "done", label: "Bitti" },
];

type PlanCardPreview = Doc<"planCards"> & {
  chapter: { _id: Id<"chapters">; title: string; words: number; status: "draft" | "published" } | null;
};

type Props = {
  book: Doc<"books">;
  chapterId?: Id<"chapters">;
  chapterTitle: string;
  draftChapterSummary: string;
  onDraftChapterSummaryChange: (value: string) => void;
  open: boolean;
  onClose: () => void;
};

function StepRow({ card, index }: { card: PlanCardPreview; index: number }) {
  const { t } = useI18n();
  const update = useMutation(api.planCards.update);
  const showToast = useToast();
  async function save(patch: { title?: string; synopsis?: string; status?: PlanCardPreview["status"] }) {
    try {
      await update({ cardId: card._id, ...patch });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  return (
    <li className="rounded-xl border border-border bg-background/60 p-3">
      <div className="flex items-start gap-2">
        <span className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[11px] font-semibold tabular-nums text-accent">{index + 1}</span>
        <div className="min-w-0 flex-1">
          <input
            defaultValue={card.title}
            onBlur={(event) => void save({ title: event.currentTarget.value })}
            className="w-full bg-transparent font-medium outline-none placeholder:text-muted/60"
            aria-label={t("Hikâye adımı başlığı")}
          />
          {card.chapter && <p className="mt-0.5 text-[11px] text-muted">{t("Bağlı bölüm")}: {card.chapter.title}</p>}
        </div>
        <Select
          data-size="sm"
          defaultValue={card.status}
          onChange={(event) => void save({ status: event.target.value as PlanCardPreview["status"] })}
          className="rounded-lg border border-border bg-surface px-1.5 py-1 text-[11px] text-muted outline-none"
          aria-label={t("Adım durumu")}
        >
          {STATUS.map((option) => <option key={option.id} value={option.id}>{t(option.label)}</option>)}
        </Select>
      </div>
      <textarea
        onBlur={(event) => void save({ synopsis: event.currentTarget.value })}
        rows={2}
        placeholder={t("Bu adımda ne değişiyor?")}
        className="mt-2 w-full resize-none bg-transparent pl-7 text-sm leading-relaxed text-muted outline-none placeholder:text-muted/50"
        aria-label={t("Hikâye adımı özeti")}
      />
    </li>
  );
}

export default function StoryOverview({
  book,
  chapterId,
  chapterTitle,
  draftChapterSummary,
  onDraftChapterSummaryChange,
  open,
  onClose,
}: Props) {
  const { t } = useI18n();
  const cards = useQuery(api.planCards.list, open ? { bookId: book._id } : "skip");
  const updateBook = useMutation(api.books.update);
  const updateCard = useMutation(api.planCards.update);
  const createCard = useMutation(api.planCards.create);
  const seedCards = useMutation(api.planCards.fromChapters);
  const showToast = useToast();
  const [description, setDescription] = useState(book.description ?? "");
  const [newTitle, setNewTitle] = useState("");
  const [newSynopsis, setNewSynopsis] = useState("");
  const [summary, setSummary] = useState(draftChapterSummary);
  const currentCard = cards?.find((card) => card.chapterId === chapterId);


  if (!open) return null;

  async function saveDescription() {
    if (description === (book.description ?? "")) return;
    try {
      await updateBook({ bookId: book._id, description: description.trim() || undefined });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  async function saveSummary() {
    const value = summary.trim();
    onDraftChapterSummaryChange(value);
    try {
      if (currentCard) {
        await updateCard({ cardId: currentCard._id, synopsis: value });
      } else if (chapterId && chapterTitle.trim()) {
        await createCard({ bookId: book._id, title: chapterTitle.trim(), synopsis: value, chapterId });
      }
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  async function addStep(event: FormEvent) {
    event.preventDefault();
    if (!newTitle.trim()) return;
    try {
      await createCard({ bookId: book._id, title: newTitle.trim(), synopsis: newSynopsis.trim() || undefined });
      setNewTitle("");
      setNewSynopsis("");
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  async function seed() {
    try {
      await seedCards({ bookId: book._id });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  return (
    <div data-scroll-lock className="fixed inset-0 z-[55] flex justify-end bg-ink/20 backdrop-blur-[2px]" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <aside className="h-full w-[min(27rem,calc(100vw-1rem))] overflow-y-auto border-l border-border bg-surface p-5 shadow-[-24px_0_60px_-35px_rgba(15,25,57,0.6)]" role="dialog" aria-label={t("Hikâye özeti ve adımları")}>
        <header className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">{t("Uzak perspektif")}</p>
            <h2 className="mt-1 font-display text-2xl">{t("Hikâye haritan")}</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted">{t("Yazarken metnin dışına çık, kitabın ne anlattığını ve sıradaki adımı hatırla.")}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t("Kapat")} className="text-xl text-muted hover:text-foreground">×</button>
        </header>

        <section className="mt-6 rounded-2xl border border-border bg-background/60 p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">{t("Kitabın özeti")}</p>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            onBlur={() => void saveDescription()}
            rows={5}
            placeholder={t("Bu kitap ne anlatıyor? Ana çatışma, duygu ve vaat…")}
            className="mt-3 w-full resize-y bg-transparent text-sm leading-relaxed outline-none placeholder:text-muted/55"
          />
          <p className="mt-2 text-[11px] text-muted">{t("Bu metin kitabın açıklaması olarak da kullanılır.")}</p>
        </section>

        <section className="mt-5 rounded-2xl border border-border bg-background/60 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">{t("Bu bölümün özeti")}</p>
              <p className="mt-1 text-sm font-medium">{chapterTitle || t("Yeni bölüm")}</p>
            </div>
            {chapterId && <span className="rounded-full bg-accent-soft px-2 py-1 text-[10px] font-medium text-accent">{currentCard ? t("Adıma bağlı") : t("Henüz haritada yok")}</span>}
          </div>
          <textarea
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            onBlur={() => void saveSummary()}
            rows={4}
            placeholder={t("Bu bölümde ne değişiyor, okur neyi hatırlamalı?")}
            className="mt-3 w-full resize-y bg-transparent text-sm leading-relaxed outline-none placeholder:text-muted/55"
          />
          {!chapterId && <p className="mt-2 text-[11px] text-muted">{t("Bölümü kaydedince bu özet hikâye haritasına bağlanır.")}</p>}
        </section>

        <section className="mt-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">{t("Hikâye adımları")}</p>
              <p className="mt-1 text-xs text-muted">{cards ? t("{n} adım", { n: cards.length }) : t("Yükleniyor…")}</p>
            </div>
            <button type="button" onClick={() => void seed()} className="text-xs font-medium text-accent hover:underline">{t("Bölümlerden çıkar")}</button>
          </div>
          {cards && cards.length > 0 && (
            <ol className="mt-3 space-y-2">
              {cards.map((card, index) => <StepRow key={card._id} card={card} index={index} />)}
            </ol>
          )}
          {cards && cards.length === 0 && <p className="mt-3 rounded-xl border border-dashed border-border px-3 py-4 text-sm text-muted">{t("İlk adımı ekleyerek kitabın iskeletini kur.")}</p>}
          <form onSubmit={(event) => void addStep(event)} className="mt-3 rounded-xl border border-dashed border-border p-3">
            <input value={newTitle} onChange={(event) => setNewTitle(event.target.value)} placeholder={t("Yeni hikâye adımı")} className="w-full bg-transparent text-sm font-medium outline-none placeholder:text-muted/55" />
            <textarea value={newSynopsis} onChange={(event) => setNewSynopsis(event.target.value)} rows={2} placeholder={t("Adımın kısa özeti…")} className="mt-2 w-full resize-none bg-transparent text-sm leading-relaxed text-muted outline-none placeholder:text-muted/55" />
            <button type="submit" className="mt-2 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-contrast hover:bg-accent-hover">{t("Adım ekle")}</button>
          </form>
        </section>
      </aside>
    </div>
  );
}
