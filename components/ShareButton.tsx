"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { ExternalLink, Link2, Mail, Share2 } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { shareTargets, type ShareTargetId } from "@/lib/shareLinks";
import { absoluteUrl } from "@/lib/site";
import { pillActive, pillInactive } from "@/lib/ui";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useT } from "@/lib/i18n";

// What a share target is called: the networks by their own names, e-mail in
// the reader's language.
const NETWORK_NAMES: Record<Exclude<ShareTargetId, "email">, string> = {
  x: "X",
  whatsapp: "WhatsApp",
  telegram: "Telegram",
  facebook: "Facebook",
};

// Shares a page's canonical address (never the browser's current URL, which
// may carry anything). The device's own share sheet opens first when the
// browser has one; otherwise, or when it fails, a small menu offers copying
// the link and the common networks. A page that has no address until it is
// shared (a quote becomes a public permalink only when its reader shares it)
// gives `path` as a function that makes it. Sharing a writing or a chapter is also
// counted for signed-in readers; the count is a courtesy, so a failure to
// record it never gets in the way of sharing.
export default function ShareButton({
  targetType,
  targetId,
  shareCount = 0,
  path,
  title,
  placement = "below",
  look,
}: {
  targetType: "book" | "chapter" | "profile" | "list" | "quote";
  targetId: string;
  shareCount?: number;
  // The page's path on this site, e.g. "/book/<id>"; or a function that
  // makes the page public and gives its path.
  path: string | (() => Promise<string>);
  // What the shared message says: the page's own name.
  title: string;
  // Which side of the button the menu opens on (above, inside a dialog).
  placement?: "below" | "above";
  // The button's look, when it is not the small pill of a page's action row.
  look?: string;
}) {
  const recordShare = useMutation(api.social.recordShare);
  const showToast = useToast();
  const t = useT();
  const [open, setOpen] = useState(false);
  const [made, setMade] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const url = typeof path === "string" ? absoluteUrl(path) : made;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function count() {
    if (targetType === "book" || targetType === "chapter") void recordShare({ targetType, targetId }).catch(() => undefined);
  }

  async function handleShare() {
    let target = url;
    if (target === null && typeof path === "function") {
      try {
        target = absoluteUrl(await path());
        setMade(target);
      } catch (err) {
        showToast(toastErrorMessage(err));
        return;
      }
    }
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url: target ?? undefined });
        count();
        return;
      } catch (err) {
        // Closing the share sheet is a choice, not a failure.
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    setOpen((o) => !o);
  }

  async function copy(address: string) {
    try {
      await navigator.clipboard.writeText(address);
      count();
      showToast(t("Bağlantı kopyalandı."), "success");
    } catch {
      showToast(t("Bağlantı kopyalanamadı."));
    }
    setOpen(false);
  }

  const item =
    "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-foreground transition-colors hover:bg-caramel-soft/60";

  return (
    <div className="relative">
      <button
        ref={trigger}
        type="button"
        onClick={() => void handleShare()}
        aria-haspopup="true"
        aria-expanded={open}
        className={look ?? (open ? pillActive : pillInactive)}
      >
        <Share2 aria-hidden="true" className="h-3.5 w-3.5" />
        {t("Paylaş")}{shareCount > 0 ? ` (${shareCount})` : ""}
      </button>
      {open && url !== null && (
        <>
          <button type="button" aria-label={t("Kapat")} className="fixed inset-0 z-40 cursor-default" onClick={() => setOpen(false)} />
          <ul
            aria-label={t("Paylaşma seçenekleri")}
            className={`menu-pop absolute left-0 z-50 w-56 rounded-2xl border border-border bg-surface p-2 shadow-[0_24px_60px_-28px_rgba(15,25,57,0.45)] ${
              placement === "above" ? "bottom-10 origin-bottom-left" : "top-10 origin-top-left"
            }`}
          >
            <li>
              <button type="button" onClick={() => void copy(url)} className={item}>
                <Link2 aria-hidden="true" className="h-4 w-4 text-muted" />
                {t("Bağlantıyı kopyala")}
              </button>
            </li>
            {shareTargets(url, title).map((target) => (
              <li key={target.id}>
                <a
                  href={target.href}
                  {...(target.id === "email" ? {} : { target: "_blank", rel: "noopener noreferrer" })}
                  onClick={() => {
                    count();
                    setOpen(false);
                  }}
                  className={item}
                >
                  {target.id === "email" ? (
                    <>
                      <Mail aria-hidden="true" className="h-4 w-4 text-muted" />
                      {t("E-posta")}
                    </>
                  ) : (
                    <>
                      <ExternalLink aria-hidden="true" className="h-4 w-4 text-muted" />
                      {NETWORK_NAMES[target.id]}
                    </>
                  )}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
