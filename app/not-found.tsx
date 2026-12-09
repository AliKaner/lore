"use client";

import NotFoundState from "@/components/NotFoundState";
import { useT } from "@/lib/i18n";
import { pageNarrow, pageY } from "@/lib/ui";

// A address that leads nowhere (a mistyped link, a page that was removed).
// Missing writings and chapters use NotFoundState directly, inside their
// own page.
export default function NotFound() {
  const t = useT();
  return (
    <main className={`${pageNarrow} ${pageY}`}>
      <NotFoundState title={t("Bu sayfa bulunamadı")} />
    </main>
  );
}
