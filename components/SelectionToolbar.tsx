"use client";

import { Check, Quote, SpellCheck, StickyNote, Underline } from "lucide-react";
import type { MarkColor } from "@/convex/markColors";
import FloatingBox from "@/components/FloatingBox";
import MarkColorDots from "@/components/MarkColorDots";
import { useI18n } from "@/lib/i18n";
import type { FloatingAnchor } from "@/lib/floatingPosition";
import { MARK_LOOK } from "@/lib/markColors";

// What a reader can do with words they have just selected: underline exactly
// those words, leave a post-it on them, or turn them into a quote card. One
// click each; the colour dots choose the colour of the underline and of the
// post-it. It floats at the selection, above it with a mouse and below it on
// a touch screen (where the browser's own menu sits above).

const action =
  "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-medium transition-colors duration-150 hover:bg-on-ink/15 active:bg-on-ink/25 disabled:pointer-events-none disabled:opacity-40 pointer-coarse:h-10 [&>svg]:size-4 [&>svg]:shrink-0";

export default function SelectionToolbar({
  anchor,
  touch,
  color,
  onColor,
  underlined,
  tooLong,
  onUnderline,
  onPostit,
  onCard,
  onTypo,
}: {
  anchor: FloatingAnchor;
  touch: boolean;
  color: MarkColor;
  onColor: (color: MarkColor) => void;
  underlined: boolean;
  tooLong: boolean;
  onUnderline: () => void;
  onPostit: () => void;
  onCard: () => void;
  onTypo?: () => void;
}) {
  const { t } = useI18n();
  const tooLongHint = tooLong ? t("Seçim en fazla 400 karakter olabilir.") : undefined;
  return (
    <FloatingBox anchor={anchor} prefer={touch ? "below" : "above"} gap={touch ? 40 : 10}>
      <div
        role="toolbar"
        aria-label={t("Seçili metin için")}
        // Pressing a tool must not drop the selection it works on.
        onMouseDown={(event) => event.preventDefault()}
        className="menu-pop !max-w-[calc(100vw-1rem)] flex select-none flex-wrap items-center justify-center gap-0.5 rounded-xl bg-ink p-1 text-on-ink shadow-[0_14px_34px_-12px_rgba(15,25,57,0.7)] ring-1 ring-on-ink/15"
      >
        <button type="button" onClick={onUnderline} disabled={tooLong && !underlined} title={tooLongHint} className={`${action} ${underlined ? "bg-on-ink/20" : ""}`}>
          <Underline aria-hidden="true" style={{ color: MARK_LOOK[color].color }} />
          {underlined ? t("Çizgiyi kaldır") : t("Altını çiz")}
          {underlined && <Check aria-hidden="true" className="!size-3" />}
        </button>
        <span aria-hidden="true" className="mx-1 h-5 w-px bg-on-ink/25" />
        <div className="px-1">
          <MarkColorDots value={color} onChange={onColor} label={t("Renk")} onInk />
        </div>
        <span aria-hidden="true" className="mx-1 h-5 w-px bg-on-ink/25" />
        <button type="button" onClick={onPostit} disabled={tooLong} title={tooLongHint ?? t("Post-it bırak")} aria-label={t("Post-it bırak")} className={action}>
          <StickyNote aria-hidden="true" />
          <span className="max-sm:hidden">{t("Post-it bırak")}</span>
        </button>
        <button type="button" onClick={onCard} title={t("Alıntı kartı")} aria-label={t("Alıntı kartı")} className={action}>
          <Quote aria-hidden="true" />
          <span className="max-sm:hidden">{t("Alıntı kartı")}</span>
        </button>
        {onTypo && (
          <button type="button" onClick={onTypo} disabled={tooLong} title={tooLongHint ?? t("Yazım hatası bildir")} aria-label={t("Yazım hatası bildir")} className={action}>
            <SpellCheck aria-hidden="true" />
            <span className="max-sm:hidden">{t("Yazım hatası bildir")}</span>
          </button>
        )}
      </div>
    </FloatingBox>
  );
}
