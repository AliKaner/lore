"use client";

import type { ReactNode } from "react";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";

// A spelling suggestion as the writers see it: the words as they stand, struck
// through, and the spelling proposed in their place; the reader's word to the
// writer; and — while it waits — Accept (only for the one who may change the
// chapter's text) and Decline. `children` is the row's own footer. `onReveal`
// turns the old words into a button that shows them in the text.
export default function SuggestionRow({
  noteId,
  quote,
  suggestion,
  comment,
  canApply,
  resolved,
  outcome,
  onReveal,
  children,
}: {
  noteId: Id<"notes">;
  quote: string;
  suggestion: string;
  comment: string | null;
  canApply: boolean;
  resolved: boolean;
  outcome?: "accepted" | "declined";
  onReveal?: () => void;
  children?: ReactNode;
}) {
  const accept = useMutation(api.typos.accept);
  const decline = useMutation(api.typos.decline);
  const showToast = useToast();
  const { t } = useI18n();

  async function answer(run: () => Promise<unknown>) {
    try {
      await run();
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  const old = (
    <del className="text-muted decoration-red-700/70 decoration-2">{quote}</del>
  );

  return (
    <>
      <p className="border-l-2 border-caramel pl-2 text-sm italic">
        {onReveal ? (
          <button type="button" onClick={onReveal} className="text-left hover:text-foreground">
            {old}
          </button>
        ) : (
          old
        )}
        <span aria-hidden="true" className="mx-1.5 not-italic text-muted">
          →
        </span>
        <ins className="font-medium not-italic text-foreground no-underline">{suggestion}</ins>
      </p>
      {comment && <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed">{comment}</p>}
      {outcome && (
        <span className="mt-2 inline-block rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent">
          {outcome === "accepted" ? t("Kabul edildi") : t("Reddedildi")}
        </span>
      )}
      {!resolved && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
          {canApply ? (
            <button type="button" onClick={() => void answer(() => accept({ noteId }))} className="font-medium text-accent transition-colors hover:text-foreground">
              {t("Kabul et")}
            </button>
          ) : (
            <span className="text-muted">{t("Bu bölümün metnini yazarı değiştirebilir.")}</span>
          )}
          <button type="button" onClick={() => void answer(() => decline({ noteId }))} className="text-muted transition-colors hover:text-red-700">
            {t("Reddet")}
          </button>
        </div>
      )}
      {children}
    </>
  );
}
