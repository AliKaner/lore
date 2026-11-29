"use client";

import { useEffect, useState } from "react";
import { useOnline } from "@/lib/useOnline";
import { useI18n } from "@/lib/i18n";

// A quiet note in the corner while the connection is gone, and a brief
// "back online" when it returns.
export default function OfflineNotice() {
  const online = useOnline();
  const { t } = useI18n();
  const [back, setBack] = useState(false);
  const [wasOffline, setWasOffline] = useState(false);

  if (!online && !wasOffline) setWasOffline(true);
  if (online && wasOffline) {
    setWasOffline(false);
    setBack(true);
  }

  useEffect(() => {
    if (!back) return;
    const timer = window.setTimeout(() => setBack(false), 3500);
    return () => window.clearTimeout(timer);
  }, [back]);

  if (online && !back) return null;
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed bottom-4 left-4 z-[70] max-w-[min(22rem,calc(100vw-2rem))]">
      <div className={`menu-pop flex items-start gap-2.5 rounded-xl px-4 py-2.5 text-sm shadow-lg ${online ? "bg-[#1f5a35] text-white" : "bg-ink text-on-ink"}`}>
        <span aria-hidden="true" className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${online ? "bg-[#a6dfb7]" : "animate-pulse bg-caramel"}`} />
        <span>
          {online
            ? t("Bağlantı geri geldi; bekleyenler kaydediliyor.")
            : t("Çevrimdışısın. Yazmaya devam edebilirsin: yazdıkların bu cihazda saklanıyor, bağlantı gelince kendiliğinden kaydedilecek.")}
        </span>
      </div>
    </div>
  );
}
