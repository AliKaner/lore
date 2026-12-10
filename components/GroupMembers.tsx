"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { errorText } from "@/components/entity/shared";
import { useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import { useNow } from "@/lib/useNow";
import { buttonDangerSolid, buttonPrimary, buttonQuiet, buttonSmall, inputBase } from "@/lib/ui";

const DAY = 24 * 60 * 60 * 1000;

export type Group = NonNullable<FunctionReturnType<typeof api.groups.get>>;

// Who sits in a reading group. The owner also sees the invitations still
// open, can call them back, take members out and invite more people; any
// other member can leave, after a confirmation.
export default function GroupMembers({ group }: { group: Group }) {
  const { t } = useI18n();
  const router = useRouter();
  const me = useQuery(api.users.me);
  const removeMember = useMutation(api.groups.removeMember);
  const showToast = useToast();
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);

  async function take(userId: Id<"users">, then?: () => void) {
    setBusy(true);
    try {
      await removeMember({ groupId: group._id, userId });
      then?.();
    } catch (err) {
      showToast(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const full = group.members.length >= group.maxMembers;

  return (
    <section aria-label={t("Üyeler")}>
      <h2 className="mb-3 flex items-baseline justify-between gap-3 text-xs font-semibold uppercase tracking-[0.16em] text-muted">
        <span>{t("Üyeler")}</span>
        <span className="tabular-nums">{t("{n} / {max} kişi", { n: group.members.length, max: group.maxMembers })}</span>
      </h2>
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
        {group.members.map((member) => {
          const isMe = member.userId === me?._id;
          return (
            <li key={member.userId} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm sm:px-5">
              <span className="min-w-0 flex-1 truncate">
                {member.username ? `@${member.username}` : t("Silinmiş hesap")}
                {member.owner && <span className="ml-2 rounded-full bg-accent-soft/60 px-2 py-0.5 text-xs text-muted">{t("Sahibi")}</span>}
                {member.pending && (
                  <span className="ml-2 text-xs text-muted">
                    {t("davet bekliyor")}
                    {member.expiresAt !== null && now > 0 && <> · {t("{n} gün kaldı", { n: Math.max(1, Math.ceil((member.expiresAt - now) / DAY)) })}</>}
                  </span>
                )}
              </span>
              {group.isOwner && !member.owner && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void take(member.userId)}
                  className="shrink-0 text-xs text-muted transition-colors hover:text-red-700 disabled:opacity-50"
                >
                  {member.pending ? t("Daveti geri çek") : t("Çıkar")}
                </button>
              )}
              {!group.isOwner && isMe && !leaving && (
                <button type="button" onClick={() => setLeaving(true)} className="shrink-0 text-xs text-muted transition-colors hover:text-red-700">
                  {t("Gruptan ayrıl")}
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {leaving && me && (
        <div
          role="alertdialog"
          aria-label={t("Gruptan ayrıl")}
          className="menu-pop mt-3 flex flex-wrap items-center gap-x-3 gap-y-3 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
        >
          <span className="min-w-[12rem] flex-1">{t("Gruptan ayrılırsan bu gruba paylaştığın yazılar da gruptan kalkar.")}</span>
          <button
            type="button"
            disabled={busy}
            autoFocus
            onClick={() => void take(me._id, () => router.push("/groups"))}
            className={`${buttonDangerSolid} ${buttonSmall}`}
          >
            {t("Evet, ayrıl")}
          </button>
          <button type="button" disabled={busy} onClick={() => setLeaving(false)} className={`${buttonQuiet} ${buttonSmall}`}>
            {t("Vazgeç")}
          </button>
        </div>
      )}

      {group.isOwner &&
        (full ? (
          <p className="mt-4 text-sm text-muted">{t("Grup dolu. Yer açmak için birini çıkar ya da bir daveti geri çek.")}</p>
        ) : (
          <InviteForm groupId={group._id} />
        ))}
    </section>
  );
}

function InviteForm({ groupId }: { groupId: Id<"readingGroups"> }) {
  const { t } = useI18n();
  const invite = useMutation(api.groups.invite);
  const showToast = useToast();
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const name = username.trim().replace(/^@/u, "");
    if (!name) return;
    setBusy(true);
    try {
      await invite({ groupId, username: name });
      setUsername("");
      showToast(t("Davet gönderildi."), "success");
    } catch (err) {
      showToast(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="mt-4 flex items-center gap-2.5">
      <input
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        aria-label={t("Kullanıcı adı")}
        placeholder={t("Kullanıcı adıyla davet et")}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className={`${inputBase} h-10 min-w-0 flex-1 !py-0`}
      />
      <button type="submit" disabled={busy || !username.trim()} className={buttonPrimary}>
        {t("Davet et")}
      </button>
    </form>
  );
}
