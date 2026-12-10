"use client";

import { useId, useState, type FormEvent } from "react";
import { useAction, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useUserErrorText } from "@/components/useUserErrorText";
import { useT } from "@/lib/i18n";
import { useNow } from "@/lib/useNow";
import { buttonDanger, buttonPrimary, buttonQuiet, inputBase } from "@/lib/ui";

const input = `${inputBase} mt-1.5`;
const errorClass = "mt-3 text-sm text-red-700 dark:text-red-300";
const submitClass = `${buttonPrimary} mt-5 disabled:cursor-wait`;

function FormError({ id, error }: { id: string; error: string | null }) {
  if (!error) return null;
  return (
    <p id={id} role="alert" className={errorClass}>
      {error}
    </p>
  );
}

// Add the first address, change it, or ask for a new code: all one request. The
// answer never says whether the address can be used, so neither does this.
function AddForm({ heading, submitLabel }: { heading: string; submitLabel: string }) {
  const t = useT();
  const showToast = useToast();
  const errorText = useUserErrorText();
  const addEmail = useAction(api.recovery.addEmail);
  const ids = useId();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setSent(false);
    if (!email.trim() || !password) {
      setError(t("E-posta adresini ve şu anki şifreni yaz."));
      return;
    }
    setBusy(true);
    try {
      const result = await addEmail({ email: email.trim(), password });
      if (result.ok) {
        setPassword("");
        setSent(true);
      } else {
        setError(errorText(result.userError));
      }
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate aria-busy={busy} aria-labelledby={`${ids}-title`} className="mt-5">
      <h3 id={`${ids}-title`} className="text-sm font-semibold text-foreground">
        {heading}
      </h3>
      <label className="mt-3 block text-sm font-medium text-foreground">
        {t("E-posta adresi")}
        <input
          type="email"
          name="recoveryEmail"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            if (error) setError(null);
          }}
          aria-invalid={error !== null}
          aria-describedby={error ? `${ids}-error` : undefined}
          className={input}
        />
      </label>
      <label className="mt-4 block text-sm font-medium text-foreground">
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
          aria-describedby={error ? `${ids}-error` : undefined}
          className={input}
        />
      </label>
      <FormError id={`${ids}-error`} error={error} />
      {sent && (
        <p role="status" className="mt-3 text-sm text-foreground">
          {t("Adres kullanılabiliyorsa bir kod gönderdik. Gelen kutunu (ve spam klasörünü) kontrol et, sonra kodu aşağıya yaz.")}
        </p>
      )}
      <button disabled={busy} className={submitClass}>
        {busy ? t("Gönderiliyor…") : submitLabel}
      </button>
    </form>
  );
}

// The code from the mail.
function VerifyForm({ address, expiresAt, now }: { address: string; expiresAt: number; now: number }) {
  const t = useT();
  const showToast = useToast();
  const errorText = useUserErrorText();
  const verifyEmail = useAction(api.recovery.verifyEmail);
  const ids = useId();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const minutes = Math.max(1, Math.ceil((expiresAt - now) / 60_000));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    if (!code.trim()) {
      setError(t("E-postandaki kodu yaz."));
      return;
    }
    setBusy(true);
    try {
      const result = await verifyEmail({ code });
      if (result.ok) {
        setCode("");
        showToast(t("Kurtarma e-postan doğrulandı."), "success");
      } else {
        setError(errorText(result.userError));
      }
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate aria-busy={busy} aria-labelledby={`${ids}-title`} className="mt-5 rounded-xl border border-border bg-accent-soft/30 p-4">
      <h3 id={`${ids}-title`} className="text-sm font-semibold text-foreground">
        {t("Kodu gir")}
      </h3>
      <p id={`${ids}-hint`} className="mt-1 text-sm text-muted">
        {t("{email} adresine bir kod gönderdik (adres kullanılabiliyorsa). Kodun süresi yaklaşık {n} dakika içinde doluyor.", { email: address, n: minutes })}
      </p>
      <label className="mt-3 block text-sm font-medium text-foreground">
        {t("Doğrulama kodu")}
        <input
          name="code"
          autoComplete="one-time-code"
          autoCapitalize="characters"
          spellCheck={false}
          value={code}
          onChange={(event) => {
            setCode(event.target.value);
            if (error) setError(null);
          }}
          aria-invalid={error !== null}
          aria-describedby={error ? `${ids}-error ${ids}-hint` : `${ids}-hint`}
          className={`${input} font-mono`}
        />
      </label>
      <FormError id={`${ids}-error`} error={error} />
      <button disabled={busy} className={submitClass}>
        {busy ? t("Doğrulanıyor…") : t("Doğrula")}
      </button>
    </form>
  );
}

// Removing the address needs the password again and one more click.
function RemoveForm() {
  const t = useT();
  const showToast = useToast();
  const errorText = useUserErrorText();
  const removeEmail = useAction(api.recovery.removeRecoveryEmail);
  const ids = useId();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${buttonDanger} mt-5`}>
        {t("Kurtarma e-postasını kaldır")}
      </button>
    );
  }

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
      const result = await removeEmail({ password });
      if (result.ok) {
        setPassword("");
        setOpen(false);
        showToast(t("Kurtarma e-postası kaldırıldı."), "success");
      } else {
        setError(errorText(result.userError));
      }
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate aria-busy={busy} aria-labelledby={`${ids}-title`} className="mt-5 rounded-xl border border-red-300 p-4 dark:border-red-900">
      <h3 id={`${ids}-title`} className="text-sm font-semibold text-foreground">
        {t("Kurtarma e-postasını kaldır")}
      </h3>
      <p className="mt-1 text-sm text-muted">{t("Kaldırırsan, şifreni unutursan e-postayla sıfırlayamazsın. Onaylamak için şu anki şifreni yaz.")}</p>
      <label className="mt-3 block text-sm font-medium text-foreground">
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
          aria-describedby={error ? `${ids}-error` : undefined}
          className={input}
        />
      </label>
      <FormError id={`${ids}-error`} error={error} />
      <div className="mt-5 flex flex-wrap items-center gap-2.5">
        <button disabled={busy} className={`${buttonDanger} disabled:cursor-wait`}>
          {busy ? t("Kaldırılıyor…") : t("Evet, kaldır")}
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setPassword("");
            setError(null);
          }}
          className={buttonQuiet}
        >
          {t("Vazgeç")}
        </button>
      </div>
    </form>
  );
}

// The account page's "Recovery email" section: what is on file, how to add,
// verify, change or remove it.
export default function RecoveryEmail() {
  const t = useT();
  const status = useQuery(api.recovery.status);
  const now = useNow();

  if (status === undefined || status === null) return null;
  if (!status.configured) {
    return <p className="mt-3 text-sm text-muted">{t("Kurtarma e-postası bu sunucuda şu an kapalı.")}</p>;
  }

  // An address awaiting its code stops counting once the code has expired.
  const pending = status.pending && status.pending.expiresAt > now ? status.pending : null;

  return (
    <div className="mt-5 rounded-2xl border border-border bg-surface p-5">
      <p className="text-sm leading-relaxed text-muted">
        {t("Tamamen isteğe bağlı. E-posta adresin yalnızca unuttuğun şifreni sıfırlamak için kullanılır; doğrulanmamış bir adres hiçbir zaman kullanılmaz. Adresi değiştirirsek eskisine haber veririz.")}
      </p>

      <p className="mt-4 text-sm text-foreground" data-testid="recovery-email-status">
        {status.email ? (
          <>
            {t("Doğrulanmış kurtarma e-postan:")} <span className="font-medium">{status.email}</span>
          </>
        ) : (
          t("Henüz bir kurtarma e-postası eklemedin.")
        )}
      </p>

      {pending && <VerifyForm address={pending.email} expiresAt={pending.expiresAt} now={now} />}

      <AddForm
        key={pending ? "pending" : status.email ? "change" : "add"}
        heading={pending ? t("Kod gelmedi mi? Yeniden gönder") : status.email ? t("Adresi değiştir") : t("E-posta adresi ekle")}
        submitLabel={pending ? t("Yeni kod gönder") : status.email ? t("Adresi değiştir") : t("Kod gönder")}
      />

      {status.email && <RemoveForm />}
    </div>
  );
}
