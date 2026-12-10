"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { errorText } from "@/components/entity/shared";
import { useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import { useNow } from "@/lib/useNow";
import { buttonPrimary, buttonQuiet, buttonSmall } from "@/lib/ui";

const DAY = 24 * 60 * 60 * 1000;

// Reading groups whose owners asked the viewer to join. Nothing is shared
// with them until Accept; Decline sends the invitation away.
export default function GroupInvitations() {
  const { t } = useI18n();
  const invitations = useQuery(api.groups.invitations);
  const accept = useMutation(api.groups.accept);
  const decline = useMutation(api.groups.decline);
  const showToast = useToast();
  const now = useNow();
  const [busy, setBusy] = useState<Id<"readingGroups"> | null>(null);

  if (!invitations || invitations.length === 0) return null;

  async function answer(groupId: Id<"readingGroups">, run: typeof accept) {
    setBusy(groupId);
    try {
      await run({ groupId });
    } catch (err) {
      showToast(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label={t("Okuma grubu davetleri")} className="mb-10">
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-muted">{t("Okuma grubu davetleri")}</h2>
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
        {invitations.map((invite) => (
          <li key={invite.groupId} className="flex flex-wrap items-center gap-3 px-4 py-3.5 sm:px-5">
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-xl leading-snug">{invite.name}</p>
              <p className="text-xs text-muted">
                {t("@{name} seni davet etti", { name: invite.ownerName ?? "—" })}
                {now > 0 && <> · {t("{n} gün kaldı", { n: Math.max(1, Math.ceil((invite.expiresAt - now) / DAY)) })}</>}
              </p>
            </div>
            <button
              type="button"
              disabled={busy === invite.groupId}
              onClick={() => void answer(invite.groupId, decline)}
              className={`${buttonQuiet} ${buttonSmall}`}
            >
              {t("Reddet")}
            </button>
            <button
              type="button"
              disabled={busy === invite.groupId}
              onClick={() => void answer(invite.groupId, accept)}
              className={`${buttonPrimary} ${buttonSmall}`}
            >
              {t("Kabul et")}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
