"use client";

import { useEffect, useRef, useState } from "react";
import { EDITORIAL_FONTS, useEditorialSettings, type ChapterBreak, type EditorialFont } from "@/lib/editorial";
import { usePopupPosition } from "@/lib/popupPosition";
import { useT } from "@/lib/i18n";
import { iconButton } from "@/lib/ui";

export default function EditorialSettings() {
  const [open, setOpen] = useState(false);
  const [settings, change] = useEditorialSettings();
  const t = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const popupPosition = usePopupPosition(boxRef, open, 320);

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
        aria-haspopup="dialog"
        aria-expanded={open}
        title={t("Editoryal ayarlar")}
        aria-label={t("Editoryal ayarlar")}
        onClick={() => setOpen((value) => !value)}
        className={`${iconButton} ${open ? "!bg-accent-soft/70 !text-foreground" : ""}`}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 5.5h12M4 10h12M4 14.5h7" />
          <path d="M13.5 12.5v4M11.5 14.5h4" />
        </svg>
      </button>
      {open && (
        <div role="dialog" aria-label={t("Editoryal ayarlar")} className="menu-pop fixed z-[60] max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-2xl border border-border bg-surface p-3 shadow-[0_24px_50px_-24px_rgba(15,25,57,0.45)]" style={{ ...popupPosition, transformOrigin: "100% 0" }}>
          <div className="mb-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">{t("Editoryal düzen")}</p>
            <p className="mt-1 text-xs leading-snug text-muted">{t("Baskı öncesi sayfa, bölüm ve tipografi ayarları.")}</p>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-4">
            <label className="text-xs text-muted">
              {t("Metin fontu")}
              <select value={settings.bodyFont} onChange={(event) => change({ bodyFont: event.target.value as EditorialFont })} className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground outline-none transition-colors hover:border-border-hover focus:border-accent">
                {EDITORIAL_FONTS.map((font) => <option key={font.id} value={font.id}>{t(font.label)}</option>)}
              </select>
            </label>
            <label className="text-xs text-muted">
              {t("Bölüm başlığı fontu")}
              <select value={settings.titleFont} onChange={(event) => change({ titleFont: event.target.value as EditorialFont })} className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground outline-none transition-colors hover:border-border-hover focus:border-accent">
                {EDITORIAL_FONTS.map((font) => <option key={font.id} value={font.id}>{t(font.label)}</option>)}
              </select>
            </label>
            <label className="text-xs text-muted">
              {t("Yazı boyu")} · {settings.fontSize} pt
              <input type="range" min="9" max="16" step="0.5" value={settings.fontSize} onChange={(event) => change({ fontSize: Number(event.target.value) })} className="mt-2 w-full accent-[var(--accent)]" />
            </label>
            <label className="text-xs text-muted">
              {t("Satır aralığı")} · {settings.lineHeight.toFixed(2)}
              <input type="range" min="1.35" max="2.2" step="0.05" value={settings.lineHeight} onChange={(event) => change({ lineHeight: Number(event.target.value) })} className="mt-2 w-full accent-[var(--accent)]" />
            </label>
            <label className="text-xs text-muted">
              {t("Başlık boyu")} · {settings.titleSize.toFixed(2)}em
              <input type="range" min="1.5" max="3.5" step="0.05" value={settings.titleSize} onChange={(event) => change({ titleSize: Number(event.target.value) })} className="mt-2 w-full accent-[var(--accent)]" />
            </label>
            <label className="text-xs text-muted">
              {t("Bölüm geçişi")}
              <select value={settings.chapterBreak} onChange={(event) => change({ chapterBreak: event.target.value as ChapterBreak })} className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground outline-none transition-colors hover:border-border-hover focus:border-accent">
                <option value="page">{t("Yeni sayfadan başla")}</option>
                <option value="flow">{t("Akışta devam et")}</option>
              </select>
            </label>
          </div>
          <div className="mt-4 space-y-2.5 border-t border-border pt-4 text-xs">
            <label className="flex items-center gap-2"><input type="checkbox" checked={settings.openingOrnament} onChange={(event) => change({ openingOrnament: event.target.checked })} className="accent-[var(--accent)]" />{t("Bölüm başında süs SVG'si")}</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={settings.closingOrnament} onChange={(event) => change({ closingOrnament: event.target.checked })} className="accent-[var(--accent)]" />{t("Bölüm sonunda süs SVG'si")}</label>
          </div>
        </div>
      )}
    </div>
  );
}
