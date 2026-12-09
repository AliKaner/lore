"use client";

import { Sparkles } from "lucide-react";
import SoonBadge from "@/components/SoonBadge";
import { AI_IMAGE_TEXT, type AiImageSubject } from "@/lib/aiImage";
import { useT } from "@/lib/i18n";
import { buttonSecondary, buttonSmall } from "@/lib/ui";

// How each variant looks: the button, and where its "Soon" tag sits.
const LOOK = {
  button: { button: `${buttonSecondary} ${buttonSmall}`, badge: "" },
  icon: {
    button: "inline-flex h-9 w-9 items-center justify-center rounded-full bg-surface text-foreground shadow-sm ring-2 ring-background [&>svg]:size-4",
    badge: "!-right-3 !-top-3.5 !px-1.5 !py-px !text-[8px]",
  },
  row: { button: "", badge: "!right-2 !top-1/2 !-translate-y-1/2" },
};

// Picture with AI. No image provider is connected yet, so this is drawn but
// cannot be pressed. `variant` fits it to where it sits beside an upload:
//   button  a small labelled button (the default)
//   icon    a round icon-only button, for a corner of a picture (the label is
//           its accessible name)
//   row     a row of a menu; `className` brings the menu's own row look
export default function AiImageButton({
  subject,
  variant = "button",
  className = "",
}: {
  subject: AiImageSubject;
  variant?: keyof typeof LOOK;
  className?: string;
}) {
  const t = useT();
  const { label, hint } = AI_IMAGE_TEXT[subject];
  const text = t(label);
  const look = LOOK[variant];
  const row = variant === "row";
  return (
    // The tooltip sits on the wrapper: a disabled button shows none in every browser.
    <div className={`relative ${row ? "w-full" : "inline-block"}`} title={t(hint)}>
      <button
        type="button"
        disabled
        aria-disabled="true"
        aria-label={variant === "icon" ? text : undefined}
        className={`${look.button} ${className} cursor-not-allowed opacity-70`}
      >
        <Sparkles aria-hidden="true" className={row ? "h-3.5 w-3.5 shrink-0 text-sapphire" : undefined} />
        {variant !== "icon" && text}
      </button>
      <SoonBadge className={look.badge} />
    </div>
  );
}
