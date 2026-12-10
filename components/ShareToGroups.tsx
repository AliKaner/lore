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
import { buttonLink, buttonPrimary, buttonQuiet, buttonSmall, iconButton, inputBase } from "@/lib/ui";

const NOTE_MAX = 200;

// The writer's way to put a writing in front of their reading groups. Only
// the writing's owner sees it (forBook answers null to everyone else).
export default function ShareToGroups({ bookId, className }: { bookId: Id<"books">; className: string }) {
  const [open, setOpen] = useState(false);
  const groups = useQuery(api.groups.forBook, { bookId });
  const { t } = useI18n();
  if (!groups) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        {t("Okuma gruplarıyla paylaş")}
      </button>
      {open && <Panel bookId={bookId} groups={groups} onClose={() => setOpen(false)} />}
    </>
  );
}

function Panel({
  bookId,
  groups,
  onClose,
}: {
  bookId: Id<"books">;
  groups: { groupId: Id<"readingGroups">; name: string; shared: boolean }[];
  onClose: () => void;
}) {
  const share = useMutation(api.groups.share);
  const unshare = useMutation(api.groups.unshare);
  const showToast = useToast();
  const { t } = useI18n();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<Id<"readingGroups"> | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function toggle(group: (typeof groups)[number]) {
    setBusy(group.groupId);
    try {
      if (group.shared) await unshare({ groupId: group.groupId, bookId });
      else await share({ groupId: group.groupId, bookId, note: note.trim() || undefined });
    } catch (err) {
      showToast(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-ink/30 px-4 pt-[10vh] backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={t("Okuma gruplarıyla paylaş")} className="menu-pop w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_30px_80px_-30px_rgba(15,25,57,0.6)]">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <h2 className="font-display text-2xl">{t("Okuma gruplarıyla paylaş")}</h2>
          <button type="button" onClick={onClose} aria-label={t("Kapat")} className={`${iconButton} -mr-2`}>
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
        <div className="px-5 py-5">
          <p className="text-sm leading-relaxed text-muted">
            {t("Paylaştığın grubun üyeleri bu yazının yayındaki bölümlerini (yazı gizli olsa da) okuyup yazım hatalarını bildirebilir. Taslaklarını göremez; paylaşımı istediğin zaman kaldırabilirsin.")}
          </p>
          {groups.length === 0 ? (
            <p className="mt-4 text-sm">
              {t("Henüz bir grubun yok.")}{" "}
              <Link href="/groups" className={buttonLink}>
                {t("Yeni grup kur")}
              </Link>
            </p>
          ) : (
            <>
              <label className="mt-4 block text-sm">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-muted">{t("Not (isteğe bağlı)")}</span>
                <input
                  value={note}
                  maxLength={NOTE_MAX}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t("ör. yazım hatalarına bak")}
                  className={inputBase}
                />
              </label>
              <ul className="mt-3 divide-y divide-border">
                {groups.map((group) => (
                  <li key={group.groupId} className="flex items-center gap-3 py-2.5 text-sm">
                    <span className="min-w-0 flex-1 truncate">{group.name}</span>
                    <button
                      type="button"
                      disabled={busy === group.groupId}
                      onClick={() => void toggle(group)}
                      className={`${group.shared ? buttonQuiet : buttonPrimary} ${buttonSmall}`}
                    >
                      {group.shared ? t("Paylaşımı kaldır") : t("Paylaş")}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
