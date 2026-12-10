"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { useAction } from "convex/react";
import { api } from "@/convex/_generated/api";
import AuthShell from "@/components/AuthShell";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useUserErrorText } from "@/components/useUserErrorText";
import { useT } from "@/lib/i18n";
import { buttonLink, buttonPrimary, inputBase } from "@/lib/ui";

type Mode = "link" | "code";

const input = `${inputBase} mt-1.5`;

// "I forgot my password": a link mailed to the recovery e-mail, or, for
// someone who kept their recovery codes, a new password straight away. The
// link request always answers the same, so the page never says whether a name
// or an address has an account.
export default function ForgotPasswordForm() {
  const t = useT();
  const showToast = useToast();
  const errorText = useUserErrorText();
  const requestReset = useAction(api.recovery.requestReset);
  const resetWithCode = useAction(api.recovery.resetPasswordWithCode);
  const ids = useId();

  const [mode, setMode] = useState<Mode>("link");
  const [identifier, setIdentifier] = useState("");
  const [username, setUsername] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Mode | null>(null);

  const errorId = `${ids}-error`;
  const hintId = `${ids}-hint`;

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    if (mode === "link") {
      if (!identifier.trim()) {
        setError(t("Kullanıcı adını ya da e-posta adresini yaz."));
        return;
      }
    } else if (!username.trim() || !code.trim() || !newPassword) {
      setError(t("Kullanıcı adını, kurtarma kodunu ve yeni şifreni yaz."));
      return;
    }
    setBusy(true);
    try {
      const result =
        mode === "link"
          ? await requestReset({ identifier: identifier.trim() })
          : await resetWithCode({ username: username.trim(), code, newPassword });
      if (result.ok) {
        setNewPassword("");
        setCode("");
        setDone(mode);
      } else if (mode === "code" && result.userError.error === "INVALID_CODE") {
        // Deliberately the same for a wrong code and an unknown name.
        setError(t("Kullanıcı adı ya da kurtarma kodu geçersiz."));
      } else {
        setError(errorText(result.userError));
      }
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (done !== null) {
    return (
      <AuthShell title={t("Şifremi unuttum")}>
        <p role="status" className="text-sm leading-relaxed text-foreground">
          {done === "link"
            ? t(
                "Hesabın doğrulanmış bir kurtarma e-postası varsa, şifre sıfırlama bağlantısını gönderdik. Birkaç dakika içinde gelen kutunu (ve spam klasörünü) kontrol et.",
              )
            : t("Şifren değişti. Bütün oturumların kapatıldı, yeni şifrenle giriş yap.")}
        </p>
        <Link href="/sign-in" className={`${buttonPrimary} mt-5`}>
          {t("Girişe dön")}
        </Link>
      </AuthShell>
    );
  }

  const describedBy = error ? errorId : undefined;

  return (
    <AuthShell
      title={t("Şifremi unuttum")}
      intro={
        mode === "link"
          ? t("Kullanıcı adını ya da kurtarma e-postanı yaz; hesabında doğrulanmış bir kurtarma e-postası varsa sana şifreni sıfırlayacağın bir bağlantı göndeririz.")
          : t("Hesabını açtıktan sonra oluşturduğun kurtarma kodlarından birini kullan. Her kod yalnızca bir kez işe yarar.")
      }
    >
      <form onSubmit={submit} noValidate aria-busy={busy}>
        {mode === "link" ? (
          <>
            <label htmlFor={`${ids}-identifier`} className="block text-sm font-medium text-foreground">
              {t("Kullanıcı adın ya da e-posta adresin")}
            </label>
            <input
              id={`${ids}-identifier`}
              name="identifier"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus
              value={identifier}
              onChange={(event) => {
                setIdentifier(event.target.value);
                if (error) setError(null);
              }}
              aria-invalid={error !== null}
              aria-describedby={describedBy}
              className={input}
            />
          </>
        ) : (
          <>
            <label htmlFor={`${ids}-username`} className="block text-sm font-medium text-foreground">
              {t("Kullanıcı adı")}
            </label>
            <input
              id={`${ids}-username`}
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus
              value={username}
              onChange={(event) => {
                setUsername(event.target.value);
                if (error) setError(null);
              }}
              aria-invalid={error !== null}
              aria-describedby={describedBy}
              className={input}
            />
            <label htmlFor={`${ids}-code`} className="mt-4 block text-sm font-medium text-foreground">
              {t("Kurtarma kodu")}
            </label>
            <input
              id={`${ids}-code`}
              name="code"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              value={code}
              onChange={(event) => {
                setCode(event.target.value);
                if (error) setError(null);
              }}
              aria-invalid={error !== null}
              aria-describedby={describedBy}
              className={`${input} font-mono`}
            />
            <label htmlFor={`${ids}-new`} className="mt-4 block text-sm font-medium text-foreground">
              {t("Yeni şifre")}
            </label>
            <input
              id={`${ids}-new`}
              name="newPassword"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => {
                setNewPassword(event.target.value);
                if (error) setError(null);
              }}
              aria-invalid={error !== null}
              aria-describedby={error ? `${errorId} ${hintId}` : hintId}
              className={input}
            />
            <p id={hintId} className="mt-1.5 text-xs text-muted">
              {t("En az 10 karakter. Başka bir yerde kullanmadığın bir şifre seç.")}
            </p>
          </>
        )}

        {error && (
          <p id={errorId} role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">
            {error}
          </p>
        )}

        <button type="submit" disabled={busy} className={`${buttonPrimary} mt-5 w-full disabled:cursor-wait`}>
          {mode === "link" ? (busy ? t("Gönderiliyor…") : t("Sıfırlama bağlantısı gönder")) : busy ? t("Sıfırlanıyor…") : t("Şifreyi sıfırla")}
        </button>
      </form>

      <p className="mt-5 text-sm">
        <button type="button" onClick={() => switchMode(mode === "link" ? "code" : "link")} className={buttonLink}>
          {mode === "link" ? t("Kurtarma kodum var") : t("Bunun yerine e-posta ile bağlantı iste")}
        </button>
      </p>
      <p className="mt-2 text-sm">
        <Link href="/sign-in" className={buttonLink}>
          {t("Girişe dön")}
        </Link>
      </p>
    </AuthShell>
  );
}
