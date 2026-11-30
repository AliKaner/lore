"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import BookCover from "@/components/BookCover";
import Loading from "@/components/Loading";
import NotFoundState from "@/components/NotFoundState";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";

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
      <main className="mx-auto max-w-xl px-4 py-14">
        <Loading />
      </main>
    );
  }
  if (invite === null) {
    return (
      <main className="mx-auto max-w-xl px-4 py-14">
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
    <main className="mx-auto flex max-w-xl flex-col items-center px-4 py-14 text-center">
      <BookCover storageId={invite.coverStorageId ?? undefined} title={invite.title} kind={invite.kind} className="aspect-[2/3] w-36 rounded-md shadow-[0_24px_50px_-24px_rgba(15,25,57,0.6)]" />
      <p className="mt-8 text-xs font-semibold uppercase tracking-[0.16em] text-sapphire">{t("Beta okuma daveti")}</p>
      <h1 className="mt-2 font-display text-4xl leading-tight">{invite.title}</h1>
      <p className="mt-3 max-w-md text-muted">
        {t("@{name} bu yazıyı okurlara açmadan önce senin fikrini istiyor. Bölümleri okuyabilir, metinden bir yer seçip not bırakabilirsin; notlarını yalnızca yazarlar görür.", {
          name: invite.ownerName ?? "—",
        })}
      </p>
      <div className="mt-8">
        {!invite.signedIn ? (
          <Link href={`/sign-in?next=${encodeURIComponent(`/beta/${token}`)}`} className="rounded-full bg-accent px-6 py-2.5 text-sm font-medium text-accent-contrast hover:bg-accent-hover">
            {t("Katılmak için giriş yap")}
          </Link>
        ) : invite.already ? (
          <Link href={`/book/${invite.bookId}`} className="rounded-full bg-accent px-6 py-2.5 text-sm font-medium text-accent-contrast hover:bg-accent-hover">
            {t("Yazıya git")}
          </Link>
        ) : (
          <button type="button" disabled={busy} onClick={() => void accept()} className="rounded-full bg-accent px-6 py-2.5 text-sm font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50">
            {busy ? t("Katılıyor…") : t("Beta okur olarak katıl")}
          </button>
        )}
      </div>
    </main>
  );
}
