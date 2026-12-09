"use client";

import { Check } from "lucide-react";
import { MARK_COLORS, type MarkColor } from "@/convex/markColors";
import { useI18n } from "@/lib/i18n";
import { MARK_LOOK } from "@/lib/markColors";

// The colour choice for an underline or a post-it: a row of round swatches,
// a finger-sized target on touch screens. `onInk` is for the dark toolbar.
export default function MarkColorDots({
  value,
  onChange,
  label,
  onInk = false,
  large = false,
}: {
  value: MarkColor;
  onChange: (color: MarkColor) => void;
  label: string;
  onInk?: boolean;
  large?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div role="radiogroup" aria-label={label} className={`flex items-center ${large ? "gap-2.5" : "gap-1.5"}`}>
      {MARK_COLORS.map((id) => {
        const chosen = value === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={chosen}
            aria-label={t(MARK_LOOK[id].label)}
            title={t(MARK_LOOK[id].label)}
            onClick={() => onChange(id)}
            style={{ backgroundColor: MARK_LOOK[id].color }}
            className={`inline-flex shrink-0 items-center justify-center rounded-full text-ink transition-transform duration-150 hover:scale-110 active:scale-90 ${
              large ? "h-8 w-8" : "h-5 w-5 pointer-coarse:h-7 pointer-coarse:w-7"
            } ${chosen ? `ring-2 ring-offset-2 ${onInk ? "ring-on-ink ring-offset-ink" : "ring-foreground/70 ring-offset-surface"}` : ""}`}
          >
            {chosen && <Check aria-hidden="true" className={large ? "h-4 w-4" : "h-3 w-3"} strokeWidth={3} />}
          </button>
        );
      })}
    </div>
  );
}
