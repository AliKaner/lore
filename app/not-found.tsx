"use client";

import NotFoundState from "@/components/NotFoundState";
import { useT } from "@/lib/i18n";

// A address that leads nowhere (a mistyped link, a page that was removed).
// Missing writings and chapters use NotFoundState directly, inside their
// own page.
export default function NotFound() {
  const t = useT();
  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <NotFoundState title={t("Bu sayfa bulunamadı")} />
    </main>
  );
}
