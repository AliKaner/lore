"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";

// The writer's panel for beta readers: the invitation link (open, copy,
// close) and who is in, with how many notes each left.
export default function BetaReaders({ bookId, className }: { bookId: Id<"books">; className: string }) {
  const [open, setOpen] = useState(false);
  const { t } = useI18n();
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        {t("Beta okurlar")}
      </button>
      {open && <Panel bookId={bookId} onClose={() => setOpen(false)} />}
    </>
  );
}

function Panel({ bookId, onClose }: { bookId: Id<"books">; onClose: () => void }) {
  const panel = useQuery(api.beta.panel, { bookId });
  const openLink = useMutation(api.beta.openLink);
  const closeLink = useMutation(api.beta.closeLink);
  const removeReader = useMutation(api.beta.removeReader);
  const showToast = useToast();
  const { t, num } = useI18n();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const link = panel?.token ? `${window.location.origin}/beta/${panel.token}` : null;

  async function act(run: () => Promise<unknown>) {
    try {
      await run();
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-ink/30 px-4 pt-[10vh] backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={t("Beta okurlar")} className="menu-pop w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_30px_80px_-30px_rgba(15,25,57,0.6)]">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="font-display text-2xl">{t("Beta okurlar")}</h2>
          <button type="button" onClick={onClose} aria-label={t("Kapat")} className="text-muted hover:text-foreground">
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
        <div className="px-5 py-4">
          <p className="text-sm leading-relaxed text-muted">
            {t("Bağlantıyı gönderdiğin kişi giriş yaptıktan sonra bu yazının yayındaki bölümlerini (yazı gizli olsa da) okuyabilir ve metinden seçtiği yerlere not bırakabilir. Taslaklarını göremez.")}
          </p>
          {panel === undefined ? null : link ? (
            <div className="mt-4">
              <div className="flex gap-2">
                <input readOnly value={link} onFocus={(e) => e.target.select()} className="h-10 min-w-0 flex-1 rounded-md border border-border bg-background px-3 text-sm" />
                <button
                  type="button"
                  onClick={() =>
                    void navigator.clipboard.writeText(link).then(() => {
                      setCopied(true);
                      window.setTimeout(() => setCopied(false), 1800);
                    })
                  }
                  className="rounded-full bg-accent px-4 text-sm font-medium text-accent-contrast hover:bg-accent-hover"
                >
                  {copied ? t("Kopyalandı") : t("Kopyala")}
                </button>
              </div>
              <button type="button" onClick={() => void act(() => closeLink({ bookId }))} className="mt-2 text-xs text-muted underline decoration-dotted underline-offset-4 hover:text-red-700">
                {t("Bağlantıyı kapat (katılanlar kalır)")}
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => void act(() => openLink({ bookId }))} className="mt-4 rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-contrast hover:bg-accent-hover">
              {t("Davet bağlantısı oluştur")}
            </button>
          )}
        </div>
        <div className="border-t border-border px-5 py-4">
          <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">
            {t("Katılanlar")} <span className="ml-1 tabular-nums">{num(panel?.readers.length ?? 0)}</span>
          </h3>
          {panel && panel.readers.length > 0 ? (
            <ul className="mt-2 divide-y divide-border">
              {panel.readers.map((r) => (
                <li key={r.userId} className="flex items-center gap-3 py-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">{r.name ? `@${r.name}` : t("Silinmiş hesap")}</span>
                  <span className="text-xs text-muted">{t("{n} not", { n: num(r.notes) })}</span>
                  <button type="button" onClick={() => void act(() => removeReader({ bookId, userId: r.userId }))} className="text-xs text-muted hover:text-red-700">
                    {t("Çıkar")}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted">{t("Henüz kimse katılmadı.")}</p>
          )}
        </div>
      </div>
    </div>
  );
}
