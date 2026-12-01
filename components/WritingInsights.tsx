"use client";

import { useMemo } from "react";
import { textInsights } from "@/lib/textInsights";
import { useI18n } from "@/lib/i18n";

export default function WritingInsights({ content }: { content: string }) {
  const { t, num } = useI18n();
  const insights = useMemo(() => textInsights(content), [content]);
  if (insights.words < 20) return null;

  return (
    <section className="mt-8 rounded-2xl border border-border bg-background/55 p-4 sm:p-5" aria-label={t("Metin içgörüleri")}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-xl">{t("Metin içgörüleri")}</h2>
        <span className="text-xs text-muted">{t("Düzenleme yardımcısı")}</span>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Metric label={t("Kelime")} value={num(insights.words)} />
        <Metric label={t("Cümle")} value={num(insights.sentences)} />
        <Metric label={t("Uzun cümle")} value={num(insights.longSentences)} />
        <Metric label={t("Tekrarlanan")} value={num(insights.repeats.length)} />
      </div>
      {insights.repeats.length > 0 && (
        <div className="mt-4 border-t border-border/70 pt-3">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">{t("Sık tekrarlanan kelimeler")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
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
    <div className="rounded-xl border border-border/70 bg-surface px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">{label}</p>
      <p className="mt-1 text-lg tabular-nums">{value}</p>
    </div>
  );
}
