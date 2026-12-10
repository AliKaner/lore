"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import Loading from "@/components/Loading";
import SignInPrompt from "@/components/SignInPrompt";
import BackupButton from "@/components/BackupButton";
import DeleteAccount from "@/components/DeleteAccount";
import RecoveryEmail from "@/components/RecoveryEmail";
import RecoveryCodes from "@/components/RecoveryCodes";
import { ThemeGrid } from "@/components/ThemePicker";
import PlusBadge from "@/components/PlusBadge";
import Link from "next/link";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { authErrorMessage } from "@/lib/authErrors";
import { useT } from "@/lib/i18n";
import { buttonPrimary, buttonSecondary, card, inputBase, pageNarrow, pageY, sectionGap } from "@/lib/ui";

const input = `${inputBase} mt-1.5`;

function ChangePassword() {
  const changePassword = useMutation(api.auth.changePassword);
  const showToast = useToast();
  const t = useT();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [signOutOthers, setSignOutOthers] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!current || !next) {
      setError(t("İki şifreyi de yaz."));
      return;
    }
    setBusy(true);
    try {
      const result = await changePassword({
        currentPassword: current,
        newPassword: next,
        signOutOtherSessions: signOutOthers,
      });
      if (result.success) {
        setCurrent("");
        setNext("");
        showToast(t("Şifren değişti."), "success");
      } else {
        const [message, vars] = authErrorMessage(result.userError);
        setError(
          result.userError.error === "INVALID_CREDENTIALS" ? t("Şu anki şifren yanlış.") : t(message, vars),
        );
      }
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="mt-5 rounded-2xl border border-border bg-surface p-5">
      {/* Lets password managers attach the new password to the account. */}
      <label className="block text-sm font-medium text-foreground">
        {t("Şu anki şifren")}
        <input
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
          className={input}
        />
      </label>
      <label className="mt-4 block text-sm font-medium text-foreground">
        {t("Yeni şifre")}
        <input
          type="password"
          autoComplete="new-password"
          value={next}
          onChange={(event) => setNext(event.target.value)}
          aria-describedby="new-password-hint"
          className={input}
        />
      </label>
      <p id="new-password-hint" className="mt-1.5 text-xs text-muted">
        {t("En az 10 karakter. Başka bir yerde kullanmadığın bir şifre seç.")}
      </p>
      <label className="mt-4 flex items-center gap-2.5 text-sm text-muted">
        <input
          type="checkbox"
          checked={signOutOthers}
          onChange={(event) => setSignOutOthers(event.target.checked)}
          className="h-4 w-4 accent-[var(--accent)]"
        />
        {t("Diğer cihazlardaki oturumları kapat")}
      </label>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      <button
        disabled={busy}
        className={`${buttonPrimary} mt-5 disabled:cursor-wait`}
      >
        {busy ? t("Değiştiriliyor…") : t("Şifreyi değiştir")}
      </button>
    </form>
  );
}

export default function AccountPage() {
  const me = useQuery(api.users.me);
  const plus = useQuery(api.plus.mine, {});
  const t = useT();

  if (me === undefined) {
    return (
      <main className={`${pageNarrow} ${pageY}`}>
        <Loading />
      </main>
    );
  }
  if (me === null) return <SignInPrompt title={t("Hesabını görmek için giriş yap")} />;

  return (
    <main className={`${pageNarrow} ${pageY}`}>
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sapphire">{t("Hesap")}</p>
      <h1 className="mt-2 font-display text-4xl leading-tight">{t("Hesap ve güvenlik")}</h1>
      {me?.username && (
        <p className="mt-2 flex flex-wrap items-center gap-2 text-muted">
          {t("Kullanıcı adın:")} <span className="font-medium text-foreground">@{me.username}</span>
          {plus?.isPlus && <PlusBadge compact />}
        </p>
      )}

      {/* Membership */}
      <section className={`${card} ${sectionGap}`}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 font-display text-2xl">
              {t("Plus üyeliği")}
              {plus?.isPlus && <PlusBadge />}
            </h2>
            <p className="mt-1 text-sm text-muted">
              {plus?.isPlus
                ? t("Plus üyesisin. Teşekkürler!")
                : t("Tüm temalar ve yazma sesleri, adının yanında Plus rozeti.")}
            </p>
          </div>
          <Link href="/membership" className={buttonSecondary}>
            {plus?.isPlus ? t("Üyeliğini gör") : t("Plus'ı keşfet")}
          </Link>
        </div>
      </section>

      {/* Colour theme */}
      <section className={sectionGap}>
        <h2 className="font-display text-2xl">{t("Renk teması")}</h2>
        <p className="mt-1 mb-4 text-sm text-muted">{t("Bütün sayfalarda ve yazma ekranında geçerli; hesabınla her cihaza gelir.")}</p>
        <ThemeGrid />
      </section>

      {/* Password */}
      <section className={sectionGap}>
        <h2 className="font-display text-2xl">{t("Şifre")}</h2>
        <p className="mt-1 text-sm text-muted">{t("Şifreni değiştirmek için önce şu ankini yaz.")}</p>
        <ChangePassword />
      </section>

      {/* Recovery e-mail */}
      <section className={sectionGap}>
        <h2 className="font-display text-2xl">{t("Kurtarma e-postası")}</h2>
        <RecoveryEmail />
      </section>

      {/* Recovery codes */}
      <section className={sectionGap}>
        <h2 className="font-display text-2xl">{t("Kurtarma kodları")}</h2>
        <RecoveryCodes />
      </section>

      {/* Backup */}
      <section className={sectionGap}>
        <h2 className="font-display text-2xl">{t("Yazılarının yedeği")}</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          {t("Bütün yazılarını, her biri ayrı bir Markdown dosyası olarak tek bir ZIP içinde indir. Notların ve taslakların da dahil; ne olursa olsun metnin sende kalır.")}
        </p>
        <div className="mt-4">
          <BackupButton />
        </div>
      </section>

      {/* Leaving */}
      {me?.username && (
        <section className={`${sectionGap} border-t border-border pt-10`}>
          <h2 className="font-display text-2xl">{t("Hesabı sil")}</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            {t("Hesabın ve yazdığın her şey kalıcı olarak silinir.")}
          </p>
          <DeleteAccount username={me.username} />
        </section>
      )}
    </main>
  );
}
