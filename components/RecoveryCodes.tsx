"use client";

import { useId, useState, type FormEvent } from "react";
import { useAction, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useUserErrorText } from "@/components/useUserErrorText";
import { useT } from "@/lib/i18n";
import { buttonPrimary, buttonSecondary, inputBase } from "@/lib/ui";

const input = `${inputBase} mt-1.5`;

// The account page's "Recovery codes" section. A new set is shown once, right
// after it is made: it can be copied or saved as a file, and is gone when the
// panel is closed or the page left.
export default function RecoveryCodes() {
  const t = useT();
  const showToast = useToast();
  const errorText = useUserErrorText();
  const status = useQuery(api.recovery.status);
  const regenerate = useAction(api.recovery.regenerateCodes);
  const ids = useId();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [copied, setCopied] = useState(false);

  if (status === undefined || status === null) return null;
  if (!status.configured) {
    return <p className="mt-3 text-sm text-muted">{t("Kurtarma kodları bu sunucuda şu an kapalı.")}</p>;
  }

  const hasCodes = status.codes > 0;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    if (!password) {
      setError(t("Şu anki şifreni yaz."));
      return;
    }
    setBusy(true);
    try {
      const result = await regenerate({ password });
      if (result.ok) {
        setPassword("");
        setCopied(false);
        setCodes(result.codes);
      } else {
        setError(errorText(result.userError));
      }
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function copy(list: string[]) {
    try {
      await navigator.clipboard.writeText(list.join("\n"));
      setCopied(true);
    } catch {
      showToast(t("Kopyalanamadı. Kodları elle seçip kopyala ya da dosya olarak indir."));
    }
  }

  function download(list: string[]) {
    const text = [t("Booktions kurtarma kodları"), new Date().toISOString().slice(0, 10), "", ...list, "", t("Her kod yalnızca bir kez kullanılabilir.")].join("\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "booktions-recovery-codes.txt";
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mt-5 rounded-2xl border border-border bg-surface p-5">
      <p className="text-sm leading-relaxed text-muted">
        {t("Kurtarma kodları, e-postan olmadan da şifreni sıfırlamanı sağlar. Sekiz tane verilir; her biri yalnızca bir kez işe yarar. Güvenli bir yerde sakla.")}
      </p>
      <p className="mt-4 text-sm font-medium text-foreground" data-testid="recovery-codes-left">
        {t("{n} kod kaldı", { n: status.codes })}
      </p>

      {codes ? (
        <div className="mt-5 rounded-xl border border-border bg-accent-soft/30 p-4">
          <p role="alert" className="text-sm font-medium text-foreground">
            {t("Bu kodlar bir daha gösterilmeyecek. Şimdi kopyala ya da indir ve güvenli bir yere koy. Eski kodların artık çalışmıyor.")}
          </p>
          <ul data-testid="recovery-codes" aria-label={t("Yeni kurtarma kodların")} className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono text-sm text-foreground">
            {codes.map((code) => (
              <li key={code}>{code}</li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted">{t("Bu pencereyi kapattığında {n} kod kalacak ve bir daha gösterilmeyecek.", { n: codes.length })}</p>
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <button type="button" onClick={() => void copy(codes)} className={buttonSecondary}>
              {copied ? t("Kopyalandı") : t("Kopyala")}
            </button>
            <button type="button" onClick={() => download(codes)} className={buttonSecondary}>
              {t("Dosya olarak indir (.txt)")}
            </button>
            <button type="button" onClick={() => setCodes(null)} className={buttonPrimary}>
              {t("Kaydettim, kapat")}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} noValidate aria-busy={busy} className="mt-5">
          <label className="block text-sm font-medium text-foreground">
            {t("Şu anki şifren")}
            <input
              type="password"
              name="currentPassword"
              autoComplete="current-password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (error) setError(null);
              }}
              aria-invalid={error !== null}
              aria-describedby={error ? `${ids}-error` : hasCodes ? `${ids}-hint` : undefined}
              className={input}
            />
          </label>
          {hasCodes && (
            <p id={`${ids}-hint`} className="mt-1.5 text-xs text-muted">
              {t("Yeniden oluşturursan eski kodların hepsi geçersiz olur.")}
            </p>
          )}
          {error && (
            <p id={`${ids}-error`} role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">
              {error}
            </p>
          )}
          <button disabled={busy} className={`${buttonPrimary} mt-5 disabled:cursor-wait`}>
            {busy ? t("Oluşturuluyor…") : hasCodes ? t("Yeniden oluştur") : t("Kodları oluştur")}
          </button>
        </form>
      )}
    </div>
  );
}
