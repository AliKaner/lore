"use client";

import { useState } from "react";
import { useOwlLeave } from "@/components/OwlTransition";
import { useAction } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { api } from "@/convex/_generated/api";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useT } from "@/lib/i18n";
import { signOutAndPurge } from "@/lib/offlineCopies";
import { buttonDanger, buttonQuiet, inputBase } from "@/lib/ui";

const input = `${inputBase} mt-1.5 !border-border focus:!border-red-600`;

// Deleting the account: closed until asked for, then the username and the
// password typed again. It says plainly what goes and what stays.
export default function DeleteAccount({ username }: { username: string }) {
  const remove = useAction(api.users.deleteAccount);
  const { signOut } = useAuthActions();
  const leave = useOwlLeave();
  const showToast = useToast();
  const t = useT();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const matches = typed.trim().replace(/^@/, "").toLocaleLowerCase("tr-TR") === username.toLocaleLowerCase("tr-TR");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!matches || !password) return;
    setBusy(true);
    try {
      const { error } = await remove({ username: typed, password });
      if (error) {
        showToast(t(error));
        setBusy(false);
        return;
      }
      showToast(t("Hesabın silindi."), "success");
      await leave(() => signOutAndPurge(signOut), "/");
    } catch (err) {
      showToast(toastErrorMessage(err));
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`${buttonDanger} mt-4`}
      >
        {t("Hesabımı sil")}
      </button>
    );
  }

  return (
    <form onSubmit={submit} className="mt-4 rounded-2xl border border-red-300 bg-red-50/60 p-5 dark:border-red-900 dark:bg-red-950/30">
      <ul className="list-disc space-y-1 pl-5 text-sm text-red-900 dark:text-red-200">
        <li>{t("Bütün yazıların, bölümlerin ve taslakların silinir; onlara yazılan devamlar da.")}</li>
        <li>{t("Evrenin (karakterler, yerler, zaman çizelgesi), panoların, yorumların ve beğenilerin silinir.")}</li>
        <li>{t("Başkasının yazısına eklediğin bir bölümün devamı yazıldıysa o bölüm adsız olarak kalır.")}</li>
        <li>{t("Kullanıcı adın serbest kalır. Bu işlem geri alınamaz; önce yedeğini indirmek isteyebilirsin.")}</li>
      </ul>
      <label className="mt-5 block text-sm">
        {t("Onaylamak için kullanıcı adını yaz: {name}", { name: `@${username}` })}
        <input autoFocus value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" spellCheck={false} className={input} />
      </label>
      <label className="mt-3 block text-sm">
        {t("Şifren")}
        <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" className={input} />
      </label>
      <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2">
        <button
          type="submit"
          disabled={!matches || !password || busy}
          className="inline-flex h-10 shrink-0 items-center justify-center whitespace-nowrap rounded-lg bg-red-700 px-5 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-red-800 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45"
        >
          {busy ? t("Siliniyor…") : t("Hesabımı kalıcı olarak sil")}
        </button>
        <button type="button" onClick={() => setOpen(false)} disabled={busy} className={buttonQuiet}>
          {t("Vazgeç")}
        </button>
      </div>
    </form>
  );
}
