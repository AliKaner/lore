"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { Flag } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { buttonPrimary, buttonSmall, inputBase, pillInactive } from "@/lib/ui";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useT } from "@/lib/i18n";

export default function ReportButton({
  targetType,
  targetId,
}: {
  targetType: "book" | "chapter" | "comment";
  targetId: string;
}) {
  const createReport = useMutation(api.reports.create);
  const showToast = useToast();
  const t = useT();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (reason.trim().length === 0) return;
    setSubmitting(true);
    try {
      await createReport({ targetType, targetId, reason: reason.trim() });
      setSent(true);
      showToast(t("Bildirildi"), "success");
      setOpen(false);
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (sent) {
    return <span className="text-sm text-muted">{t("Bildirildi")}</span>;
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className={pillInactive}>
        <Flag aria-hidden="true" className="h-3.5 w-3.5" /> {t("Bildir")}
      </button>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex min-w-0 max-w-full items-center gap-2.5">
      <input
        autoFocus
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        placeholder={t("Neden bildiriyorsun?")}
        className={`${inputBase} !w-56 min-w-0 flex-1 !py-1.5`}
      />
      <button disabled={submitting} className={`${buttonPrimary} ${buttonSmall}`}>
        {submitting ? t("Gönderiliyor…") : t("Gönder")}
      </button>
    </form>
  );
}
