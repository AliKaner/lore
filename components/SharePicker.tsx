"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { errorText } from "@/components/entity/shared";
import { useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import { useWritingKinds } from "@/lib/localized";
import { buttonLink, buttonPrimary, buttonSmall, iconButton, inputBase } from "@/lib/ui";

const NOTE_MAX = 200;

// Picks one of the viewer's own writings, not yet in the group, to share
// with it, with an optional note for the readers.
export default function SharePicker({
  groupId,
  sharedBookIds,
  onClose,
}: {
  groupId: Id<"readingGroups">;
  sharedBookIds: Id<"books">[];
  onClose: () => void;
}) {
  const books = useQuery(api.books.myDesk);
  const share = useMutation(api.groups.share);
  const showToast = useToast();
  const { t } = useI18n();
  const kinds = useWritingKinds();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<Id<"books"> | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const choices = books?.filter((book) => !sharedBookIds.includes(book._id));

  async function pick(bookId: Id<"books">) {
    setBusy(bookId);
    try {
      await share({ groupId, bookId, note: note.trim() || undefined });
      onClose();
    } catch (err) {
      showToast(errorText(err));
      setBusy(null);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-ink/30 px-4 pt-[10vh] backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={t("Bir yazı paylaş")} className="menu-pop w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_30px_80px_-30px_rgba(15,25,57,0.6)]">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <h2 className="font-display text-2xl">{t("Bir yazı paylaş")}</h2>
          <button type="button" onClick={onClose} aria-label={t("Kapat")} className={`${iconButton} -mr-2`}>
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
        <div className="px-5 py-5">
          <label className="block text-sm">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-muted">{t("Not (isteğe bağlı)")}</span>
            <input value={note} maxLength={NOTE_MAX} onChange={(e) => setNote(e.target.value)} placeholder={t("ör. yazım hatalarına bak")} className={inputBase} />
          </label>
          {choices === undefined ? null : choices.length === 0 ? (
            <p className="mt-4 text-sm text-muted">
              {t("Paylaşacak başka yazın yok.")}{" "}
              <Link href="/new" className={buttonLink}>
                {t("Yeni bir yazı başlat")}
              </Link>
            </p>
          ) : (
            <ul className="mt-3 max-h-[40vh] divide-y divide-border overflow-y-auto">
              {choices.map((book) => (
                <li key={book._id} className="flex items-center gap-3 py-2.5 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{book.title}</span>
                    <span className="block text-xs text-muted">{kinds[book.kind ?? "book"].label}</span>
                  </span>
                  <button type="button" disabled={busy !== null} onClick={() => void pick(book._id)} className={`${buttonPrimary} ${buttonSmall}`}>
                    {t("Paylaş")}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
