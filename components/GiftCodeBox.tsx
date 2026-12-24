"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation } from "convex/react";
import { Gift } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import { buttonPrimary, inputBase } from "@/lib/ui";

const FAILURES: Record<string, string> = {
  invalid: "Bu kod geçerli değil. Yazımını kontrol et.",
  expired: "Bu kodun süresi dolmuş.",
  used: "Bu kodun kullanım hakkı bitmiş.",
  again: "Bu kodu zaten kullandın.",
  paying: "Zaten kartla Plus üyesisin; hediye kodunu başka biri kullanabilir.",
  forever: "Plus'ın süresiz açık; bu kod sana bir şey eklemez.",
  slow: "Çok fazla deneme yaptın; birkaç dakika sonra tekrar dene.",
};

// "Have a gift code?": type it and Plus opens. Signed out, it takes the
// code to sign-in and back.
// The shape of a code, shown greyed in the field.
const CODE_HINT = "BOOK-XXXX-XXXX";

export default function GiftCodeBox({ initialCode = "", signedIn, compact }: { initialCode?: string; signedIn: boolean; compact?: boolean }) {
  const { t } = useI18n();
  const redeem = useMutation(api.giftCodes.redeem);
  const showToast = useToast();
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const next = encodeURIComponent(`/membership${code.trim() ? `?code=${encodeURIComponent(code.trim())}` : ""}`);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!code.trim() || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const result = await redeem({ code });
      if (result.ok) {
        setCode("");
        showToast(t("Plus açıldı. Hoş geldin!"));
      } else {
        setProblem(FAILURES[result.reason] ?? FAILURES.invalid);
      }
    } catch (error) {
      showToast(toastErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="kod" aria-labelledby="gift-code-title" className={compact ? "rounded-2xl border border-border bg-background/60 p-5" : "mx-auto mt-6 max-w-3xl rounded-2xl border border-border bg-surface p-5 sm:p-6"}>
      <h2 id="gift-code-title" className={`flex items-center gap-2 font-display ${compact ? "text-lg" : "text-2xl"}`}>
        <Gift aria-hidden="true" className="h-5 w-5 text-caramel" />
        {t("Hediye kodun var mı?")}
      </h2>
      <p className="mt-1 text-sm text-muted">{t("Kodu yaz, Plus hemen açılır. Süresi bitince kendiliğinden kapanır.")}</p>
      <form onSubmit={(event) => void submit(event)} className="mt-4 flex flex-wrap items-center gap-2.5">
        <label className="sr-only" htmlFor="gift-code">
          {t("Hediye kodu")}
        </label>
        <input
          id="gift-code"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder={CODE_HINT}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={32}
          className={`${inputBase} h-10 w-auto min-w-0 flex-1 basis-48 font-mono uppercase tracking-wider`}
        />
        {signedIn ? (
          <button type="submit" disabled={busy || !code.trim()} className={buttonPrimary}>
            {busy ? t("Kontrol ediliyor…") : t("Kodu kullan")}
          </button>
        ) : (
          <Link href={`/sign-in?next=${next}`} className={buttonPrimary}>
            {t("Giriş yap ve kodu kullan")}
          </Link>
        )}
      </form>
      {problem && (
        <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">
          {t(problem)}
        </p>
      )}
    </section>
  );
}
