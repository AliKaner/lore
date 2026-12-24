"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Keyboard } from "lucide-react";
import { playKey, preloadSound } from "@/lib/typingSounds";
import { CARRIAGE_STYLES, SOUNDS, isPlusSound, type CarriageStyle, type WritingModes } from "@/lib/writingModes";
import { CARRIAGES } from "@/components/TypewriterCarriage";
import { useRouter } from "next/navigation";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { useT } from "@/lib/i18n";
import { usePopupPosition } from "@/lib/popupPosition";
import { iconButton } from "@/lib/ui";

type PrimaryMode = "typewriter" | "focus" | "arcade" | "editorial" | "zen";

const PRIMARY_MODES: { id: PrimaryMode; label: string; hint: string }[] = [
  { id: "typewriter", label: "Daktilo", hint: "Yazdığın satır ekranda hep aynı yerde durur, yazı yukarı akar." },
  { id: "focus", label: "Odak", hint: "Yalnızca üzerinde çalıştığın paragraf belirgin kalır." },
  { id: "arcade", label: "Arcade modu", hint: "Her yeni kelimede +1 kazanırsın; yazı piksel oyun havasına bürünür." },
  { id: "editorial", label: "Editoryal mod", hint: "Baskı düzenini, bölüm başlangıçlarını ve kitap tipografisini hazırlamaya odaklanır." },
  { id: "zen", label: "Zen modu", hint: "Araç çubuğunu geri çeker, yazı alanını daraltır ve dikkatini metne bırakır." },
];

const selectClass =
  "w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground outline-none transition-colors hover:border-border-hover focus:border-accent";

// A native select can't draw colours, so the finishes get their own list, each
// with its swatch on the left.
function CarriagePicker({ value, onChange }: { value: CarriageStyle; onChange: (value: CarriageStyle) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const chosen = CARRIAGES[value] ?? CARRIAGES.auto;
  const swatch = (background: string) => <span aria-hidden="true" className="h-5 w-8 shrink-0 rounded border border-black/20" style={{ background }} />;
  return (
    <div className="mt-2.5">
      <button type="button" aria-haspopup="listbox" aria-expanded={open} aria-label={`${t("Daktilo modeli")}: ${t(chosen.label)}`} onClick={() => setOpen((o) => !o)} className={`${selectClass} flex items-center gap-3 text-left`}>
        {swatch(chosen.swatch)}
        <span className="flex-1">{t(chosen.label)}</span>
        <ChevronDown aria-hidden="true" className={`h-4 w-4 text-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div role="listbox" aria-label={t("Daktilo modeli")} className="mt-1 max-h-52 overflow-y-auto rounded-xl border border-border bg-background p-1">
          {CARRIAGE_STYLES.map((id) => (
            <button
              key={id}
              type="button"
              role="option"
              aria-selected={id === value}
              onClick={() => {
                onChange(id);
                setOpen(false);
              }}
              className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-1.5 text-left text-sm ${id === value ? "bg-accent-soft/70" : "hover:bg-accent-soft/40"}`}
            >
              {swatch(CARRIAGES[id].swatch)}
              {t(CARRIAGES[id].label)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Toggle({
  on,
  onChange,
  title,
  hint,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  title: string;
  hint: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={`group mb-1 flex w-full items-start gap-3 rounded-lg px-2.5 py-2.5 text-left transition-colors ${on ? "bg-accent-soft/50 ring-1 ring-accent/30" : "hover:bg-accent-soft/40"}`}
    >
      <span
        aria-hidden="true"
        className={`mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${on ? "bg-accent" : "bg-border-hover"}`}
      >
        <span className={`h-4 w-4 rounded-full bg-surface shadow transition-transform duration-300 ease-[cubic-bezier(0.34,1.3,0.64,1)] ${on ? "translate-x-4" : ""}`} />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs leading-snug text-muted">{hint}</span>
      </span>
    </button>
  );
}

// Mutually exclusive primary writing modes, independent writing assistants,
// and the typing sound selector.
export default function WritingModeMenu({
  modes,
  onChange,
}: {
  modes: WritingModes;
  onChange: (patch: Partial<WritingModes>) => void;
}) {
  const [open, setOpen] = useState(false);
  const t = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const popupPosition = usePopupPosition(boxRef, open, 352);
  const active = modes.typewriter || modes.focus || modes.arcade || modes.editorial || modes.zen || modes.sound !== "none";
  const primary: PrimaryMode | "none" = PRIMARY_MODES.find((mode) => modes[mode.id])?.id ?? "none";
  const selectPrimary = (mode: PrimaryMode | "none") => {
    onChange({
      typewriter: mode === "typewriter",
      focus: mode === "focus",
      arcade: mode === "arcade",
      editorial: mode === "editorial",
      zen: mode === "zen",
    });
  };
  const currentSound = SOUNDS.find((sound) => sound.id === modes.sound) ?? SOUNDS[0];
  const router = useRouter();
  const isPlus = useQuery(api.plus.mine, {})?.isPlus === true;
  const selectSound = (id: WritingModes["sound"]) => {
    // The richer sounds come with Plus: the choice leads to the membership page.
    if (isPlusSound(id) && !isPlus) {
      router.push("/membership?for=sound");
      return;
    }
    onChange({ sound: id });
    preloadSound(id);
    // A taste of it, so the choice is heard, not guessed.
    if (id !== "none") {
      [0, 110, 200, 330].forEach((ms, i) => window.setTimeout(() => playKey(id, i === 2 ? "space" : "char", modes.volume), ms));
    }
  };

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
        title={t("Yazma modu ve sesler")}
        onClick={() => {
          setOpen((o) => !o);
          preloadSound(modes.sound);
        }}
        className={`${iconButton} relative ${open || active ? "!bg-accent-soft/70 !text-foreground" : ""}`}
      >
        <Keyboard aria-hidden="true" className="h-4 w-4" />
        <span className="sr-only">{t("Yazma modu")}</span>
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={t("Yazma modu")}
          className="menu-pop fixed z-[60] max-h-[calc(100dvh-5rem)] w-[min(22rem,calc(100vw-1rem))] overflow-y-auto rounded-2xl border border-border bg-surface p-2 shadow-[0_24px_50px_-24px_rgba(15,25,57,0.45)]"
          style={{ ...popupPosition, transformOrigin: "100% 0" }}
        >
          <p className="px-2.5 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">{t("Ana yazma modu")}</p>
          <p className="px-2.5 pb-1 text-xs leading-snug text-muted">{t("Daktilo, odak, arcade, editoryal veya zen modlarından yalnızca biri açık olabilir.")}</p>
          <div className="px-2.5 pb-3">
            <select
              value={primary}
              onChange={(event) => selectPrimary(event.target.value as PrimaryMode | "none")}
              aria-label={t("Ana yazma modu")}
              className={selectClass}
            >
              <option value="none">{t("Yok")}</option>
              {PRIMARY_MODES.map((mode) => (
                <option key={mode.id} value={mode.id}>
                  {t(mode.label)}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs leading-snug text-muted">
              {primary === "none" ? "" : t(PRIMARY_MODES.find((mode) => mode.id === primary)!.hint)}
            </p>
            {modes.typewriter && <CarriagePicker value={modes.carriage ?? "auto"} onChange={(carriage) => onChange({ carriage })} />}
          </div>
          <div className="my-1.5 h-px bg-border" />
          <p className="px-2.5 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">{t("Yazı yardımcıları")}</p>
          <Toggle
            on={modes.complete}
            onChange={(complete) => onChange({ complete })}
            title={t("Kelime tamamlama")}
            hint={t("Yazdığın kelimenin devamı soluk görünür, Tab ile alırsın. Önce kendi kelimelerin ve karakterlerin gelir.")}
          />
          <Toggle
            on={modes.spell}
            onChange={(spell) => onChange({ spell })}
            title={t("Yazım denetimi")}
            hint={t("Sözlükte olmayan kelimelerin altı dalgalı çizilir; tıklayınca öneriler çıkar. Karakter adları işaretlenmez.")}
          />
          <Toggle
            on={modes.poetry}
            onChange={(poetry) => onChange({ poetry })}
            title={t("Şiir yardımcısı")}
            hint={t("Şiirlerde ve düzyazı içindeki şiir bloklarında her dizenin hecesini ve uyağını, kıtanın uyak düzenini gösterir.")}
          />
          <div className="my-1.5 h-px bg-border" />
          <p className="px-2.5 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">{t("Yazma sesi")}</p>
          <div className="px-2.5 pb-2">
            <select
              value={modes.sound}
              onChange={(event) => selectSound(event.target.value as WritingModes["sound"])}
              aria-label={t("Yazma sesi")}
              className={selectClass}
            >
              {SOUNDS.map((sound) => (
                <option key={sound.id} value={sound.id}>
                  {t(sound.label)}
                  {sound.plus && !isPlus ? ` · ${t("Plus")}` : ""}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs leading-snug text-muted">{t(currentSound.hint)}</p>
          </div>
          {modes.sound !== "none" && (
            <label className="flex items-center gap-3 px-2.5 pb-2 pt-3 text-xs text-muted">
              {t("Ses")}
              <span className="tabular-nums">{Math.round(modes.volume * 100)}%</span>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={modes.volume}
                onChange={(event) => onChange({ volume: Number(event.target.value) })}
                onPointerUp={() => playKey(modes.sound, "char", modes.volume)}
                className="flex-1 accent-[var(--accent)]"
                aria-label={t("Ses düzeyi")}
              />
            </label>
          )}
        </div>
      )}
    </div>
  );
}
