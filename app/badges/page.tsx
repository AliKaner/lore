"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import Loading from "@/components/Loading";
import SignInPrompt from "@/components/SignInPrompt";
import { BadgeShelf, ChallengeCard } from "@/components/Badges";
import { useI18n } from "@/lib/i18n";

// Your badges and this month's challenge, in one place.
export default function BadgesPage() {
  const me = useQuery(api.users.me);
  const { t } = useI18n();
  if (me === undefined) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10">
        <Loading />
      </main>
    );
  }
  if (me === null) return <SignInPrompt />;
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:py-14">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sapphire">{t("Yazılarım")}</p>
      <h1 className="mt-2 font-display text-5xl tracking-tight">{t("Rozetlerin")}</h1>
      <p className="mt-3 max-w-xl text-muted">{t("Yazdıkça, okundukça ve evrenini kurdukça kazanırsın. Kazandıkların profilinde görünür.")}</p>
      <ChallengeCard showLink={false} />
      <div className="mt-10">
        <BadgeShelf userId={me._id} />
      </div>
    </main>
  );
}
