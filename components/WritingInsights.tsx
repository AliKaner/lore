"use client";

import { useEffect, useMemo, useState } from "react";
import { textInsights } from "@/lib/textInsights";
import { useI18n } from "@/lib/i18n";

export default function WritingInsights({ content }: { content: string }) {
  const { t, num } = useI18n();
  // Counted when the typing pauses: a long text takes a while to read through.
  const [settled, setSettled] = useState(content);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(content), 800);
    return () => window.clearTimeout(timer);
  }, [content]);
  const insights = useMemo(() => textInsights(settled), [settled]);
  if (insights.words < 20) return null;

  return (
    <section className="mt-10 rounded-2xl border border-border bg-background/55 p-5 sm:p-6" aria-label={t("Metin içgörüleri")}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-xl">{t("Metin içgörüleri")}</h2>
        <span className="text-xs text-muted">{t("Düzenleme yardımcısı")}</span>
      </div>
      <div data-stagger className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Metric label={t("Kelime")} value={num(insights.words)} />
        <Metric label={t("Cümle")} value={num(insights.sentences)} />
        <Metric label={t("Uzun cümle")} value={num(insights.longSentences)} />
        <Metric label={t("Tekrarlanan")} value={num(insights.repeats.length)} />
      </div>
      {insights.repeats.length > 0 && (
        <div className="mt-5 border-t border-border/70 pt-4">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">{t("Sık tekrarlanan kelimeler")}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {insights.repeats.map((item) => (
              <span key={item.word} className="rounded-full bg-accent-soft px-2.5 py-1 text-xs text-foreground">
                {item.word} · {item.count}
              </span>
            ))}
          </div>
        </div>
      )}
      {insights.longSentences > 0 && <p className="mt-3 text-xs leading-relaxed text-muted">{t("Uzun cümleler okunabilirlik için gözden geçirilebilir.")}</p>}
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border/70 bg-surface px-3.5 py-2.5">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">{label}</p>
      <p className="mt-1 text-lg tabular-nums">{value}</p>
    </div>
  );
}
