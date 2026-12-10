"use client";

import Link from "next/link";
import { useEffect, useId, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { useAction } from "convex/react";
import { api } from "@/convex/_generated/api";
import AuthShell from "@/components/AuthShell";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useUserErrorText } from "@/components/useUserErrorText";
import { useT } from "@/lib/i18n";
import { buttonPrimary, inputBase } from "@/lib/ui";

const input = `${inputBase} mt-1.5`;

// The page a reset link opens: /reset-password?token=…. The token is read once
// into state and taken out of the address bar at once (history, referrers and
// screenshots then never carry it); it is sent only to resetPassword.
export default function ResetPasswordForm() {
  const t = useT();
  const showToast = useToast();
  const errorText = useUserErrorText();
  const resetPassword = useAction(api.recovery.resetPassword);
  const params = useSearchParams();
  const ids = useId();

  const [token] = useState(() => params.get("token") ?? "");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<"form" | "invalid" | "done">(token ? "form" : "invalid");

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("token")) {
      window.history.replaceState(window.history.state, "", window.location.pathname);
    }
  }, []);

  const errorId = `${ids}-error`;
  const hintId = `${ids}-hint`;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    if (!password) {
      setError(t("Yeni şifreni yaz."));
      return;
    }
    if (password !== repeat) {
      setError(t("İki şifre aynı değil."));
      return;
    }
    setBusy(true);
    try {
      const result = await resetPassword({ token, newPassword: password });
      if (result.ok) {
        setPassword("");
        setRepeat("");
        setState("done");
      } else if (result.userError.error === "INVALID_TOKEN") {
        setState("invalid");
      } else {
        setError(errorText(result.userError));
      }
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (state === "invalid") {
    return (
      <AuthShell title={t("Bağlantı geçersiz")}>
        <p role="alert" className="text-sm leading-relaxed text-foreground">
          {token ? t("Bu bağlantı geçersiz ya da süresi dolmuş. Yeni bir tane iste.") : t("Bu sayfa, e-postadaki şifre sıfırlama bağlantısıyla açılır. Yeni bir bağlantı iste.")}
        </p>
        <Link href="/forgot-password" className={`${buttonPrimary} mt-5`}>
          {t("Yeni bağlantı iste")}
        </Link>
      </AuthShell>
    );
  }

  if (state === "done") {
    return (
      <AuthShell title={t("Yeni şifre seç")}>
        <p role="status" className="text-sm leading-relaxed text-foreground">
          {t("Şifren değişti. Bütün oturumların kapatıldı, yeni şifrenle giriş yap.")}
        </p>
        <Link href="/sign-in" className={`${buttonPrimary} mt-5`}>
          {t("Giriş yap")}
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell title={t("Yeni şifre seç")}>
      <form onSubmit={submit} noValidate aria-busy={busy}>
        <label htmlFor={`${ids}-new`} className="block text-sm font-medium text-foreground">
          {t("Yeni şifre")}
        </label>
        <input
          id={`${ids}-new`}
          name="newPassword"
          type="password"
          autoComplete="new-password"
          autoFocus
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            if (error) setError(null);
          }}
          aria-invalid={error !== null}
          aria-describedby={error ? `${errorId} ${hintId}` : hintId}
          className={input}
        />
        <p id={hintId} className="mt-1.5 text-xs text-muted">
          {t("En az 10 karakter. Başka bir yerde kullanmadığın bir şifre seç.")}
        </p>
        <label htmlFor={`${ids}-repeat`} className="mt-4 block text-sm font-medium text-foreground">
          {t("Yeni şifre (tekrar)")}
        </label>
        <input
          id={`${ids}-repeat`}
          name="repeat"
          type="password"
          autoComplete="new-password"
          value={repeat}
          onChange={(event) => {
            setRepeat(event.target.value);
            if (error) setError(null);
          }}
          aria-invalid={error !== null}
          aria-describedby={error ? errorId : undefined}
          className={input}
        />
        {error && (
          <p id={errorId} role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className={`${buttonPrimary} mt-5 w-full disabled:cursor-wait`}>
          {busy ? t("Değiştiriliyor…") : t("Şifreyi değiştir")}
        </button>
      </form>
    </AuthShell>
  );
}
