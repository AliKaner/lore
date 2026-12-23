import { isFreeTheme, type ThemeId } from "@/convex/themes";

export type { ThemeId };

export type Theme = {
  id: ThemeId;
  label: string;
  scheme: "light" | "dark" | "system";
  // Page, accent and highlight, for the picker's swatch.
  swatch: [string, string, string];
  font?: 1 | 2 | 3;
};

export const THEMES: Theme[] = [
  { id: "booktion", label: "Booktions", scheme: "system", swatch: ["#f4f6fb", "#26428b", "#e3af64"] },
  { id: "cilek", label: "Çilek", scheme: "light", swatch: ["#fbf2f1", "#c8283f", "#4f8a3c"] },
  { id: "kurbaga", label: "Kurbağa", scheme: "light", swatch: ["#f1f6ea", "#3b7a29", "#d9b836"] },
  { id: "at", label: "At", scheme: "light", swatch: ["#f5eee4", "#8a4b22", "#c99a4b"] },
  { id: "gokyuzu", label: "Gökyüzü", scheme: "light", swatch: ["#edf5fc", "#1d6aab", "#f2b544"] },
  { id: "karanlik", label: "Gece yarısı", scheme: "dark", swatch: ["#0f1939", "#e3af64", "#8fa2e6"] },
  { id: "gul", label: "Gül", scheme: "light", swatch: ["#f8f0f0", "#9a4757", "#66836a"] },
  { id: "ates", label: "Ateş", scheme: "dark", swatch: ["#1a0f0c", "#ff7a2f", "#ffc247"] },
  { id: "pembik", label: "PEMBİK", scheme: "light", swatch: ["#fff0f7", "#c4217c", "#9461dc"] },
  { id: "arcade", label: "Arcade Neon", scheme: "dark", swatch: ["#120f2a", "#ff4fd8", "#ffe66d"], font: 1 },
  { id: "gameboy", label: "Game Boy", scheme: "light", swatch: ["#dfe7b2", "#365c3b", "#9caf52"], font: 2 },
  { id: "terminal", label: "Terminal", scheme: "dark", swatch: ["#08110d", "#62e58b", "#d9ff70"], font: 3 },
  { id: "hasat", label: "Hasat", scheme: "dark", swatch: ["#180f16", "#d1435f", "#7a5bb0"] },
  { id: "zeytin", label: "Zeytin", scheme: "dark", swatch: ["#11130a", "#b7c24a", "#c9935f"] },
  { id: "kiraz", label: "Kiraz", scheme: "dark", swatch: ["#140a0d", "#d1435f", "#e8a0ad"] },
  { id: "menekse", label: "Menekşe", scheme: "dark", swatch: ["#130d1c", "#7a5bb0", "#9d8fd6"] },
  { id: "orman", label: "Orman", scheme: "dark", swatch: ["#081a16", "#2e9478", "#8fd9c4"] },
  { id: "lacivert", label: "Lacivert", scheme: "dark", swatch: ["#0a0d16", "#5b74c9", "#9fb3e8"] },
  { id: "incir", label: "İncir", scheme: "dark", swatch: ["#140b13", "#a1498f", "#d49bc7"] },
  { id: "resif", label: "Resif", scheme: "dark", swatch: ["#061617", "#1f8a95", "#7fd4dd"] },
];

const FONT_PAIRS: Record<number, [string, string]> = {
  1: ['ui-monospace, "Courier New", monospace', '"Courier New", monospace'],
  2: ['"Courier New", monospace', '"Courier New", monospace'],
  3: ['ui-monospace, "SFMono-Regular", Consolas, monospace', 'ui-monospace, "SFMono-Regular", Consolas, monospace'],
};

function fontPair(theme: Theme): [string | null, string | null] {
  return FONT_PAIRS[theme.font ?? 0] ?? [null, null];
}

export const isPremiumTheme = (id: ThemeId) => !isFreeTheme(id);
export const DEFAULT_THEME: ThemeId = "booktion";
export const THEME_STORAGE_KEY = "booktion:tema";
// Light or dark, picked by hand for the default theme. Unset follows the system.
export const MODE_STORAGE_KEY = "booktion:gorunum";
export type Mode = "light" | "dark";

export function isThemeId(value: unknown): value is ThemeId {
  return THEMES.some((theme) => theme.id === value);
}

function systemScheme(): Mode {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function storedMode(): Mode | null {
  try {
    const value = window.localStorage.getItem(MODE_STORAGE_KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

// null forgets the choice, and the default theme follows the system again.
export function storeMode(mode: Mode | null) {
  try {
    if (mode) window.localStorage.setItem(MODE_STORAGE_KEY, mode);
    else window.localStorage.removeItem(MODE_STORAGE_KEY);
  } catch {
    // Blocked storage: the mode still applies for this visit.
  }
}

// Puts a theme on <html>: data-theme picks the palette, data-scheme drives
// `dark:` styles. The default theme has no data-theme and follows the system.
export function applyTheme(
  id: ThemeId,
  { fade = false, origin }: { fade?: boolean; origin?: { x: number; y: number } } = {},
) {
  const root = document.documentElement;
  const theme = THEMES.find((t) => t.id === id) ?? THEMES[0];
  const paint = () => {
    if (theme.id === DEFAULT_THEME) root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", theme.id);
    // data-mode pins the default theme's palette to light or dark (globals.css).
    const mode = theme.id === DEFAULT_THEME ? storedMode() : null;
    if (mode) root.setAttribute("data-mode", mode);
    else root.removeAttribute("data-mode");
    const [bodyFont, displayFont] = fontPair(theme);
    if (bodyFont) root.style.setProperty("--theme-body-font", bodyFont);
    else root.style.removeProperty("--theme-body-font");
    if (displayFont) root.style.setProperty("--theme-display-font", displayFont);
    else root.style.removeProperty("--theme-display-font");
    root.setAttribute("data-scheme", theme.scheme === "system" ? (mode ?? systemScheme()) : theme.scheme);
  };

  // A click's point becomes the centre of a wave that floods the new colours
  // across the page (CSS: ::view-transition-new in globals.css).
  const wave =
    origin &&
    typeof document.startViewTransition === "function" &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (wave) {
    const radius = Math.hypot(
      Math.max(origin.x, window.innerWidth - origin.x),
      Math.max(origin.y, window.innerHeight - origin.y),
    );
    root.style.setProperty("--theme-wave-x", `${origin.x}px`);
    root.style.setProperty("--theme-wave-y", `${origin.y}px`);
    root.style.setProperty("--theme-wave-radius", `${Math.ceil(radius)}px`);
    document.startViewTransition(paint);
    return;
  }

  if (fade) {
    root.classList.add("theme-fade");
    window.setTimeout(() => root.classList.remove("theme-fade"), 400);
  }
  paint();
}

export function storedTheme(): ThemeId {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeId(value) ? value : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function storeTheme(id: ThemeId) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, id);
  } catch {
    // Private mode or blocked storage: the theme still applies for this visit.
  }
}

// Runs in <head> before the page paints, so a chosen theme never flashes the
// default one first. Kept in sync with applyTheme by hand.
export const THEME_BOOT_SCRIPT = `(function(){try{var ids=${JSON.stringify(
  Object.fromEntries(THEMES.map((t) => [t.id, t.scheme])),
)};var fonts=${JSON.stringify(
  Object.fromEntries(THEMES.map((t) => [t.id, fontPair(t)])),
)};var id=null;try{id=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})}catch(e){}if(!Object.prototype.hasOwnProperty.call(ids,id))id=${JSON.stringify(
  DEFAULT_THEME,
)};var m=null;try{m=localStorage.getItem(${JSON.stringify(MODE_STORAGE_KEY)})}catch(e){}if(m!=="light"&&m!=="dark"||id!==${JSON.stringify(
  DEFAULT_THEME,
)})m=null;var r=document.documentElement;if(m)r.setAttribute("data-mode",m);else r.removeAttribute("data-mode");var s=ids[id];if(s==="system")s=m||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");if(id!==${JSON.stringify(
  DEFAULT_THEME,
)})r.setAttribute("data-theme",id);else r.removeAttribute("data-theme");var f=fonts[id]||[];if(f[0])r.style.setProperty("--theme-body-font",f[0]);else r.style.removeProperty("--theme-body-font");if(f[1])r.style.setProperty("--theme-display-font",f[1]);else r.style.removeProperty("--theme-display-font");r.setAttribute("data-scheme",s)}catch(e){}})();`;
