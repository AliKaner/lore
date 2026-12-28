"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Check, FileText, Folder, X } from "lucide-react";
import ProjectIcon, { recordIcon, useRecordInfo } from "@/components/ProjectIcon";
import { useI18n } from "@/lib/i18n";
import { COLOR_INFO, ICON_COMPONENTS, PRESET_INFO, PROJECT_COLORS, PROJECT_ICONS, PROJECT_PRESETS, colorHex } from "@/lib/projectStyle";
import type { ProjectPreset } from "@/convex/projectStyle";
import type { TreeItem } from "@/lib/projectTree";
import { iconButton } from "@/lib/ui";

export type StylePatch = { color?: string | null; icon?: string | null; preset?: string | null };

export function Shell({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const { t } = useI18n();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  // On the page itself, so the folders column and the toolbar can't stack over it.
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-ink/30 px-4 py-[8vh] backdrop-blur-[2px]" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className="menu-pop w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_30px_80px_-30px_rgba(15,25,57,0.6)]">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <h2 className="min-w-0 truncate font-display text-2xl">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t("Kapat")} className={`${iconButton} -mr-2`}>
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

const label = "text-xs font-semibold uppercase tracking-[0.12em] text-muted";

// Colour, icon and (for a folder) kind of one item. Every click applies at once.
export function StyleDialog({ item, onStyle, onClose }: { item: TreeItem; onStyle: (patch: StylePatch) => void; onClose: () => void }) {
  const { t } = useI18n();
  const recordInfo = useRecordInfo();
  const isFolder = item.type === "folder";
  const tint = colorHex(item.color);
  return (
    <Shell title={isFolder ? t("Klasörü özelleştir") : t("Belgeyi özelleştir")} onClose={onClose}>
      <div className="flex items-center gap-3 rounded-xl border border-border bg-background px-4 py-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: tint ? `${tint}22` : undefined, color: tint ?? undefined }}>
          <ProjectIcon icon={item.icon} color={item.color} fallback={isFolder ? Folder : item.record ? recordIcon(item.record) : FileText} className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1 truncate font-medium">{item.title}</span>
        {item.record && <span className="shrink-0 rounded-full bg-accent-soft/70 px-2 py-0.5 text-xs text-muted">{recordInfo(item.record).label}</span>}
      </div>

      {isFolder && (
        <section className="mt-5">
          <h3 className={label}>{t("Klasör türü")}</h3>
          <p className="mt-1 text-xs text-muted">{t("Bu klasöre eklediğin yeni belgeler o türden gerçek kayıt olur (araştırma ve fikirlerde türün başlıklarıyla açılan metin).")}</p>
          <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
            <li>
              <button
                type="button"
                aria-pressed={!item.preset}
                onClick={() => onStyle({ preset: null })}
                className={`flex h-10 w-full items-center gap-2 rounded-lg border px-3 text-left text-sm transition-colors ${!item.preset ? "border-accent bg-accent-soft/60" : "border-border hover:border-border-hover"}`}
              >
                <Folder aria-hidden="true" className="h-4 w-4 shrink-0 text-muted" /> {t("Genel")}
              </button>
            </li>
            {PROJECT_PRESETS.map((id) => {
              const info = PRESET_INFO[id];
              const Icon = ICON_COMPONENTS[info.icon];
              const on = item.preset === id;
              return (
                <li key={id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    title={t(info.hint)}
                    onClick={() => onStyle({ preset: id, icon: info.icon, color: info.color })}
                    className={`flex h-10 w-full items-center gap-2 rounded-lg border px-3 text-left text-sm transition-colors ${on ? "border-accent bg-accent-soft/60" : "border-border hover:border-border-hover"}`}
                  >
                    <Icon aria-hidden="true" className="h-4 w-4 shrink-0" style={{ color: COLOR_INFO[info.color].hex }} /> {t(info.label)}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="mt-5">
        <h3 className={label}>{t("Renk")}</h3>
        <ul className="mt-2 flex flex-wrap gap-2">
          <li>
            <button
              type="button"
              aria-label={t("Renksiz")}
              title={t("Renksiz")}
              aria-pressed={!item.color}
              onClick={() => onStyle({ color: null })}
              className={`flex h-8 w-8 items-center justify-center rounded-full border text-muted ${!item.color ? "border-accent ring-2 ring-accent/40" : "border-border"}`}
            >
              <X aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </li>
          {PROJECT_COLORS.map((id) => (
            <li key={id}>
              <button
                type="button"
                aria-label={t(COLOR_INFO[id].label)}
                title={t(COLOR_INFO[id].label)}
                aria-pressed={item.color === id}
                onClick={() => onStyle({ color: id })}
                style={{ backgroundColor: COLOR_INFO[id].hex }}
                className={`flex h-8 w-8 items-center justify-center rounded-full text-white transition-transform hover:scale-110 ${item.color === id ? "ring-2 ring-foreground/50 ring-offset-2 ring-offset-surface" : ""}`}
              >
                {item.color === id && <Check aria-hidden="true" className="h-4 w-4" />}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-5">
        <h3 className={label}>{t("Simge")}</h3>
        <ul className="mt-2 grid grid-cols-8 gap-1.5">
          <li>
            <button
              type="button"
              aria-label={t("Varsayılan simge")}
              title={t("Varsayılan simge")}
              aria-pressed={!item.icon}
              onClick={() => onStyle({ icon: null })}
              className={`flex h-9 w-full items-center justify-center rounded-lg border text-muted ${!item.icon ? "border-accent bg-accent-soft/60" : "border-border hover:border-border-hover"}`}
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </li>
          {PROJECT_ICONS.map((id) => {
            const Icon = ICON_COMPONENTS[id];
            const on = item.icon === id;
            return (
              <li key={id}>
                <button
                  type="button"
                  aria-label={id}
                  aria-pressed={on}
                  onClick={() => onStyle({ icon: id })}
                  className={`flex h-9 w-full items-center justify-center rounded-lg border transition-colors ${on ? "border-accent bg-accent-soft/60" : "border-border hover:border-border-hover"}`}
                >
                  <Icon aria-hidden="true" className="h-4 w-4" style={{ color: tint ?? undefined }} />
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </Shell>
  );
}

// Ready-made folders: pick a kind and get a folder dressed for it.
export function PresetDialog({ onPick, onClose }: { onPick: (preset: ProjectPreset) => void; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Shell title={t("Hazır klasör")} onClose={onClose}>
      <p className="text-sm text-muted">{t("Bir tür seç: klasör rengi ve simgesiyle gelir; içine eklediğin belgeler o türden gerçek kayıt olur (araştırma ve fikirlerde türün başlıklarıyla açılan metin).")}</p>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {PROJECT_PRESETS.map((id) => {
          const info = PRESET_INFO[id];
          const Icon = ICON_COMPONENTS[info.icon];
          const hex = COLOR_INFO[info.color].hex;
          return (
            <li key={id}>
              <button type="button" onClick={() => onPick(id)} className="flex h-full w-full items-start gap-3 rounded-xl border border-border p-3 text-left transition-colors hover:border-accent hover:bg-accent-soft/40">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: `${hex}22`, color: hex }}>
                  <Icon aria-hidden="true" className="h-5 w-5" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{t(info.label)}</span>
                  <span className="mt-0.5 block text-xs leading-snug text-muted">{t(info.hint)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Shell>
  );
}
