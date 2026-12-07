// A face for every writer who has not uploaded a photo: an owl whose colours
// and features are picked from the account id, so it is the same owl on every
// visit and on every page, and different from the next writer's.

export type OwlPalette = {
  bg: string;
  body: string;
  dark: string;
  face: string;
  beak: string;
  eye: string;
};

export const OWL_PALETTES: readonly OwlPalette[] = [
  { bg: "#dfe7fb", body: "#2f4a96", dark: "#213570", face: "#f5f1e6", beak: "#e8a64a", eye: "#14204a" },
  { bg: "#fbeacb", body: "#c98a3c", dark: "#9a6322", face: "#fff6e2", beak: "#3b4a8f", eye: "#3a2410" },
  { bg: "#e1eedf", body: "#5d8a5a", dark: "#416a40", face: "#f6f3e4", beak: "#e29a45", eye: "#1f3320" },
  { bg: "#eadcf3", body: "#7a4f9c", dark: "#583676", face: "#f7f0e8", beak: "#f0b24e", eye: "#2a1840" },
  { bg: "#fbdfe0", body: "#d0606b", dark: "#a3414c", face: "#fff3ec", beak: "#e8a64a", eye: "#4a1d24" },
  { bg: "#dde3ea", body: "#55657a", dark: "#3c4a5d", face: "#f1efe8", beak: "#e0a23f", eye: "#1a2330" },
  { bg: "#d6f0ee", body: "#2f8f8c", dark: "#206a68", face: "#f4f1e3", beak: "#e8a64a", eye: "#123635" },
  { bg: "#efe3d6", body: "#8b6247", dark: "#664631", face: "#fbf3e6", beak: "#d9892f", eye: "#2e1c10" },
];

export const OWL_TUFTS = ["pointed", "round", "none", "swept"] as const;
export const OWL_EYES = ["round", "happy", "wide", "sparkle"] as const;
export const OWL_BELLIES = ["chevrons", "dots", "plain"] as const;
export const OWL_EXTRAS = ["none", "glasses", "blush", "bow"] as const;

export type OwlLook = {
  palette: OwlPalette;
  tuft: (typeof OWL_TUFTS)[number];
  eyes: (typeof OWL_EYES)[number];
  belly: (typeof OWL_BELLIES)[number];
  extra: (typeof OWL_EXTRAS)[number];
};

// FNV-1a, then a small mixer, so close ids (a1, a2) still come out unlike.
function hash(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function stream(seed: string): () => number {
  let a = hash(seed) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function owlLook(seed: string): OwlLook {
  const next = stream(seed);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(next() * list.length)];
  return {
    palette: pick(OWL_PALETTES),
    tuft: pick(OWL_TUFTS),
    eyes: pick(OWL_EYES),
    belly: pick(OWL_BELLIES),
    extra: pick(OWL_EXTRAS),
  };
}
