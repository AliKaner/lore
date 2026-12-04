"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import { Shuffle, Star, X } from "lucide-react";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { buttonPrimary, pillInactive } from "@/lib/ui";
import { useT } from "@/lib/i18n";
import {
  DEFAULT_RULES,
  PRESETS,
  generateNames,
  namesFromPack,
  parseAffixList,
  type Gender,
  type LanguagePack,
} from "@/lib/nameGenerator";

type Card = FunctionReturnType<typeof api.boards.list>[number];
type Mode = "pack" | "preset" | "custom";
const COUNT_OPTIONS = [6, 12, 20];

// The compact card on the side board: favourited names only (generated-but-
// unfavourited ones live solely in the open studio's own state and vanish
// the moment it's closed).
export function NamesCard({ card, onOpen }: { card: Card; onOpen: () => void }) {
  const t = useT();
  return (
    <div className="rounded-xl border border-border bg-surface px-3.5 py-3">
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">{t("İsim bulucu")}</p>
      {card.names.length === 0 ? (
        <p className="mt-1.5 text-sm text-muted">{t("Henüz favori isim yok.")}</p>
      ) : (
        <ul className="mt-1.5 flex flex-wrap gap-1.5">
          {card.names.slice(0, 8).map((name, i) => (
            <li key={i} className="rounded-full bg-accent-soft/60 px-2.5 py-1 text-xs">
              {name}
            </li>
          ))}
          {card.names.length > 8 && (
            <li className="px-1 py-1 text-xs text-muted">{t("+{n} daha", { n: card.names.length - 8 })}</li>
          )}
        </ul>
      )}
      <button
        type="button"
        onClick={onOpen}
        className="mt-2.5 w-full rounded-full border border-dashed border-border-hover py-1.5 text-sm text-muted transition-colors hover:border-accent hover:text-accent"
      >
        {t("İsim bul →")}
      </button>
    </div>
  );
}

function Rules(mode: Mode, presetId: string, custom: { vowels: string; consonants: string; affixes: string; min: number; max: number }) {
  if (mode === "preset") {
    return PRESETS.find((p) => p.id === presetId)?.rules ?? DEFAULT_RULES;
  }
  const vowels = custom.vowels
    .split(/[,\s]+/)
    .map((v) => v.trim())
    .filter(Boolean);
  const consonants = custom.consonants
    .split(/[,\s]+/)
    .map((v) => v.trim())
    .filter(Boolean);
  const { prefixes, middles, suffixes } = parseAffixList(custom.affixes);
  return {
    vowels: vowels.length > 0 ? vowels : DEFAULT_RULES.vowels,
    consonants: consonants.length > 0 ? consonants : DEFAULT_RULES.consonants,
    prefixes,
    middles,
    suffixes,
    minSyllables: custom.min,
    maxSyllables: custom.max,
  };
}

export function NameStudio({ card, onClose }: { card: Card; onClose: () => void }) {
  const update = useMutation(api.boards.update);
  const showToast = useToast();
  const t = useT();

  const [mode, setMode] = useState<Mode>("preset");
  const [pack, setPack] = useState<LanguagePack>("tr");
  const [gender, setGender] = useState<Gender | "all">("all");
  const [presetId, setPresetId] = useState(PRESETS[0].id);
  const [vowels, setVowels] = useState(DEFAULT_RULES.vowels.join(" "));
  const [consonants, setConsonants] = useState(DEFAULT_RULES.consonants.join(" "));
  const [affixes, setAffixes] = useState("");
  const [minSyllables, setMinSyllables] = useState(2);
  const [maxSyllables, setMaxSyllables] = useState(3);
  const [count, setCount] = useState(12);
  const [results, setResults] = useState<string[]>([]);

  const favorites = new Set(card.names);

  function generate() {
    if (mode === "pack") {
      setResults(namesFromPack(pack, gender, count));
      return;
    }
    const rules = Rules(mode, presetId, { vowels, consonants, affixes, min: minSyllables, max: maxSyllables });
    setResults(generateNames(rules, count));
  }

  async function toggleFavorite(name: string) {
    try {
      if (favorites.has(name)) await update({ itemId: card._id, names: card.names.filter((n) => n !== name) });
      else await update({ itemId: card._id, names: [...card.names, name] });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  async function editFavorite(index: number, next: string) {
    const names = card.names.map((n, i) => (i === index ? next : n));
    try {
      await update({ itemId: card._id, names });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  async function removeFavorite(index: number) {
    try {
      await update({ itemId: card._id, names: card.names.filter((_, i) => i !== index) });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  const tab = (active: boolean) =>
    `rounded-full px-3.5 py-1.5 text-sm transition-colors ${active ? "bg-ink text-on-ink" : "text-muted hover:bg-accent-soft/60 hover:text-foreground"}`;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-ink/25 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={t("İsim bulucu")}>
      <div className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_30px_80px_-30px_rgba(15,25,57,0.6)]">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <p className="font-display text-xl">{t("İsim bulucu")}</p>
          <button type="button" onClick={onClose} aria-label={t("Kapat")} className="text-muted hover:text-foreground">
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={tab(mode === "preset")} onClick={() => setMode("preset")}>{t("Hazır setler")}</button>
            <button type="button" className={tab(mode === "custom")} onClick={() => setMode("custom")}>{t("Özel kurallar")}</button>
            <button type="button" className={tab(mode === "pack")} onClick={() => setMode("pack")}>{t("Gerçek isimler")}</button>
          </div>

          {mode === "preset" && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={presetId === preset.id}
                  onClick={() => setPresetId(preset.id)}
                  className={pillInactive + (presetId === preset.id ? " border-accent text-accent" : "")}
                >
                  {t(preset.label)}
                </button>
              ))}
            </div>
          )}

          {mode === "custom" && (
            <div className="mt-3 flex flex-col gap-3">
              <label className="block text-sm">
                {t("Sesli harf grubu")}
                <input
                  value={vowels}
                  onChange={(event) => setVowels(event.target.value)}
                  placeholder="a e i o u"
                  className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-accent"
                />
              </label>
              <label className="block text-sm">
                {t("Sessiz harf grubu")}
                <input
                  value={consonants}
                  onChange={(event) => setConsonants(event.target.value)}
                  placeholder="b c d f g…"
                  className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-accent"
                />
              </label>
              <label className="block text-sm">
                {t("Ekler (baş: me- · son: -lr · orta: -hen-)")}
                <input
                  value={affixes}
                  onChange={(event) => setAffixes(event.target.value)}
                  placeholder="me- -lr -tr -hen- -han"
                  className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-accent"
                />
              </label>
              <div className="flex items-center gap-3 text-sm">
                <label className="flex items-center gap-1.5">
                  {t("En kısa")}
                  <input
                    type="number"
                    min={1}
                    max={6}
                    value={minSyllables}
                    onChange={(event) => setMinSyllables(Math.max(1, Number(event.target.value) || 1))}
                    className="h-9 w-16 rounded-lg border border-border bg-background px-2 text-sm outline-none focus:border-accent"
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  {t("En uzun")}
                  <input
                    type="number"
                    min={1}
                    max={6}
                    value={maxSyllables}
                    onChange={(event) => setMaxSyllables(Math.max(1, Number(event.target.value) || 1))}
                    className="h-9 w-16 rounded-lg border border-border bg-background px-2 text-sm outline-none focus:border-accent"
                  />
                </label>
                <span className="text-xs text-muted">{t("hece")}</span>
              </div>
            </div>
          )}

          {mode === "pack" && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              <button type="button" aria-pressed={pack === "tr"} className={pillInactive + (pack === "tr" ? " border-accent text-accent" : "")} onClick={() => setPack("tr")}>Türkçe</button>
              <button type="button" aria-pressed={pack === "en"} className={pillInactive + (pack === "en" ? " border-accent text-accent" : "")} onClick={() => setPack("en")}>English</button>
              <span className="mx-1 h-7 w-px bg-border" aria-hidden="true" />
              <button type="button" aria-pressed={gender === "all"} className={pillInactive + (gender === "all" ? " border-accent text-accent" : "")} onClick={() => setGender("all")}>{t("Hepsi")}</button>
              <button type="button" aria-pressed={gender === "f"} className={pillInactive + (gender === "f" ? " border-accent text-accent" : "")} onClick={() => setGender("f")}>{t("Kadın")}</button>
              <button type="button" aria-pressed={gender === "m"} className={pillInactive + (gender === "m" ? " border-accent text-accent" : "")} onClick={() => setGender("m")}>{t("Erkek")}</button>
            </div>
          )}

          <div className="mt-4 flex items-center gap-2">
            <span className="text-sm text-muted">{t("Kaç isim?")}</span>
            {COUNT_OPTIONS.map((n) => (
              <button key={n} type="button" aria-pressed={count === n} className={pillInactive + (count === n ? " border-accent text-accent" : "")} onClick={() => setCount(n)}>
                {n}
              </button>
            ))}
            <button type="button" onClick={generate} className={`${buttonPrimary} ml-auto gap-1.5 rounded-full px-4`}>
              <Shuffle aria-hidden="true" className="h-3.5 w-3.5" />
              {t("Üret")}
            </button>
          </div>

          {results.length > 0 && (
            <ul className="mt-4 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {results.map((name) => {
                const favored = favorites.has(name);
                return (
                  <li key={name}>
                    <button
                      type="button"
                      onClick={() => void toggleFavorite(name)}
                      className={`flex w-full items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1.5 text-left text-sm transition-colors ${
                        favored ? "border-accent bg-accent-soft/60 text-foreground" : "border-border hover:border-accent"
                      }`}
                    >
                      <span className="truncate">{name}</span>
                      <Star aria-hidden="true" className={`h-3.5 w-3.5 shrink-0 ${favored ? "fill-accent text-accent" : "text-muted"}`} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {card.names.length > 0 && (
            <div className="mt-5 border-t border-border pt-4">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">{t("Favoriler")}</p>
              <ul className="mt-2 flex flex-col gap-1.5">
                {card.names.map((name, index) => (
                  <li key={index} className="flex items-center gap-2">
                    <input
                      defaultValue={name}
                      onBlur={(event) => {
                        const next = event.target.value.trim();
                        if (next && next !== name) void editFavorite(index, next);
                      }}
                      className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 text-sm outline-none focus:border-accent"
                    />
                    <button type="button" onClick={() => void removeFavorite(index)} aria-label={t("Kaldır")} className="shrink-0 text-muted hover:text-red-700">
                      <X aria-hidden="true" className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
