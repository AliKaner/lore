"use client";

import { useEffect } from "react";
import { Check, Trash2 } from "lucide-react";
import type { Id } from "@/convex/_generated/dataModel";
import type { MarkColor } from "@/convex/markColors";
import FloatingBox from "@/components/FloatingBox";
import MarkColorDots from "@/components/MarkColorDots";
import { useI18n } from "@/lib/i18n";
import type { FloatingAnchor } from "@/lib/floatingPosition";
import { MARK_LOOK } from "@/lib/markColors";
import { buttonQuiet, buttonSmall } from "@/lib/ui";

// What a reader's own underline or post-it says when they click it (or the
// post-it's pin): its words and colour, and the way to take it off again.

export type OpenMark = { range: Range; text: string; color: MarkColor } & (
  | { kind: "quote"; id: Id<"quotes"> }
  | { kind: "postit"; id: Id<"postits">; name: string; body: string | undefined }
);

export default function MarkPopover({
  mark,
  anchor,
  onRecolor,
  onRemove,
  onClose,
}: {
  mark: OpenMark;
  anchor: FloatingAnchor;
  onRecolor: (color: MarkColor) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();

  // Clicking anywhere else, or Escape, puts it away (the pins toggle their
  // own note, so a press on one is left to them).
  useEffect(() => {
    const away = (event: PointerEvent) => {
      if (!(event.target as Element).closest("[data-mark-popover], [data-postit-pin]")) onClose();
    };
    const escape = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [onClose]);

  const remove = (
    <button type="button" onClick={onRemove} className={`${buttonQuiet} ${buttonSmall} !text-muted hover:!text-red-700`}>
      <Trash2 aria-hidden="true" /> {t("Kaldır")}
    </button>
  );

  return (
    <FloatingBox anchor={anchor} prefer="below" gap={8} data-mark-popover>
      {mark.kind === "postit" ? (
        <div
          role="dialog"
          aria-label={mark.name}
          className={`menu-pop w-[min(18rem,calc(100vw-1rem))] rounded-2xl border-2 p-4 shadow-[0_20px_50px_-24px_rgba(15,25,57,0.6)] ${MARK_LOOK[mark.color].paper}`}
        >
          <p className="flex items-center gap-2.5 font-display text-xl leading-snug">
            <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: MARK_LOOK[mark.color].color }} />
            {mark.name}
          </p>
          {mark.body && <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed">{mark.body}</p>}
          <p className="mt-2.5 line-clamp-3 border-l-2 pl-2.5 text-xs italic text-foreground/70" style={{ borderColor: MARK_LOOK[mark.color].color }}>
            “{mark.text}”
          </p>
          <div className="mt-2 flex justify-end">{remove}</div>
        </div>
      ) : (
        <div
          role="dialog"
          aria-label={t("Altı çizili")}
          className="menu-pop w-[min(18rem,calc(100vw-1rem))] rounded-2xl border border-border bg-surface p-3 shadow-[0_20px_50px_-24px_rgba(15,25,57,0.6)]"
        >
          <p className="line-clamp-2 border-l-2 pl-2 text-xs italic text-muted" style={{ borderColor: MARK_LOOK[mark.color].color }}>
            {mark.text}
          </p>
          <div className="mt-3 flex items-center justify-between gap-2">
            <MarkColorDots value={mark.color} onChange={onRecolor} label={t("Çizgi rengi")} />
            {remove}
          </div>
        </div>
      )}
    </FloatingBox>
  );
}

// A word of confirmation at the words just acted on, with the way back.
export function ActionNotice({ anchor, touch, label, onUndo }: { anchor: FloatingAnchor; touch: boolean; label: string; onUndo: () => void }) {
  const { t } = useI18n();
  return (
    <FloatingBox anchor={anchor} prefer={touch ? "below" : "above"} gap={touch ? 40 : 10}>
      <div
        role="status"
        className="menu-pop flex items-center gap-2 rounded-xl bg-ink py-1.5 pl-3 pr-1.5 text-xs text-on-ink shadow-[0_14px_34px_-12px_rgba(15,25,57,0.7)] ring-1 ring-on-ink/15"
      >
        <Check aria-hidden="true" className="h-3.5 w-3.5 text-caramel" />
        <span>{label}</span>
        <button type="button" onClick={onUndo} className="rounded-lg px-2.5 py-1 font-semibold underline underline-offset-2 hover:bg-on-ink/15 pointer-coarse:py-2">
          {t("Geri al")}
        </button>
      </div>
    </FloatingBox>
  );
}
