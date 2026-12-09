"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import Loading from "@/components/Loading";
import SignInPrompt from "@/components/SignInPrompt";
import { BadgeShelf, ChallengeCard } from "@/components/Badges";
import { useI18n } from "@/lib/i18n";
import { pageWide, pageY } from "@/lib/ui";

// Your badges and this month's challenge, in one place.
export default function BadgesPage() {
  const me = useQuery(api.users.me);
  const { t } = useI18n();
  if (me === undefined) {
    return (
      <main className={`${pageWide} ${pageY}`}>
        <Loading />
      </main>
    );
  }
  if (me === null) return <SignInPrompt />;
  return (
    <main className={`${pageWide} ${pageY}`}>
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sapphire">{t("Yazılarım")}</p>
      <h1 className="mt-2 font-display text-5xl tracking-tight">{t("Rozetlerin")}</h1>
      <p className="mt-3 max-w-xl text-muted">{t("Yazdıkça, okundukça ve evrenini kurdukça kazanırsın. Kazandıkların profilinde görünür.")}</p>
      {/* The shelf takes the width; the month's challenge sits beside it (above it on a narrow screen). */}
      <div className="mt-10 grid gap-x-10 gap-y-6 sm:mt-12 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
        <div className="min-w-0">
          <BadgeShelf userId={me._id} />
        </div>
        <aside className="order-first xl:sticky xl:top-6 xl:order-none [&>section]:mt-0">
          <ChallengeCard showLink={false} />
        </aside>
      </div>
    </main>
  );
}
