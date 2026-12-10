"use client";

import { useState } from "react";
import { MAX_DESCRIPTION, MAX_TITLE } from "@/convex/readingListLimits";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useT } from "@/lib/i18n";
import { buttonPrimary, buttonQuiet, buttonSmall, card, inputBase, pillActive, pillInactive, rowWrap } from "@/lib/ui";

export type ListValues = { title: string; description: string; visibility: "public" | "private" };

// A reading list's name, short description and who may open it; used to start
// a list and to edit one.
export default function ReadingListForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: ListValues;
  submitLabel: string;
  onSubmit: (values: ListValues) => Promise<void>;
  onCancel: () => void;
}) {
  const [values, setValues] = useState(initial);
  const [busy, setBusy] = useState(false);
  const showToast = useToast();
  const t = useT();

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await onSubmit(values);
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className={`${card} menu-pop flex flex-col gap-3`}>
      <input
        value={values.title}
        onChange={(event) => setValues({ ...values, title: event.target.value })}
        maxLength={MAX_TITLE}
        placeholder={t("Liste adı")}
        aria-label={t("Liste adı")}
        autoFocus
        className={inputBase}
      />
      <textarea
        value={values.description}
        onChange={(event) => setValues({ ...values, description: event.target.value })}
        maxLength={MAX_DESCRIPTION}
        rows={2}
        placeholder={t("Kısa bir açıklama (isteğe bağlı)")}
        aria-label={t("Kısa bir açıklama (isteğe bağlı)")}
        className={inputBase}
      />
      <div className={rowWrap}>
        {(["private", "public"] as const).map((visibility) => (
          <button
            key={visibility}
            type="button"
            aria-pressed={values.visibility === visibility}
            onClick={() => setValues({ ...values, visibility })}
            className={values.visibility === visibility ? pillActive : pillInactive}
          >
            {visibility === "public" ? t("Herkese açık") : t("Gizli")}
          </button>
        ))}
        <span className="text-xs text-muted">
          {values.visibility === "public" ? t("Bağlantıya sahip herkes açabilir.") : t("Yalnızca sen görürsün.")}
        </span>
      </div>
      <div className={rowWrap}>
        <button type="submit" disabled={busy || !values.title.trim()} className={`${buttonPrimary} ${buttonSmall}`}>
          {submitLabel}
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className={`${buttonQuiet} ${buttonSmall}`}>
          {t("Vazgeç")}
        </button>
      </div>
    </form>
  );
}
