"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import {
  BriefcaseBusiness,
  CheckCircle2,
  Circle,
  GraduationCap,
  HandHelping,
  ListChecks,
  MessageSquareQuote,
  MessageSquareText,
  Plus,
  Presentation,
  Trash2,
  UsersRound,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { WORK_LOG_KINDS, type WorkLogKind } from "@/convex/workLogKinds";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";

const KIND_ICON = {
  task: ListChecks,
  meeting: UsersRound,
  training: Presentation,
  feedback: MessageSquareQuote,
  work: BriefcaseBusiness,
  done: CheckCircle2,
  help: HandHelping,
  learning: GraduationCap,
  said: MessageSquareText,
} satisfies Record<WorkLogKind, typeof BriefcaseBusiness>;

// Labels and what the extra fields mean for each kind of entry.
const KIND_TEXT: Record<
  WorkLogKind,
  { label: string; title: string; body: string; people?: string; outcome?: string }
> = {
  task: { label: "Görev", title: "Ne yapılacak?", body: "Ayrıntı (isteğe bağlı)…" },
  meeting: {
    label: "Toplantı",
    title: "Toplantının konusu",
    body: "Neler konuşuldu? Kısa özet…",
    people: "Katılımcılar",
    outcome: "Kararlar ve sonraki adımlar",
  },
  training: {
    label: "Eğitim verdim",
    title: "Eğitimin konusu",
    body: "Neyi anlattın?",
    people: "Kime verdin?",
    outcome: "Çıktı: nasıl geçti, ne öğrendiler?",
  },
  feedback: {
    label: "Yorum / geri bildirim",
    title: "Kısaca ne söylendi?",
    body: "Söylenenin ayrıntısı…",
    people: "Kim söyledi?",
    outcome: "Ne yapacağım?",
  },
  work: { label: "Yapılan iş", title: "Ne yaptın?", body: "Kısa özet…" },
  done: { label: "Tamamlanan", title: "Ne tamamlandı?", body: "Kısa özet…" },
  help: { label: "Yardım", title: "Kime / kimden yardım?", body: "Ne konuda yardım edildi?", people: "Kim?" },
  learning: { label: "Öğrenim", title: "Ne öğrendin?", body: "Ayrıntı…" },
  said: { label: "Bana denilen", title: "Ne denildi?", body: "Ayrıntı…", people: "Kim söyledi?" },
};

const today = () => {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
};

type Entry = NonNullable<ReturnType<typeof useQuery<typeof api.workLog.list>>>[number];

function TaskRow({ entry, onToggle, onRemove }: { entry: Entry; onToggle: () => void; onRemove: () => void }) {
  const { t } = useI18n();
  return (
    <li className="group flex items-start gap-3 rounded-xl border border-border/80 bg-background/45 px-3 py-2.5">
      <button
        type="button"
        onClick={onToggle}
        role="checkbox"
        aria-checked={entry.done}
        aria-label={entry.done ? t("Yapılmadı olarak işaretle") : t("Yapıldı olarak işaretle")}
        className="mt-0.5 shrink-0 text-muted transition-colors hover:text-accent"
      >
        {entry.done ? <CheckCircle2 aria-hidden="true" className="h-5 w-5 text-accent" /> : <Circle aria-hidden="true" className="h-5 w-5" />}
      </button>
      <div className="min-w-0 flex-1">
        <p className={`text-sm ${entry.done ? "text-muted line-through" : "font-medium"}`}>{entry.title}</p>
        {entry.body && <p className="mt-0.5 whitespace-pre-wrap text-xs leading-5 text-muted">{entry.body}</p>}
        <p className="mt-0.5 text-[11px] tabular-nums text-muted/80">{entry.day}</p>
      </div>
      <button
        type="button"
        onClick={onRemove}
        title={t("Kaydı sil")}
        aria-label={t("Kaydı sil")}
        className="rounded-full p-1.5 text-muted opacity-0 transition hover:text-red-700 focus:opacity-100 group-hover:opacity-100"
      >
        <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
      </button>
    </li>
  );
}

export default function WorkDiaryPanel({ bookId }: { bookId: Id<"books"> }) {
  const { t } = useI18n();
  const showToast = useToast();
  const entries = useQuery(api.workLog.list, { bookId });
  const create = useMutation(api.workLog.create);
  const remove = useMutation(api.workLog.remove);
  const setDone = useMutation(api.workLog.setDone);
  const [day, setDay] = useState(today);
  const [kind, setKind] = useState<WorkLogKind>("task");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [people, setPeople] = useState("");
  const [outcome, setOutcome] = useState("");
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<WorkLogKind | null>(null);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);

  const text = KIND_TEXT[kind];
  const all = useMemo(() => entries ?? [], [entries]);
  const openTasks = all.filter((entry) => entry.kind === "task" && !entry.done);
  const doneTasks = all.filter((entry) => entry.kind === "task" && entry.done);
  const timeline = all.filter(
    (entry) => entry.kind !== "task" && (filter === null || entry.kind === filter) && (selectedDay === null || entry.day === selectedDay),
  );
  const days = useMemo(() => Array.from(new Set(all.filter((entry) => entry.kind !== "task").map((entry) => entry.day))), [all]);
  const grouped = useMemo(() => {
    const map = new Map<string, Entry[]>();
    for (const entry of timeline) map.set(entry.day, [...(map.get(entry.day) ?? []), entry]);
    return Array.from(map.entries());
  }, [timeline]);

  async function guard(action: () => Promise<unknown>) {
    try {
      await action();
    } catch (error) {
      showToast(toastErrorMessage(error));
    }
  }

  async function addEntry() {
    if ((!title.trim() && !body.trim() && !outcome.trim()) || saving) return;
    setSaving(true);
    await guard(async () => {
      await create({
        bookId,
        day,
        kind,
        title,
        body,
        people: text.people ? people : undefined,
        outcome: text.outcome ? outcome : undefined,
      });
      setTitle("");
      setBody("");
      setPeople("");
      setOutcome("");
    });
    setSaving(false);
  }

  const input = "mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-accent";

  return (
    <section className="rounded-2xl border border-border bg-surface/75 p-5 shadow-sm" aria-label={t("İş günlüğü")}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-caramel">{t("İş günlüğü")}</p>
          <h2 className="mt-1 font-display text-2xl">{t("Günü hızlıca kaydet")}</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">
            {t("Görevlerini, toplantılarını, verdiğin eğitimleri ve aldığın yorumları tarih tarih burada tut.")}
          </p>
        </div>
        <span className="inline-flex items-center gap-2 text-xs text-muted">
          <span className="inline-flex h-2 w-2 rounded-full bg-caramel" />
          {t("Yalnızca sen görürsün")}
        </span>
      </div>

      <div className="mt-5 grid gap-3 rounded-xl border border-border/80 bg-background/60 p-3">
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("Kayıt türü")}>
          {WORK_LOG_KINDS.map((entryKind) => {
            const Icon = KIND_ICON[entryKind];
            return (
              <button
                key={entryKind}
                type="button"
                role="radio"
                aria-checked={kind === entryKind}
                onClick={() => setKind(entryKind)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition-colors ${
                  kind === entryKind ? "border-accent bg-accent-soft/60 text-foreground" : "border-border text-muted hover:border-accent/60 hover:text-foreground"
                }`}
              >
                <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                {t(KIND_TEXT[entryKind].label)}
              </button>
            );
          })}
        </div>
        <div className="grid gap-3 sm:grid-cols-[9rem_1fr]">
          <label className="text-xs font-medium text-muted">
            {t("Tarih")}
            <input type="date" value={day} onChange={(event) => setDay(event.target.value)} className={input} />
          </label>
          <label className="text-xs font-medium text-muted">
            {t(text.title)}
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && kind === "task") void addEntry();
              }}
              className={input}
            />
          </label>
        </div>
        {text.people && (
          <label className="text-xs font-medium text-muted">
            {t(text.people)}
            <input value={people} onChange={(event) => setPeople(event.target.value)} placeholder={t("İsimleri virgülle ayır")} className={input} />
          </label>
        )}
        <label className="text-xs font-medium text-muted">
          {t("Ayrıntı")}
          <textarea value={body} onChange={(event) => setBody(event.target.value)} placeholder={t(text.body)} rows={kind === "task" ? 2 : 3} className={`${input} resize-y`} />
        </label>
        {text.outcome && (
          <label className="text-xs font-medium text-muted">
            {t(text.outcome)}
            <textarea value={outcome} onChange={(event) => setOutcome(event.target.value)} rows={2} className={`${input} resize-y`} />
          </label>
        )}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => void addEntry()}
            disabled={saving || (!title.trim() && !body.trim() && !outcome.trim())}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-accent-contrast transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            {saving ? t("Ekleniyor…") : t("Kaydı ekle")}
          </button>
        </div>
      </div>

      {/* Tasks, as a to-do list. */}
      <div className="mt-6">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="font-display text-xl">{t("Görevler")}</h3>
          <span className="text-xs tabular-nums text-muted">
            {t("{done}/{total} tamamlandı", { done: doneTasks.length, total: openTasks.length + doneTasks.length })}
          </span>
        </div>
        {openTasks.length + doneTasks.length > 0 && (
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-accent-soft/60" aria-hidden="true">
            <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${(doneTasks.length / (openTasks.length + doneTasks.length)) * 100}%` }} />
          </div>
        )}
        <ul className="mt-3 space-y-2">
          {openTasks.length === 0 && <li className="rounded-xl border border-dashed border-border p-4 text-sm text-muted">{t("Açık görev yok. Yukarıdan “Görev” seçip ekle.")}</li>}
          {openTasks.map((entry) => (
            <TaskRow key={entry._id} entry={entry} onToggle={() => void guard(() => setDone({ entryId: entry._id, done: true }))} onRemove={() => void guard(() => remove({ entryId: entry._id }))} />
          ))}
        </ul>
        {doneTasks.length > 0 && (
          <>
            <button type="button" onClick={() => setShowDone((value) => !value)} aria-expanded={showDone} className="mt-3 text-xs text-muted underline decoration-dotted underline-offset-4 hover:text-foreground">
              {showDone ? t("Tamamlananları gizle") : t("Tamamlananları göster ({n})", { n: doneTasks.length })}
            </button>
            {showDone && (
              <ul className="mt-2 space-y-2">
                {doneTasks.map((entry) => (
                  <TaskRow key={entry._id} entry={entry} onToggle={() => void guard(() => setDone({ entryId: entry._id, done: false }))} onRemove={() => void guard(() => remove({ entryId: entry._id }))} />
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      {/* Everything else, day by day. */}
      <div className="mt-8">
        <h3 className="font-display text-xl">{t("Gün gün")}</h3>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => setFilter(null)} className={`rounded-full px-3 py-1 text-xs ${filter === null ? "bg-foreground text-background" : "bg-accent-soft text-muted hover:text-foreground"}`}>
            {t("Tümü")}
          </button>
          {WORK_LOG_KINDS.filter((entryKind) => entryKind !== "task").map((entryKind) => (
            <button key={entryKind} type="button" onClick={() => setFilter(filter === entryKind ? null : entryKind)} className={`rounded-full px-3 py-1 text-xs ${filter === entryKind ? "bg-foreground text-background" : "bg-accent-soft text-muted hover:text-foreground"}`}>
              {t(KIND_TEXT[entryKind].label)}
            </button>
          ))}
        </div>
        {days.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button type="button" onClick={() => setSelectedDay(null)} className={`rounded-full px-2.5 py-1 text-[11px] ${selectedDay === null ? "bg-foreground text-background" : "border border-border text-muted hover:text-foreground"}`}>
              {t("Tüm günler")}
            </button>
            {days.map((entryDay) => (
              <button key={entryDay} type="button" onClick={() => setSelectedDay(entryDay)} className={`rounded-full px-2.5 py-1 text-[11px] tabular-nums ${selectedDay === entryDay ? "bg-foreground text-background" : "border border-border text-muted hover:text-foreground"}`}>
                {entryDay}
              </button>
            ))}
          </div>
        )}
        <div className="mt-4 space-y-6">
          {entries === undefined ? (
            <p className="text-sm text-muted">{t("Kayıtlar yükleniyor…")}</p>
          ) : grouped.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-5 text-sm text-muted">{t("Henüz kayıt yok. İlk notunu ekle.")}</p>
          ) : (
            grouped.map(([entryDay, items]) => (
              <div key={entryDay}>
                <p className="mb-2 text-xs font-semibold tabular-nums tracking-wide text-muted">{entryDay}</p>
                <div className="space-y-3 border-l border-border pl-4">
                  {items.map((entry) => {
                    const Icon = KIND_ICON[entry.kind];
                    return (
                      <article key={entry._id} className="group rounded-xl border border-border/80 bg-background/45 p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-start gap-3">
                            <span className="mt-0.5 rounded-lg bg-accent-soft p-2 text-accent">
                              <Icon aria-hidden="true" className="h-4 w-4" />
                            </span>
                            <div className="min-w-0">
                              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{t(KIND_TEXT[entry.kind].label)}</p>
                              <h4 className="mt-0.5 font-medium">{entry.title}</h4>
                            </div>
                          </div>
                          <button type="button" onClick={() => void guard(() => remove({ entryId: entry._id }))} title={t("Kaydı sil")} aria-label={t("Kaydı sil")} className="rounded-full p-2 text-muted opacity-0 transition hover:text-red-700 focus:opacity-100 group-hover:opacity-100">
                            <Trash2 aria-hidden="true" className="h-4 w-4" />
                          </button>
                        </div>
                        {entry.people && (
                          <p className="mt-2 text-xs text-muted">
                            <span className="font-medium text-foreground/80">{t(KIND_TEXT[entry.kind].people ?? "Kişiler")}:</span> {entry.people}
                          </p>
                        )}
                        {entry.body && <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted">{entry.body}</p>}
                        {entry.outcome && (
                          <div className="mt-3 rounded-lg bg-accent-soft/40 px-3 py-2">
                            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">{t(KIND_TEXT[entry.kind].outcome ?? "Sonuç")}</p>
                            <p className="mt-0.5 whitespace-pre-wrap text-sm leading-6">{entry.outcome}</p>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
