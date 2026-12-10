"use client";

import { use } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import DeleteGroup from "@/components/DeleteGroup";
import GroupBooks from "@/components/GroupBooks";
import GroupMembers from "@/components/GroupMembers";
import NotFoundState from "@/components/NotFoundState";
import SignInPrompt from "@/components/SignInPrompt";
import { Busy, ListSkeleton } from "@/components/Skeleton";
import { useI18n } from "@/lib/i18n";
import { buttonLink, pageStandard, pageY, sectionGap } from "@/lib/ui";

export default function GroupPage({ params }: { params: Promise<{ groupId: Id<"readingGroups"> }> }) {
  const { groupId } = use(params);
  const { t } = useI18n();
  const me = useQuery(api.users.me);
  const group = useQuery(api.groups.get, me ? { groupId } : "skip");

  return (
    <main className={`${pageStandard} ${pageY}`}>
      {me === undefined || (me && group === undefined) ? (
        <Busy label={t("Yükleniyor…")}>
          <ListSkeleton rows={4} />
        </Busy>
      ) : me === null ? (
        <SignInPrompt title={t("Okuma gruplarını görmek için giriş yap")} />
      ) : group === null ? (
        <NotFoundState title={t("Bu grup bulunamadı")} backHref="/groups" backLabel={t("Okuma gruplarına dön")} />
      ) : (
        group && (
          <>
            <Link href="/groups" className={buttonLink}>
              {t("Okuma grupları")}
            </Link>
            <h1 className="mt-4 font-display text-4xl leading-tight">{group.name}</h1>
            {group.description && <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">{group.description}</p>}
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
              {t("Üyeler paylaştığın yazıların yalnızca yayınlanmış bölümlerini okur; taslakların gizli kalır. Paylaşımı istediğin zaman kaldırabilirsin.")}
            </p>
            <div className={sectionGap}>
              <GroupBooks group={group} />
            </div>
            <div className={sectionGap}>
              <GroupMembers group={group} />
            </div>
            {group.isOwner && (
              <div className={sectionGap}>
                <DeleteGroup groupId={group._id} />
              </div>
            )}
          </>
        )
      )}
    </main>
  );
}
