"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Hexagon } from "lucide-react";
import {
  COC_SKILLS,
  DND_ABILITIES,
  PF_ABILITIES,
  COC_CHARACTERISTICS,
  SHEET_BLOCKS,
  SHEET_KEY,
  SHEET_SYSTEMS,
  dndModifier,
  isSheetSystem,
  rowBonus,
  sheetNumber,
  sheetSummary,
  signed,
  type SheetBlock,
  type SheetField,
  type SheetSystem,
} from "@/convex/characterSheets";
import { useT } from "@/lib/i18n";
import { usePopupPosition } from "@/lib/popupPosition";

type Values = Record<string, string | undefined>;
type OnChange = (fields: Record<string, string>) => void;

const label = "text-[11px] text-muted";
const box = "rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm outline-none focus:border-accent";
const blockTitle = "text-[11px] font-semibold uppercase tracking-[0.16em] text-muted";

export function sheetOf(values: Values): SheetSystem | null {
  const value = values[SHEET_KEY];
  return isSheetSystem(value) ? value : null;
}

// The quiet corner switch: a story character by default, a game sheet on
// request. Switching keeps every value; only what is drawn changes. `compact`
// is the bare icon for a narrow row (a project's new-character form), which
// shows the system's short name once one is picked.
export function SheetPicker({ values, onChange, compact }: { values: Values; onChange: OnChange; compact?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  // Fixed to the viewport, so a scrolling or clipped panel can't cut it off.
  const popupPosition = usePopupPosition(boxRef, open, 288);
  const current = sheetOf(values);
  const short = SHEET_SYSTEMS.find((s) => s.id === current)?.short ?? t("Hikâye");

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!boxRef.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const options: { id: SheetSystem | ""; label: string; hint: string }[] = [
    { id: "", label: t("Hikâye karakteri"), hint: t("Yalnızca hikâye alanları") },
    ...SHEET_SYSTEMS.map((s) => ({ id: s.id, label: s.label, hint: t(s.hint) })),
  ];

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        title={t("Karakter sayfası")}
        aria-label={compact ? `${t("Karakter sayfası")}: ${short}` : undefined}
        onClick={() => setOpen((o) => !o)}
        className={
          compact
            ? `inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-xs transition-colors hover:bg-accent-soft ${current ? "font-semibold text-accent" : "text-muted hover:text-foreground"}`
            : "inline-flex h-7 items-center gap-1.5 rounded-full border border-border px-2.5 text-xs text-muted transition-colors hover:border-border-hover hover:text-foreground"
        }
      >
        <Hexagon aria-hidden="true" className="h-3.5 w-3.5" />
        {compact ? (
          current && <span>{short}</span>
        ) : (
          <>
            <span>
              {t("Sayfa")}: <span className="font-semibold text-foreground">{short}</span>
            </span>
            <ChevronDown aria-hidden="true" className="h-3 w-3" />
          </>
        )}
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label={t("Karakter sayfası")}
          style={{ ...popupPosition, transformOrigin: "100% 0" }}
          className={`menu-pop fixed z-[70] flex flex-col overflow-y-auto gap-0.5 rounded-2xl border border-border bg-surface p-2 shadow-[0_24px_50px_-24px_rgba(15,25,57,0.45)]`}
        >
          <span className={`${blockTitle} px-2.5 pb-1 pt-1.5`}>{t("Karakter sayfası")}</span>
          {options.map((option) => {
            const chosen = (current ?? "") === option.id;
            return (
              <button
                key={option.id || "story"}
                type="button"
                role="menuitemradio"
                aria-checked={chosen}
                onClick={() => {
                  onChange({ [SHEET_KEY]: option.id });
                  setOpen(false);
                }}
                className={`flex items-start gap-2 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-accent-soft/60 ${chosen ? "bg-accent-soft/70" : ""}`}
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm">{option.label}</span>
                  <span className="text-[11px] text-muted">{option.hint}</span>
                </span>
                {chosen && <Check aria-hidden="true" className="mt-0.5 h-4 w-4 text-accent" />}
              </button>
            );
          })}
          <p className="mt-1 border-t border-border px-2.5 pt-2 pb-1 text-[11px] leading-relaxed text-muted">
            {t("Hikâye alanları her sayfada kalır. Sayfayı değiştirmek girilen değerleri silmez.")}
          </p>
        </div>,
        document.body,
      )}
    </div>
  );
}

/* ---------- One field ---------- */

function FieldControl({ field, values, onChange, bare }: { field: SheetField; values: Values; onChange: OnChange; bare?: boolean }) {
  const t = useT();
  const value = values[field.key] ?? "";
  const name = t(field.label);
  switch (field.type) {
    case "text":
      return <input value={value} aria-label={name} maxLength={300} placeholder={field.placeholder ? t(field.placeholder) : "—"} onChange={(e) => onChange({ [field.key]: e.target.value })} className={`${box} w-full`} />;
    case "longtext":
      return <textarea value={value} aria-label={name} rows={3} maxLength={20_000} placeholder={field.placeholder ? t(field.placeholder) : undefined} onChange={(e) => onChange({ [field.key]: e.target.value })} className={`${box} w-full resize-y leading-relaxed`} />;
    case "number":
      return (
        <input
          type="number"
          inputMode="numeric"
          value={value}
          min={field.min}
          max={field.max}
          aria-label={name}
          placeholder="—"
          onChange={(e) => {
            const raw = e.target.value;
            if (raw === "" || /^-?\d+$/u.test(raw)) onChange({ [field.key]: raw });
          }}
          className={`${box} w-full ${bare ? "text-center" : ""}`}
        />
      );
    case "select":
      return (
        <select data-size="sm" value={value} aria-label={name} onChange={(e) => onChange({ [field.key]: e.target.value })} className={`${box} w-full`}>
          {field.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label === "—" ? "—" : t(option.label)}
            </option>
          ))}
        </select>
      );
    case "check":
      return (
        <input type="checkbox" checked={value === "1"} aria-label={name} onChange={(e) => onChange({ [field.key]: e.target.checked ? "1" : "" })} className="h-4 w-4 accent-[var(--accent)]" />
      );
    case "dots": {
      const n = sheetNumber(values, field.key, 0);
      return (
        <div role="radiogroup" aria-label={name} className="flex shrink-0 gap-1">
          {Array.from({ length: field.max }, (_, i) => i + 1).map((dot) => (
            <button
              key={dot}
              type="button"
              role="radio"
              aria-checked={n === dot}
              aria-label={`${name}: ${dot}`}
              // Clicking the last filled dot empties it.
              onClick={() => onChange({ [field.key]: dot === n ? String(dot - 1).replace(/^0$/u, "") : String(dot) })}
              className={`h-3.5 w-3.5 rounded-full border-[1.5px] border-accent transition-colors ${dot <= n ? "bg-accent" : "bg-transparent hover:bg-accent-soft"}`}
            />
          ))}
        </div>
      );
    }
  }
}

/* ---------- Blocks ---------- */

function abilityShort(system: SheetSystem, key: string): string {
  const id = key.split(".").pop();
  const list = system === "coc7" ? COC_CHARACTERISTICS : system === "pf2e" ? PF_ABILITIES : DND_ABILITIES;
  return list.find((a) => a.id === id)?.short ?? "";
}

function Abilities({ system, block, values, onChange }: { system: SheetSystem; block: Extract<SheetBlock, { type: "abilities" }>; values: Values; onChange: OnChange }) {
  const t = useT();
  return (
    <div className={`grid gap-2.5 ${block.fields.length > 6 ? "grid-cols-4" : "grid-cols-3 @lg:grid-cols-6"}`}>
      {block.fields.map((field) => {
        const n = sheetNumber(values, field.key, system === "pf2e" ? 0 : 10);
        const filled = (values[field.key] ?? "") !== "";
        return (
          <div key={field.key} className="flex flex-col items-center gap-1 rounded-xl border border-border bg-background px-2 pt-2.5 pb-2">
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted" title={t(field.label)}>
              {t(abilityShort(system, field.key))}
            </span>
            {system === "dnd2014" || system === "dnd2024" ? (
              <span className="font-display text-3xl leading-none" aria-label={t("Değiştirici")}>
                {filled ? signed(dndModifier(n)) : "—"}
              </span>
            ) : system === "coc7" ? (
              <span className="text-[11px] text-muted">{filled ? `${Math.floor(n / 2)} · ${Math.floor(n / 5)}` : "— · —"}</span>
            ) : null}
            <div className="w-16">
              <FieldControl field={field} values={values} onChange={onChange} bare />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Rows({ system, block, values, onChange }: { system: SheetSystem; block: Extract<SheetBlock, { type: "rows" }>; values: Values; onChange: OnChange }) {
  const t = useT();
  const coc = system === "coc7";
  return (
    <div className={`grid gap-x-6 ${block.rows.length > 8 ? "@2xl:grid-cols-2" : ""}`}>
      {block.rows.map((row) => {
        const bonus = rowBonus(system, row, values);
        const pct = coc ? sheetNumber(values, row.field.key, -1) : -1;
        const base = coc ? COC_SKILLS.find((s) => `coc.skill.${s.id}` === row.field.key)?.base : undefined;
        return (
          <div key={row.field.key} className="flex items-center gap-2.5 border-b border-border/60 py-1 text-sm last:border-b-0">
            {bonus !== null && <span className="w-9 shrink-0 text-right font-semibold tabular-nums">{signed(bonus)}</span>}
            <span className="min-w-0 flex-1 truncate">{t(row.field.label)}</span>
            {row.ability && <span className="text-[10px] uppercase text-muted">{t(abilityShort(system, `x.${row.ability}`))}</span>}
            {coc && (
              <span className="w-14 shrink-0 text-right text-[11px] text-muted tabular-nums">
                {pct >= 0 ? `${Math.floor(pct / 2)} / ${Math.floor(pct / 5)}` : base ? t("taban {base}", { base: /^\d+$/u.test(base) ? base : t(base) }) : ""}
              </span>
            )}
            <div className={row.field.type === "check" ? "" : coc ? "w-16" : "w-36 shrink-0"}>
              <FieldControl field={row.field} values={values} onChange={onChange} bare={coc} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Laid out by its own width (container queries), so it fits a full page,
// a project document and the narrow world panel alike. Without `onChange`
// it is read-only: a disabled fieldset turns every control off at once.
export function CharacterSheet({ system, values, onChange }: { system: SheetSystem; values: Values; onChange?: OnChange }) {
  const t = useT();
  const meta = SHEET_SYSTEMS.find((s) => s.id === system)!;
  const summary = sheetSummary(system, values);
  const change: OnChange = onChange ?? (() => {});
  return (
    <section aria-label={meta.label} className="@container">
      <fieldset disabled={!onChange} className="flex min-w-0 flex-col gap-7 [&_:disabled]:cursor-default [&_:disabled]:opacity-100">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-2">
        <h2 className="font-display text-2xl">{meta.label}</h2>
        {onChange && <span className="text-xs text-muted">{t("Değiştiriciler ve bonuslar kendiliğinden hesaplanır")}</span>}
      </div>
      {SHEET_BLOCKS[system].map((block, index) => (
        <div key={index} className="flex flex-col gap-3">
          {"title" in block && block.title && (
            <div className="flex items-baseline gap-3">
              <h3 className={blockTitle}>{t(block.title)}</h3>
              {block.type === "rows" && block.hint && <span className="text-[11px] text-muted">{t(block.hint)}</span>}
            </div>
          )}
          {block.type === "fields" && (
            <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 @xl:grid-cols-4">
              {block.fields.map((field) => (
                <label key={field.key} className={`flex gap-1 ${field.type === "check" ? "flex-row-reverse items-center justify-end gap-2 self-end pb-2" : "flex-col"}`}>
                  <span className={label}>{t(field.label)}</span>
                  <FieldControl field={field} values={values} onChange={change} />
                </label>
              ))}
            </div>
          )}
          {block.type === "abilities" && (
            <>
              <Abilities system={system} block={block} values={values} onChange={change} />
              {index === SHEET_BLOCKS[system].findIndex((b) => b.type === "abilities") && summary.length > 0 && (
                <div className="grid grid-cols-2 gap-2 @xl:grid-cols-4">
                  {summary.map((item) => (
                    <div key={item.label} className="flex flex-col rounded-xl bg-accent-soft/60 px-3 py-2">
                      <span className={label}>{t(item.label)}</span>
                      <span className="font-display text-2xl leading-tight tabular-nums">{item.value}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          {block.type === "rows" && <Rows system={system} block={block} values={values} onChange={change} />}
          {block.type === "dots" && (
            <div className="grid gap-x-8 gap-y-4 @lg:grid-cols-2 @2xl:grid-cols-3">
              {block.groups.map((group) => (
                <div key={group.title} className="flex flex-col gap-1.5">
                  <span className="text-sm font-medium">{t(group.title)}</span>
                  {group.fields.map((field) => (
                    // A ten-dot track (humanity, willpower) gets its own line under the name.
                    <div key={field.key} className={`flex gap-3 text-sm ${field.type === "dots" && field.max > 5 ? "flex-col gap-1" : "items-center justify-between"}`}>
                      <span className="min-w-0 truncate">{t(field.label)}</span>
                      <FieldControl field={field} values={values} onChange={change} />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
          {block.type === "notes" && (
            <div className="grid gap-3 @lg:grid-cols-2">
              {block.fields.map((field) => (
                <label key={field.key} className="flex flex-col gap-1">
                  <span className={label}>{t(field.label)}</span>
                  <FieldControl field={field} values={values} onChange={change} />
                </label>
              ))}
            </div>
          )}
        </div>
      ))}
      </fieldset>
    </section>
  );
}
