"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { WRITING_SCREEN } from "@/components/Header";
import Wordmark from "@/components/Wordmark";
import { useT } from "@/lib/i18n";
import { pageWide } from "@/lib/ui";

// The app's quiet footer: legal links and who made it. Hidden on the
// landing page (it has its own) and the writing screen (kept distraction-free).
export default function Footer() {
  const pathname = usePathname();
  const t = useT();
  if (pathname === "/" || pathname === "/sign-in" || WRITING_SCREEN.test(pathname)) return null;
  return (
    <footer className="mt-auto border-t border-border py-8">
      <div className={`${pageWide} flex flex-col items-center gap-4 text-center sm:flex-row sm:justify-between sm:text-left`}>
        <Wordmark className="text-lg text-muted" />
        <nav aria-label={t("Alt bağlantılar")} className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-muted">
          <Link href="/privacy" className="link-draw transition-colors hover:text-foreground">{t("Gizlilik")}</Link>
          <Link href="/terms" className="link-draw transition-colors hover:text-foreground">{t("Kullanım şartları")}</Link>
          <a href="https://alikaner.com" target="_blank" rel="noreferrer" className="link-draw transition-colors hover:text-foreground">
            {t("Ali Kaner tarafından yapıldı")}
          </a>
        </nav>
        <span className="text-xs text-muted">© {new Date().getFullYear()} Booktions</span>
      </div>
    </footer>
  );
}
