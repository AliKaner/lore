"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { BriefcaseBusiness, CheckCircle2, GraduationCap, HandHelping, MessageSquareText, Plus, Trash2, UsersRound } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";

const ENTRY_KINDS = ["work", "meeting", "said", "done", "help", "learning"] as const;
type EntryKind = (typeof ENTRY_KINDS)[number];

const KIND_ICON = {
  work: BriefcaseBusiness,
  meeting: UsersRound,
  said: MessageSquareText,
  done: CheckCircle2,
  help: HandHelping,
  learning: GraduationCap,
} satisfies Record<EntryKind, typeof BriefcaseBusiness>;

const today = () => {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
};

export default function WorkDiaryPanel({ bookId }: { bookId: Id<"books"> }) {
  const { t } = useI18n();
  const showToast = useToast();
  const entries = useQuery(api.workLog.list, { bookId });
  const create = useMutation(api.workLog.create);
  const remove = useMutation(api.workLog.remove);
  const [day, setDay] = useState(today);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [kind, setKind] = useState<EntryKind>("work");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);

  const days = useMemo(() => Array.from(new Set((entries ?? []).map((entry) => entry.day))), [entries]);
  const visibleEntries = selectedDay ? (entries ?? []).filter((entry) => entry.day === selectedDay) : entries ?? [];

  async function addEntry() {
    if ((!title.trim() && !body.trim()) || saving) return;
    setSaving(true);
    try {
      await create({ bookId, day, kind, title, body });
      setTitle("");
      setBody("");
      setSelectedDay(day);
    } catch (error) {
      showToast(toastErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function deleteEntry(entryId: Id<"workLogEntries">) {
    try {
      await remove({ entryId });
    } catch (error) {
      showToast(toastErrorMessage(error));
    }
  }

  return (
    <section className="rounded-2xl border border-border bg-surface/75 p-5 shadow-sm" aria-label={t("İş günlüğü")}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-caramel">{t("İş günlüğü")}</p>
          <h2 className="mt-1 font-display text-2xl">{t("Günü hızlıca kaydet")}</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">
            {t("Yaptığın işleri, toplantıları, sana denilenleri, tamamlananları, yardımları ve öğrendiklerini tarih tarih burada tut.")}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted">
          <span className="inline-flex h-2 w-2 rounded-full bg-caramel" />
          {t("Yalnızca sen görürsün")}
        </div>
      </div>

      <div className="mt-5 grid gap-3 rounded-xl border border-border/80 bg-background/60 p-3">
        <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
          <label className="text-sm font-medium">
            {t("Tarih")}
            <input type="date" value={day} onChange={(event) => setDay(event.target.value)} className="mt-1 h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm" />
          </label>
          <label className="text-sm font-medium">
            {t("Başlık")}
            <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t("Örn. Ürün toplantısı") } className="mt-1 h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:border-accent" />
          </label>
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          {ENTRY_KINDS.map((entryKind) => {
            const Icon = KIND_ICON[entryKind];
            return (
              <button
                key={entryKind}
                type="button"
                onClick={() => setKind(entryKind)}
                className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors ${kind === entryKind ? "border-accent bg-accent-soft/60 text-foreground" : "border-border text-muted hover:border-accent/60 hover:text-foreground"}`}
              >
                <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
                {t(entryKind === "work" ? "Yapılan iş" : entryKind === "meeting" ? "Toplantı" : entryKind === "said" ? "Bana denilen" : entryKind === "done" ? "Tamamlanan" : entryKind === "help" ? "Yardım" : "Öğrenim")}
              </button>
            );
          })}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <textarea value={body} onChange={(event) => setBody(event.target.value)} placeholder={t("Kısa özeti buraya yaz…")} rows={3} className="min-h-20 flex-1 resize-y rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-accent" />
          <button type="button" onClick={() => void addEntry()} disabled={saving || (!title.trim() && !body.trim())} className="inline-flex min-h-20 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-accent-contrast transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-45 sm:w-36">
            <Plus aria-hidden="true" className="h-4 w-4" />
            {saving ? t("Ekleniyor…") : t("Kaydı ekle")}
          </button>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setSelectedDay(null)} className={`rounded-full px-3 py-1.5 text-xs ${selectedDay === null ? "bg-foreground text-background" : "bg-accent-soft text-muted hover:text-foreground"}`}>
          {t("Tümü")}
        </button>
        {days.map((entryDay) => (
          <button key={entryDay} type="button" onClick={() => setSelectedDay(entryDay)} className={`rounded-full px-3 py-1.5 text-xs tabular-nums ${selectedDay === entryDay ? "bg-foreground text-background" : "bg-accent-soft text-muted hover:text-foreground"}`}>
            {entryDay}
          </button>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        {entries === undefined ? <p className="text-sm text-muted">{t("Kayıtlar yükleniyor…")}</p> : visibleEntries.length === 0 ? <p className="rounded-xl border border-dashed border-border p-5 text-sm text-muted">{t("Henüz iş günlüğü kaydı yok. İlk notunu ekle.")}</p> : visibleEntries.map((entry) => {
          const Icon = KIND_ICON[entry.kind];
          return (
            <article key={entry._id} className="rounded-xl border border-border/80 bg-background/45 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="mt-0.5 rounded-lg bg-accent-soft p-2 text-accent"><Icon aria-hidden="true" className="h-4 w-4" /></span>
                  <div className="min-w-0">
                    <p className="text-xs tabular-nums text-muted">{entry.day}</p>
                    <h3 className="mt-0.5 font-medium">{entry.title}</h3>
                  </div>
                </div>
                <button type="button" onClick={() => void deleteEntry(entry._id)} title={t("Kaydı sil")} aria-label={t("Kaydı sil")} className="rounded-full p-2 text-muted transition-colors hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/30 dark:hover:text-red-300">
                  <Trash2 aria-hidden="true" className="h-4 w-4" />
                </button>
              </div>
              {entry.body && <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-muted">{entry.body}</p>}
            </article>
          );
        })}
      </div>
    </section>
  );
}
