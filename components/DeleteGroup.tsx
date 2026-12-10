"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { errorText } from "@/components/entity/shared";
import { useToast } from "@/components/Toaster";
import { useT } from "@/lib/i18n";
import { buttonDangerSolid, buttonQuiet, buttonSmall } from "@/lib/ui";

// The group owner's way out: deleting the group for everyone takes two
// clicks, the first only asks.
export default function DeleteGroup({ groupId }: { groupId: Id<"readingGroups"> }) {
  const t = useT();
  const router = useRouter();
  const remove = useMutation(api.groups.remove);
  const showToast = useToast();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      await remove({ groupId });
      router.push("/groups");
    } catch (err) {
      showToast(errorText(err));
      setBusy(false);
    }
  }

  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className="link-draw text-sm text-muted hover:text-red-700">
        {t("Grubu sil")}
      </button>
    );
  }

  return (
    <div
      role="alertdialog"
      aria-label={t("Grubu sil")}
      className="menu-pop flex flex-wrap items-center gap-x-3 gap-y-3 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
    >
      <span className="min-w-[12rem] flex-1">{t("Grup herkes için silinecek; paylaşımlar kalkar ama yazıların silinmez.")} {t("Geri alınamaz.")}</span>
      <button type="button" disabled={busy} autoFocus onClick={() => void confirm()} className={`${buttonDangerSolid} ${buttonSmall}`}>
        {busy ? t("Siliniyor…") : t("Evet, grubu sil")}
      </button>
      <button type="button" disabled={busy} onClick={() => setAsking(false)} className={`${buttonQuiet} ${buttonSmall}`}>
        {t("Vazgeç")}
      </button>
    </div>
  );
}
