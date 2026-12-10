"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { AdultBlur, ContentBadges } from "@/components/AdultGate";
import BookCover from "@/components/BookCover";
import Loading from "@/components/Loading";
import NotFoundState from "@/components/NotFoundState";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import { buttonPrimary, pageNarrow, pageY } from "@/lib/ui";

// The beta reader invitation: whose writing, and a button to come in.
export default function BetaInvitationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const invite = useQuery(api.beta.invitation, { token });
  const join = useMutation(api.beta.join);
  const router = useRouter();
  const showToast = useToast();
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);

  if (invite === undefined) {
    return (
      <main className={`${pageNarrow} ${pageY}`}>
        <Loading />
      </main>
    );
  }
  if (invite === null) {
    return (
      <main className={`${pageNarrow} ${pageY}`}>
        <NotFoundState title={t("Bu davet bağlantısı artık geçerli değil")} />
      </main>
    );
  }

  async function accept() {
    setBusy(true);
    try {
      const bookId = await join({ token });
      router.push(`/book/${bookId}`);
    } catch (err) {
      showToast(toastErrorMessage(err));
      setBusy(false);
    }
  }

  return (
    <main className={`${pageNarrow} ${pageY} flex flex-col items-center text-center`}>
      <AdultBlur adult={invite.adult} exempt={invite.mine}>
        <BookCover storageId={invite.coverStorageId ?? undefined} title={invite.title} kind={invite.kind} className="aspect-[2/3] w-36 rounded-md shadow-[0_24px_50px_-24px_rgba(15,25,57,0.6)]" />
      </AdultBlur>
      <p className="mt-8 text-xs font-semibold uppercase tracking-[0.16em] text-sapphire">{t("Beta okuma daveti")}</p>
      <h1 className="mt-2 flex flex-wrap items-center justify-center gap-2 font-display text-4xl leading-tight">
        {invite.title}
        <ContentBadges adult={invite.adult} smut={invite.smut} />
      </h1>
      <p className="mt-3 max-w-md text-muted">
        {t("@{name} bu yazıyı okurlara açmadan önce senin fikrini istiyor. Bölümleri okuyabilir, metinden bir yer seçip not bırakabilirsin; notlarını yalnızca yazarlar görür.", {
          name: invite.ownerName ?? "—",
        })}
      </p>
      <div className="mt-8">
        {!invite.signedIn ? (
          <Link href={`/sign-in?next=${encodeURIComponent(`/beta/${token}`)}`} className={buttonPrimary}>
            {t("Katılmak için giriş yap")}
          </Link>
        ) : invite.already ? (
          <Link href={`/book/${invite.bookId}`} className={buttonPrimary}>
            {t("Yazıya git")}
          </Link>
        ) : (
          <button type="button" disabled={busy} onClick={() => void accept()} className={buttonPrimary}>
            {busy ? t("Katılıyor…") : t("Beta okur olarak katıl")}
          </button>
        )}
      </div>
    </main>
  );
}
