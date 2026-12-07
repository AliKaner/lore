"use client";

import { useEffect, useMemo, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { buttonQuiet, buttonSmall, iconButton } from "@/lib/ui";
const PROMPTS = [
  "Bu sahnede şimdi ne değişti?",
  "Karakterin şu an ne hissediyor?",
  "Bir sonraki cümle nasıl başlıyor?",
  "Bu anı beş duyudan biriyle somutlaştır.",
] as const;

export default function WritingNudge({ words }: { words: number }) {
  const { t } = useI18n();
  const [hidden, setHidden] = useState(false);
  const [breakReady, setBreakReady] = useState(false);
  const prompt = useMemo(() => PROMPTS[Math.floor(new Date().getHours() / 6) % PROMPTS.length], []);
  useEffect(() => {
    const timer = window.setTimeout(() => setBreakReady(true), 25 * 60 * 1000);
    return () => window.clearTimeout(timer);
  }, []);
  if (words < 12 || (hidden && !breakReady)) return null;

  if (breakReady) {
    return (
      <aside className="menu-pop mt-6 flex items-center gap-3 rounded-2xl border border-sapphire/35 bg-sapphire-soft/45 px-4 py-3 text-sm" style={{ transformOrigin: "50% 0" }}>
        <span aria-hidden="true">☕</span>
        <p className="flex-1 leading-relaxed text-foreground">{t("25 dakikadır yazıyorsun. Kısa bir mola iyi gelebilir.")}</p>
        <button type="button" onClick={() => setBreakReady(false)} className={`${buttonQuiet} ${buttonSmall} -my-1 shrink-0`}>{t("Devam et")}</button>
      </aside>
    );
  }

  return (
    <aside className="menu-pop mt-6 flex items-start gap-3 rounded-2xl border border-caramel/35 bg-caramel-soft/45 px-4 py-3 text-sm" style={{ transformOrigin: "50% 0" }}>
      <span aria-hidden="true" className="mt-0.5 text-caramel">✦</span>
      <p className="flex-1 leading-relaxed text-foreground">{t(prompt)}</p>
      <button type="button" onClick={() => setHidden(true)} aria-label={t("Öneriyi kapat")} className={`${iconButton} -my-1.5 -mr-2`}>×</button>
    </aside>
  );
}
