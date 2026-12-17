"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_SESSION_MINUTES, DEFAULT_STAGE, isSessionMinutes, isStageId, type StageId } from "@/lib/typewriter";

// How the writing screen behaves while typing, remembered on this device.

export type TypingSound = "none" | "daktilo" | "mekanik" | "tiklama" | "yumusak" | "kalem" | "arcade" | "piyano" | "glitch";

export type WritingModes = {
  // The line being written stays at the same height; the text scrolls up.
  typewriter: boolean;
  // Paragraphs other than the one being written fade back.
  focus: boolean;
  sound: TypingSound;
  volume: number;
  // The rest of the word shows faintly; Tab takes it.
  complete: boolean;
  // Unknown words get a wavy line; a click shows suggestions.
  spell: boolean;
  // In a poem: syllables, rhymes and stanza schemes beside the lines.
  poetry: boolean;
  // Arcade feedback: a pixel-like writing surface with a +1 per word.
  arcade: boolean;
  // Editorial layout: print-oriented page breaks and typography controls.
  editorial: boolean;
  // Zen mode keeps the writing surface quiet and the chrome recessed.
  zen: boolean;
  // The typewriter's stage: the scene behind the paper, and how many minutes
  // the session timer on it runs.
  stage: StageId;
  stageMinutes: number;
};

// `plus`: the sounds that come with Booktions Plus. Silence, the typewriter,
// the soft key and the pencil stay free.
export const SOUNDS: { id: TypingSound; label: string; hint: string; plus?: true }[] = [
  { id: "none", label: "Sessiz", hint: "Ses yok" },
  { id: "daktilo", label: "Daktilo", hint: "Tok vuruş, satır sonunda zil" },
  { id: "mekanik", label: "Mekanik klavye", hint: "Tok ve yumuşak, kahverengi switch", plus: true },
  { id: "tiklama", label: "Tıkırtılı mekanik", hint: "Net tık, mavi switch", plus: true },
  { id: "yumusak", label: "Yumuşak tuş", hint: "Membran klavye, kısık" },
  { id: "kalem", label: "Kalem", hint: "Kâğıtta kurşun kalem hışırtısı" },
  { id: "arcade", label: "Arcade bipleri", hint: "Piksel tuşları ve kısa zıplama sesleri", plus: true },
  { id: "piyano", label: "Piyano", hint: "Yumuşak, tek notalı yazma sesi", plus: true },
  { id: "glitch", label: "Glitch", hint: "Dijital, kesik ve enerjik", plus: true },
];

export const isPlusSound = (id: TypingSound) => SOUNDS.some((sound) => sound.id === id && sound.plus);

const DEFAULTS: WritingModes = {
  typewriter: false,
  focus: false,
  sound: "none",
  volume: 0.6,
  complete: true,
  spell: true,
  poetry: true,
  arcade: false,
  editorial: false,
  zen: false,
  stage: DEFAULT_STAGE,
  stageMinutes: DEFAULT_SESSION_MINUTES,
};
const KEY = "booktion:yazma-modu";
const listeners = new Set<() => void>();
let cached: { raw: string | null; value: WritingModes } | null = null;

function normalize(input: WritingModes): WritingModes {
  // A saved scene or length that is no longer offered gives the default.
  const value = {
    ...input,
    stage: isStageId(input.stage) ? input.stage : DEFAULTS.stage,
    stageMinutes: isSessionMinutes(input.stageMinutes) ? input.stageMinutes : DEFAULTS.stageMinutes,
  };
  if (value.editorial) return { ...value, typewriter: false, focus: false, arcade: false, zen: false };
  if (value.zen) return { ...value, typewriter: false, focus: false, arcade: false, editorial: false };
  if (value.arcade) return { ...value, typewriter: false, focus: false, editorial: false, zen: false };
  if (value.focus) return { ...value, typewriter: false, editorial: false, zen: false };
  return value;
}

function stored(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function read(): WritingModes {
  const raw = stored();
  if (cached && cached.raw === raw) return cached.value;
  let value = DEFAULTS;
  try {
    if (raw) value = { ...DEFAULTS, ...(JSON.parse(raw) as Partial<WritingModes>) };
  } catch {}
  value = normalize(value);
  cached = { raw, value };
  return value;
}

export function useWritingModes() {
  const modes = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read,
    () => DEFAULTS,
  );
  function change(patch: Partial<WritingModes>) {
    const next = normalize({ ...read(), ...patch });
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {}
    // Cached against what storage really holds now: when saving failed (blocked
    // or full) the choice still stands until the storage changes.
    cached = { raw: stored(), value: next };
    for (const listener of listeners) listener();
  }
  return [modes, change] as const;
}
