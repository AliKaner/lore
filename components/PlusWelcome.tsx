"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { Headphones, Highlighter, MessageCircle, Palette } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { PlusSeal } from "@/components/PlusBadge";
import { useT } from "@/lib/i18n";
import { buttonPrimary, buttonQuiet } from "@/lib/ui";

const PERKS = [
  { icon: Palette, label: "Tüm renk temaları" },
  { icon: Headphones, label: "Tüm yazma sesleri" },
  { icon: Highlighter, label: "Post-it, altını çizme ve ayraç renkleri" },
  { icon: MessageCircle, label: "Yöneticilerle öncelikli konuşma" },
];

const CONFETTI_COLORS = ["var(--caramel)", "var(--accent)", "#e3af64", "#d9776a", "#7fa48a", "#8b7cc4"];

// Spread across the screen from the index alone, so every render places the
// same piece in the same spot.
const CONFETTI = Array.from({ length: 48 }, (_, i) => ({
  left: `${(i * 37) % 100}%`,
  background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  animationDelay: `${((i * 13) % 20) / 10}s`,
  animationDuration: `${2.6 + ((i * 7) % 16) / 10}s`,
}));

// "Congratulations, you have Plus": shown once per account, the first time it
// is seen with Plus, however Plus came (card, gift code or grant).
export default function PlusWelcome() {
  const t = useT();
  const plus = useQuery(api.plus.mine, {});
  const welcomed = useMutation(api.plus.welcomed);
  const [closed, setClosed] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const open = plus?.welcome === true && !closed;

  function close() {
    setClosed(true);
    // Not saved (offline): it is shown again on the next visit.
    void welcomed({}).catch(() => undefined);
  }

  useEffect(() => {
    if (!open) return;
    button.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-ink/60 p-4 backdrop-blur-sm">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        {CONFETTI.map((style, i) => (
          <span key={i} className="confetti" style={style} />
        ))}
      </div>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="plus-welcome-title"
        className="menu-pop relative my-auto w-full max-w-md rounded-2xl border border-caramel/60 bg-surface p-6 text-center shadow-[0_30px_80px_-30px_rgba(15,25,57,0.7)] sm:p-8"
      >
        <PlusSeal className="mx-auto h-24 w-24 drop-shadow-[0_14px_24px_rgba(143,98,32,0.4)]" />
        <p className="mt-4 text-xs font-semibold uppercase tracking-[0.2em] text-caramel">{t("Booktions Plus")}</p>
        <h2 id="plus-welcome-title" className="mt-2 font-display text-3xl tracking-tight">
          {t("Tebrikler, Plus üyesisin!")}
        </h2>
        <p className="mt-2 text-sm text-muted">{t("Masan artık daha renkli. Sana açılanlar:")}</p>
        <ul className="mt-5 space-y-2.5 text-left text-sm" data-stagger>
          {PERKS.map(({ icon: Icon, label }) => (
            <li key={label} className="flex items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-caramel-soft text-caramel">
                <Icon aria-hidden="true" className="h-4 w-4" />
              </span>
              {t(label)}
            </li>
          ))}
        </ul>
        <div className="mt-7 flex flex-wrap justify-center gap-2.5">
          <button ref={button} type="button" onClick={close} className={buttonPrimary}>
            {t("Hadi yazalım")}
          </button>
          <Link href="/membership" onClick={close} className={buttonQuiet}>
            {t("Hepsine göz at")}
          </Link>
        </div>
      </div>
    </div>
  );
}
