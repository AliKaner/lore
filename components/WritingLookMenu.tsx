"use client";

import { useEffect, useRef, useState } from "react";
import { Type } from "lucide-react";
import {
  LOOK_FONTS,
  LOOK_LEADINGS,
  LOOK_SIZE,
  LOOK_WIDTHS,
  isDefaultLook,
  type WritingLook,
} from "@/lib/writingLook";
import { useI18n } from "@/lib/i18n";
import { usePopupPosition } from "@/lib/popupPosition";

const label = "px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted";

function Segmented<T extends string>({
  name,
  value,
  options,
  onChange,
}: {
  name: string;
  value: T;
  options: { id: T; label: string }[];
  onChange: (id: T) => void;
}) {
  const { t } = useI18n();
  return (
    <div role="radiogroup" aria-label={name} className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-accent-soft/50 p-1">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={value === option.id}
          onClick={() => onChange(option.id)}
          className={`rounded-lg px-2 py-1.5 text-sm transition-colors ${
            value === option.id ? "bg-surface font-medium text-foreground shadow-sm" : "text-muted hover:text-foreground"
          }`}
        >
          {t(option.label)}
        </button>
      ))}
    </div>
  );
}

// The look of the writing sheet: typeface, size, spacing, width, paragraphs.
export default function WritingLookMenu({
  look,
  onChange,
  onReset,
  applies,
}: {
  look: WritingLook;
  onChange: (patch: Partial<WritingLook>) => void;
  onReset: () => void;
  // False in the page view and the editorial mode, which set their own type.
  applies: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { t, num } = useI18n();
  const boxRef = useRef<HTMLDivElement>(null);
  const popupPosition = usePopupPosition(boxRef, open, 352);
  const changed = !isDefaultLook(look);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        title={t("Yazı görünümü")}
        onClick={() => setOpen((o) => !o)}
        className={`relative inline-flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
          open || changed ? "bg-accent-soft/70 text-foreground" : "text-muted hover:bg-accent-soft/60 hover:text-foreground"
        }`}
      >
        <Type aria-hidden="true" className="h-4 w-4" />
        <span className="sr-only">{t("Yazı görünümü")}</span>
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={t("Yazı görünümü")}
          className="menu-pop fixed z-[60] max-h-[calc(100dvh-5rem)] w-[min(22rem,calc(100vw-1rem))] overflow-y-auto rounded-2xl border border-border bg-surface p-3 shadow-[0_24px_50px_-24px_rgba(15,25,57,0.45)]"
          style={{ ...popupPosition, transformOrigin: "100% 0" }}
        >
          {!applies && (
            <p className="mb-3 rounded-lg bg-caramel-soft/60 px-3 py-2 text-xs leading-snug text-foreground">
              {t("Sayfa görünümü ve editoryal mod kendi yazı düzenini kullanır; bu ayarlar düz yazı ekranında geçerli.")}
            </p>
          )}

          <p className={label}>{t("Yazı tipi")}</p>
          <select
            value={look.font}
            onChange={(event) => onChange({ font: event.target.value as WritingLook["font"] })}
            aria-label={t("Yazı tipi")}
            className="mb-3 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent"
          >
            {LOOK_FONTS.map((font) => (
              <option key={font.id} value={font.id}>
                {t(font.label)}
              </option>
            ))}
          </select>

          <label className="mb-3 block">
            <span className="flex items-baseline justify-between">
              <span className={label}>{t("Yazı boyutu")}</span>
              <span className="text-xs tabular-nums text-muted">{num(look.size)} px</span>
            </span>
            <input
              type="range"
              min={LOOK_SIZE.min}
              max={LOOK_SIZE.max}
              step={LOOK_SIZE.step}
              value={look.size}
              onChange={(event) => onChange({ size: Number(event.target.value) })}
              aria-label={t("Yazı boyutu")}
              className="w-full accent-[var(--accent)]"
            />
          </label>

          <p className={label}>{t("Satır aralığı")}</p>
          <div className="mb-3">
            <Segmented name={t("Satır aralığı")} value={look.leading} options={LOOK_LEADINGS} onChange={(leading) => onChange({ leading })} />
          </div>

          <p className={label}>{t("Sütun genişliği")}</p>
          <div className="mb-3">
            <Segmented name={t("Sütun genişliği")} value={look.width} options={LOOK_WIDTHS} onChange={(width) => onChange({ width })} />
          </div>

          <p className={label}>{t("Paragraf")}</p>
          <div className="mb-3">
            <Segmented
              name={t("Paragraf")}
              value={look.paragraph}
              options={[
                { id: "spaced", label: "Aralıklı" },
                { id: "indent", label: "Girintili" },
              ]}
              onChange={(paragraph) => onChange({ paragraph })}
            />
          </div>

          <p className={label}>{t("Hizalama")}</p>
          <div className="mb-3">
            <Segmented
              name={t("Hizalama")}
              value={look.align}
              options={[
                { id: "left", label: "Sola yaslı" },
                { id: "justify", label: "İki yana yaslı" },
              ]}
              onChange={(align) => onChange({ align })}
            />
          </div>

          <button
            type="button"
            disabled={!changed}
            onClick={onReset}
            className="w-full rounded-lg border border-border px-3 py-2 text-sm text-muted transition-colors hover:border-border-hover hover:text-foreground disabled:opacity-40"
          >
            {t("Varsayılana dön")}
          </button>
        </div>
      )}
    </div>
  );
}
