"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { MAX_PET_NAME, PET_SPECIES, moodOf, stageOf, type PetSpecies } from "@/convex/petStages";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import { useNow } from "@/lib/useNow";
import { buttonPrimary, buttonSmall, inputBase } from "@/lib/ui";

// The writer's pet: it eats the words they write and grows with them.

const SPECIES: Record<PetSpecies, { glyph: string; name: string }> = {
  owl: { glyph: "🦉", name: "Baykuş" },
  fox: { glyph: "🦊", name: "Tilki" },
  cat: { glyph: "🐱", name: "Kedi" },
  dragon: { glyph: "🐉", name: "Ejderha" },
  octopus: { glyph: "🐙", name: "Mürekkep balığı" },
};

const MOOD_TEXT = {
  full: "Tok ve mutlu",
  content: "Memnun",
  hungry: "Acıktı — biraz yaz!",
  starving: "Çok aç! Onu yazıyla besle.",
} as const;

const STAGE_TEXT = { egg: "Yumurta", baby: "Yavru", young: "Genç", adult: "Yetişkin", elder: "Bilge" } as const;
const STAGE_SIZE = { egg: "text-4xl", baby: "text-3xl", young: "text-4xl", adult: "text-5xl", elder: "text-5xl" } as const;

function Glyph({
  species,
  stage,
  mood,
  compact = false,
}: {
  species: PetSpecies;
  stage: keyof typeof STAGE_TEXT;
  mood: keyof typeof MOOD_TEXT;
  compact?: boolean;
}) {
  const sad = mood === "hungry" || mood === "starving";
  return (
    <span
      aria-hidden="true"
      className={`relative inline-block select-none leading-none ${compact ? "text-xl" : STAGE_SIZE[stage]} ${sad ? "opacity-60 grayscale-[40%]" : "motion-safe:animate-[pet-bob_3s_ease-in-out_infinite]"}`}
    >
      {stage === "egg" ? "🥚" : stage === "baby" ? "🐣" : SPECIES[species].glyph}
      {stage === "elder" && <span className="absolute -right-2 -top-2 text-lg">✨</span>}
      {sad && <span className="absolute -right-1 -top-1 text-base">💭</span>}
    </span>
  );
}

function usePet() {
  const pet = useQuery(api.pets.mine, {});
  const now = useNow();
  if (!pet) return { pet, stage: null, mood: null };
  return { pet, stage: stageOf(pet.food), mood: moodOf(pet.fedAt, now) };
}

function Adopt() {
  const { t } = useI18n();
  const adopt = useMutation(api.pets.adopt);
  const showToast = useToast();
  const [species, setSpecies] = useState<PetSpecies>("owl");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    try {
      await adopt({ species, name });
    } catch (error) {
      showToast(toastErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <p className="text-xs leading-relaxed text-muted">{t("Yazdığın her kelime onu besler. Bir yumurta seç, adını koy.")}</p>
      <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label={t("Evcil hayvan türü")}>
        {PET_SPECIES.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={species === option}
            title={t(SPECIES[option].name)}
            onClick={() => setSpecies(option)}
            className={`h-10 w-10 rounded-lg border text-lg transition-[border-color,background-color,transform] duration-150 hover:scale-110 active:scale-95 ${species === option ? "border-accent bg-accent-soft/60" : "border-border hover:border-accent/60"}`}
          >
            {SPECIES[option].glyph}
          </button>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <input
          value={name}
          maxLength={MAX_PET_NAME}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && name.trim() && void submit()}
          placeholder={t("Adı")}
          aria-label={t("Evcil hayvanın adı")}
          className={`${inputBase} !h-10 min-w-0 flex-1 !py-0`}
        />
        <button
          type="button"
          disabled={busy || !name.trim()}
          onClick={() => void submit()}
          className={`${buttonPrimary} ${buttonSmall}`}
        >
          {t("Sahiplen")}
        </button>
      </div>
    </div>
  );
}

// The board card: the pet, how it feels, how far to the next stage.
export function PetCard() {
  const { t, num } = useI18n();
  const { pet, stage, mood } = usePet();
  const rename = useMutation(api.pets.rename);
  const showToast = useToast();
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <div className="rounded-2xl border border-border bg-surface px-4 pb-4 pt-4">
      <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">{t("Evcil hayvanın")}</p>
      {pet === undefined ? null : pet === null || !stage || !mood ? (
        <Adopt />
      ) : (
        <div className="flex items-center gap-3">
          <Glyph species={pet.species} stage={stage.id} mood={mood} />
          <div className="min-w-0 flex-1">
            {editing === null ? (
              <button type="button" onClick={() => setEditing(pet.name)} title={t("Adını değiştir")} className="block max-w-full truncate text-left text-sm font-medium hover:text-accent">
                {pet.name}
              </button>
            ) : (
              <input
                autoFocus
                value={editing}
                maxLength={MAX_PET_NAME}
                onChange={(event) => setEditing(event.target.value)}
                onBlur={async () => {
                  const next = editing.trim();
                  setEditing(null);
                  if (!next || next === pet.name) return;
                  try {
                    await rename({ name: next });
                  } catch (error) {
                    showToast(toastErrorMessage(error));
                  }
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                  if (event.key === "Escape") setEditing(null);
                }}
                aria-label={t("Evcil hayvanın adı")}
                className="h-8 w-full rounded-lg border border-border bg-background px-2.5 text-sm outline-none focus:border-accent"
              />
            )}
            <p className="text-[11px] text-muted">
              {t(STAGE_TEXT[stage.id])} · {t(MOOD_TEXT[mood])}
            </p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-accent-soft/60" aria-hidden="true">
              <div className="h-full rounded-full bg-caramel transition-[width] duration-500" style={{ width: `${Math.round(stage.progress * 100)}%` }} />
            </div>
            <p className="mt-1 text-[11px] tabular-nums text-muted">
              {stage.toNext === null
                ? t("{n} kelime yedi", { n: num(pet.food) })
                : t("Sonraki aşamaya {n} kelime", { n: num(stage.toNext) })}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

// A small pet in the writing screen's top bar.
export function PetChip() {
  const { t } = useI18n();
  const { pet, stage, mood } = usePet();
  if (!pet || !stage || !mood) return null;
  return (
    <span title={`${pet.name} · ${t(STAGE_TEXT[stage.id])} · ${t(MOOD_TEXT[mood])}`} className="inline-flex h-9 w-9 shrink-0 items-center justify-center">
      <Glyph species={pet.species} stage={stage.id} mood={mood} compact />
    </span>
  );
}
