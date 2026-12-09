"use client";

import { useState } from "react";
import { X } from "lucide-react";
import type { MarkColor } from "@/convex/markColors";
import MarkColorDots from "@/components/MarkColorDots";
import { useI18n } from "@/lib/i18n";
import { MARK_LOOK } from "@/lib/markColors";
import { buttonPrimary, buttonQuiet, buttonSmall, iconButton, inputBase } from "@/lib/ui";

// Writing a post-it for some words: pick its colour (right here, large and
// labelled), give it a name, add a few words if you like. The panel is paper
// in the colour chosen, so you see what you are leaving.
export default function PostitComposer({
  quote,
  color,
  onColor,
  busy,
  onSave,
  onClose,
}: {
  quote: string;
  color: MarkColor;
  onColor: (color: MarkColor) => void;
  busy: boolean;
  onSave: (note: { name: string; body: string }) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const canSave = !busy && name.trim().length > 0;
  const save = () => canSave && onSave({ name, body });

  return (
    <div
      role="dialog"
      aria-label={t("Post-it bırak")}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) save();
      }}
      className={`menu-pop w-[min(19rem,calc(100vw-1rem))] rounded-2xl border-2 p-4 shadow-[0_20px_50px_-24px_rgba(15,25,57,0.6)] ${MARK_LOOK[color].paper}`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="line-clamp-2 flex-1 border-l-2 pl-2 text-xs italic text-foreground/70" style={{ borderColor: MARK_LOOK[color].color }}>
          {quote}
        </p>
        <button type="button" onClick={onClose} aria-label={t("Kapat")} className={`${iconButton} -mr-2 -mt-2 !h-8 !w-8`}>
          <X aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="mt-3">
        <MarkColorDots value={color} onChange={onColor} label={t("Postitin rengi")} large />
      </div>
      <input
        autoFocus
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder={t("Ad ver (ör. güzel replik)")}
        aria-label={t("Postitin adı")}
        maxLength={60}
        className={`${inputBase} mt-3 !py-1.5`}
      />
      <textarea
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder={t("İstersen birkaç kelime ekle…")}
        aria-label={t("Postitin metni")}
        rows={2}
        maxLength={600}
        className={`${inputBase} mt-2 resize-none !py-1.5`}
      />
      <div className="mt-3 flex items-center justify-end gap-2">
        <button type="button" onClick={onClose} className={`${buttonQuiet} ${buttonSmall}`}>
          {t("Vazgeç")}
        </button>
        <button type="button" disabled={!canSave} onClick={save} className={`${buttonPrimary} ${buttonSmall}`}>
          {t("Postiti bırak")}
        </button>
      </div>
    </div>
  );
}
