"use client";

import { Sparkles } from "lucide-react";
import SoonBadge from "@/components/SoonBadge";
import { useT } from "@/lib/i18n";
import { buttonSecondary, buttonSmall } from "@/lib/ui";

// Picture from the description with AI. No image provider is connected yet, so
// this is drawn but cannot be pressed.
export default function AiPortraitButton() {
  const t = useT();
  return (
    <div className="relative inline-block">
      <button
        type="button"
        disabled
        aria-disabled="true"
        title={t("Yakında: yazdığın tanımdan görsel üretilecek")}
        className={`${buttonSecondary} ${buttonSmall} cursor-not-allowed opacity-70`}
      >
        <Sparkles aria-hidden="true" />
        {t("AI ile görsel üret")}
      </button>
      <SoonBadge />
    </div>
  );
}
