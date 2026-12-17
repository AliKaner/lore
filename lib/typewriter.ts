// The typewriter stage: what the Daktilo writing mode turns the screen into
// (components/TypewriterStage.tsx). The scene's choices and the plain logic
// behind its rail and its session timer live here, away from React.

// The scene behind the paper. Each one is a palette, drawn in app/globals.css.
export const STAGES = [
  { id: "night", label: "Gece" },
  { id: "dusk", label: "Alacakaranlık" },
  { id: "day", label: "Gündüz" },
] as const;

export type StageId = (typeof STAGES)[number]["id"];

export const DEFAULT_STAGE: StageId = "night";

// How long a session can run, in minutes. The timer button steps through them.
export const SESSION_MINUTES = [5, 10, 15, 25, 45] as const;

export const DEFAULT_SESSION_MINUTES = 15;

export function isStageId(value: unknown): value is StageId {
  return STAGES.some((stage) => stage.id === value);
}

export function isSessionMinutes(value: unknown): value is (typeof SESSION_MINUTES)[number] {
  return SESSION_MINUTES.some((minutes) => minutes === value);
}

// The next scene, round again after the last.
export function nextStage(current: StageId): StageId {
  const index = STAGES.findIndex((stage) => stage.id === current);
  return STAGES[(index + 1) % STAGES.length].id;
}

// The next session length; a length that is not offered goes to the first.
export function nextSessionMinutes(current: number): number {
  const index = SESSION_MINUTES.findIndex((minutes) => minutes === current);
  return SESSION_MINUTES[(index + 1) % SESSION_MINUTES.length];
}

// "15:00": minutes and seconds left, rounded up so the clock never shows
// 0:00 while a moment remains.
export function clockText(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

// How far along a session is, 0 to 1.
export function sessionProgress(totalMs: number, leftMs: number): number {
  if (totalMs <= 0) return 0;
  return Math.min(1, Math.max(0, 1 - leftMs / totalMs));
}

// Where the carriage stands on the rail: the caret's place across the text
// column, 0 at the left margin and 1 at the right.
export function carriageFraction(caretLeft: number, columnLeft: number, columnRight: number): number {
  const width = columnRight - columnLeft;
  if (!(width > 0)) return 0;
  return Math.min(1, Math.max(0, (caretLeft - columnLeft) / width));
}
