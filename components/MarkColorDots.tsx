"use client";

import { useQuery } from "convex/react";
import { Check, Lock } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { MARK_COLORS, isPlusColor, type MarkColor } from "@/convex/markColors";
import { useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import { MARK_LOOK } from "@/lib/markColors";

type Props = {
  label: string;
  onInk?: boolean;
  large?: boolean;
} & (
  | { value: MarkColor; onChange: (color: MarkColor) => void; own?: undefined }
  // A bookmark: its look has a colour of its own (null), and any other is Plus.
  | { value: MarkColor | null; onChange: (color: MarkColor | null) => void; own: string }
);

// The colour choice for an underline, a post-it or a bookmark: a row of round
// swatches, a finger-sized target on touch screens. Colours that come with
// Plus show a lock to everyone else. `onInk` is for the dark toolbar.
export default function MarkColorDots({ value, onChange, label, onInk = false, large = false, own }: Props) {
  const { t } = useI18n();
  const showToast = useToast();
  const isPlus = useQuery(api.plus.mine, {})?.isPlus === true;
  const choices: (MarkColor | null)[] = own === undefined ? MARK_COLORS : [null, ...MARK_COLORS];
  return (
    <div role="radiogroup" aria-label={label} className={`flex flex-wrap items-center ${large ? "gap-2" : "gap-1.5"}`}>
      {choices.map((id) => {
        const chosen = value === id;
        const locked = !isPlus && id !== null && (own !== undefined || isPlusColor(id));
        const name = id === null ? t("Ayracın kendi rengi") : t(MARK_LOOK[id].label);
        const title = locked ? `${name} · Plus` : name;
        return (
          <button
            key={id ?? "own"}
            type="button"
            role="radio"
            aria-checked={chosen}
            aria-label={title}
            title={title}
            onClick={() => {
              if (locked) showToast(t("Bu renk Booktions Plus üyelerine özel."));
              else (onChange as (color: MarkColor | null) => void)(id);
            }}
            style={{ backgroundColor: id === null ? own : MARK_LOOK[id].color }}
            className={`inline-flex shrink-0 items-center justify-center rounded-full text-ink transition-transform duration-150 hover:scale-110 active:scale-90 ${
              large ? "h-7 w-7" : "h-5 w-5 pointer-coarse:h-7 pointer-coarse:w-7"
            } ${locked ? "opacity-60" : ""} ${chosen ? `ring-2 ring-offset-2 ${onInk ? "ring-on-ink ring-offset-ink" : "ring-foreground/70 ring-offset-surface"}` : ""}`}
          >
            {chosen && <Check aria-hidden="true" className={large ? "h-4 w-4" : "h-3 w-3"} strokeWidth={3} />}
            {!chosen && locked && <Lock aria-hidden="true" className="h-3 w-3" />}
          </button>
        );
      })}
    </div>
  );
}
