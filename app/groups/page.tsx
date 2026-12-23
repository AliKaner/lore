"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { errorText } from "@/components/entity/shared";
import GroupInvitations from "@/components/GroupInvitations";
import SignInPrompt from "@/components/SignInPrompt";
import { Busy, ListSkeleton } from "@/components/Skeleton";
import { useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import { buttonPrimary, cardHover, groupGap, inputBase, pageStandard, pageY, pageTitle } from "@/lib/ui";

const NAME_MAX = 60;
const DESCRIPTION_MAX = 300;

export default function GroupsPage() {
  const { t } = useI18n();
  const me = useQuery(api.users.me);
  const groups = useQuery(api.groups.mine);

  return (
    <main className={`${pageStandard} ${pageY}`}>
      <h1 className={`${pageTitle}`}>{t("Okuma grupları")}</h1>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
        {t("Yazılarını bir grupla paylaş; üyeler okuyup yazım hatalarını bildirir. Bir grupta en fazla 12 kişi olur ve herkes yalnızca yayınlanmış bölümleri görür.")}
      </p>

      {me === undefined ? (
        <Busy label={t("Yükleniyor…")} className={groupGap}>
          <ListSkeleton rows={3} />
        </Busy>
      ) : me === null ? (
        <div className={groupGap}>
          <SignInPrompt title={t("Okuma gruplarını görmek için giriş yap")} />
        </div>
      ) : (
        <div className={groupGap}>
          <GroupInvitations />
          {groups === undefined ? (
            <Busy label={t("Gruplar yükleniyor…")}>
              <ListSkeleton rows={3} />
            </Busy>
          ) : (
            <section aria-label={t("Gruplarım")}>
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-muted">{t("Gruplarım")}</h2>
              {groups.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-border px-5 py-8 text-center text-sm text-muted">
                  {t("Henüz bir okuma grubun yok. Aşağıdan bir grup kur ya da sana gelen daveti kabul et.")}
                </p>
              ) : (
                <ul data-stagger className="grid gap-3 sm:grid-cols-2">
                  {groups.map((group) => (
                    <li key={group._id}>
                      <Link href={`/groups/${group._id}`} className={`${cardHover} block h-full`}>
                        <span className="flex items-start justify-between gap-3">
                          <span className="min-w-0 font-display text-xl leading-snug">{group.name}</span>
                          {group.isOwner && (
                            <span className="shrink-0 rounded-full bg-accent-soft/60 px-2 py-0.5 text-xs text-muted">{t("Sahibi")}</span>
                          )}
                        </span>
                        {group.description && <span className="mt-1 line-clamp-2 block text-sm text-muted">{group.description}</span>}
                        <span className="mt-3 block text-xs tabular-nums text-muted">
                          {t("{n} üye", { n: group.memberCount })} · {t("{n} paylaşılan yazı", { n: group.bookCount })}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
          <CreateGroup />
        </div>
      )}
    </main>
  );
}

function CreateGroup() {
  const { t } = useI18n();
  const router = useRouter();
  const create = useMutation(api.groups.create);
  const showToast = useToast();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const groupId = await create({ name: name.trim(), description: description.trim() || undefined });
      router.push(`/groups/${groupId}`);
    } catch (err) {
      showToast(errorText(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="mt-10 rounded-2xl border border-border bg-surface p-5">
      <h2 className="mb-4 font-display text-2xl">{t("Yeni grup kur")}</h2>
      <label className="block text-sm">
        <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-muted">{t("Grubun adı")}</span>
        <input value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} placeholder={t("ör. Cumartesi okuma grubu")} className={inputBase} />
      </label>
      <label className="mt-4 block text-sm">
        <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-muted">{t("Açıklama (isteğe bağlı)")}</span>
        <textarea
          value={description}
          maxLength={DESCRIPTION_MAX}
          rows={2}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={t("Grup ne için bir araya geldi?")}
          className={inputBase}
        />
      </label>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy || !name.trim()} className={buttonPrimary}>
          {busy ? t("Kuruluyor…") : t("Grubu kur")}
        </button>
        {/* Why the button waits, instead of a silently pale button. */}
        {!name.trim() && <span className="text-xs text-muted">{t("Önce gruba bir ad ver.")}</span>}
      </div>
    </form>
  );
}
