"use client";

import { useMutation } from "convex/react";
import { Clock } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useT } from "@/lib/i18n";

export type ProjectEvent = {
  _id: Id<"events">;
  title: string;
  year: number | null;
  dateLabel: string | null;
  description: string | null;
};

const field = "w-full border-b border-border/70 bg-transparent py-1.5 text-[15px] outline-none transition-colors placeholder:text-muted/45 hover:border-border-hover focus:border-accent read-only:border-transparent";

// A timeline event written down in a project: its name, when it happened and
// what happened. It is the same event the world's timeline lists, so each
// field is saved as soon as you leave it.
export default function ProjectEventForm({ event, canEdit }: { event: ProjectEvent; canEdit: boolean }) {
  const t = useT();
  const showToast = useToast();
  const update = useMutation(api.events.update);

  function save(patch: { title?: string; year?: number | null; dateLabel?: string; description?: string }) {
    update({ eventId: event._id, ...patch }).catch((err) => showToast(toastErrorMessage(err)));
  }

  // Inputs start from the saved value and are rebuilt when it changes elsewhere
  // (a rename in the folders column).
  return (
    <div className="mx-auto max-w-3xl">
      <p className="inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-caramel">
        <span aria-hidden="true" className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-accent-soft text-accent">
          <Clock className="h-3 w-3" />
        </span>
        {t("Olay")}
      </p>
      <input
        key={`title-${event.title}`}
        defaultValue={event.title}
        readOnly={!canEdit}
        maxLength={160}
        aria-label={t("Olayın adı")}
        placeholder={t("Ne oldu? (Kuzey Limanı yandı)")}
        onBlur={(e) => {
          const next = e.currentTarget.value.trim();
          if (canEdit && next && next !== event.title) save({ title: next });
          else e.currentTarget.value = event.title;
        }}
        className="mt-3 w-full bg-transparent font-display text-4xl leading-[1.05] tracking-tight outline-none placeholder:text-muted/40"
      />
      <div className="mt-10 grid gap-x-6 gap-y-5 sm:grid-cols-[8rem_1fr]">
        <label className="block">
          <span className="text-sm text-muted">{t("Yıl")}</span>
          <input
            key={`year-${event.year}`}
            type="number"
            step={1}
            defaultValue={event.year ?? ""}
            readOnly={!canEdit}
            onBlur={(e) => {
              const next = e.currentTarget.value.trim() === "" ? null : Number(e.currentTarget.value);
              if (canEdit && next !== event.year) save({ year: next });
            }}
            className={field}
          />
        </label>
        <label className="block">
          <span className="text-sm text-muted">{t("Tarih, kendi takviminde")}</span>
          <input
            key={`date-${event.dateLabel}`}
            defaultValue={event.dateLabel ?? ""}
            readOnly={!canEdit}
            maxLength={80}
            placeholder={t("Ay Takvimi 318, ilkbahar")}
            onBlur={(e) => {
              if (canEdit && e.currentTarget.value.trim() !== (event.dateLabel ?? "")) save({ dateLabel: e.currentTarget.value });
            }}
            className={field}
          />
        </label>
      </div>
      <label className="mt-6 block">
        <span className="text-sm text-muted">{t("Ne oldu, kısaca")}</span>
        <textarea
          key={`text-${event.description}`}
          defaultValue={event.description ?? ""}
          readOnly={!canEdit}
          rows={6}
          maxLength={4000}
          onBlur={(e) => {
            if (canEdit && e.currentTarget.value.trim() !== (event.description ?? "")) save({ description: e.currentTarget.value });
          }}
          className={`${field} resize-none [field-sizing:content] leading-relaxed`}
        />
      </label>
    </div>
  );
}
