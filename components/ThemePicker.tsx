"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import {
  DEFAULT_THEME,
  THEMES,
  isPremiumTheme,
  applyTheme,
  storeTheme,
  storedTheme,
  storeMode,
  type Mode,
  type Theme,
  type ThemeId,
} from "@/lib/themes";
import ThemeIcon from "@/components/ThemeIcons";
import { OwlFrame, owlThemeStyle, type FrameName } from "@/components/Owl";
import { Check, Moon, Sun } from "lucide-react";
import { usePopupPosition } from "@/lib/popupPosition";
import { useRouter } from "next/navigation";
import { PlusSeal } from "@/components/PlusBadge";
import { useT } from "@/lib/i18n";
import { iconButton } from "@/lib/ui";

/* ---------- The current theme, shared by every picker on the page ---------- */

const listeners = new Set<() => void>();
let current: ThemeId | null = null;

function read(): ThemeId {
  if (current === null) current = storedTheme();
  return current;
}

function set(id: ThemeId, fade: boolean, origin?: { x: number; y: number }) {
  current = id;
  storeTheme(id);
  applyTheme(id, { fade, origin });
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, read, () => DEFAULT_THEME);
  const { isAuthenticated } = useConvexAuth();
  const plus = useQuery(api.plus.mine, {});
  const isPlus = plus?.isPlus === true;
  const router = useRouter();
  const save = useMutation(api.users.setTheme);
  function choose(id: ThemeId, origin?: { x: number; y: number }) {
    // The other themes are for Plus members: the picker shows the way there.
    if (isPremiumTheme(id) && !isPlus) {
      router.push("/membership?for=theme");
      return;
    }
    // Picking the default theme from the list gives its light palette: the
    // list already has a dark theme, and the moon button darkens this one.
    if (id === DEFAULT_THEME) storeMode("light");
    set(id, true, origin);
    if (isAuthenticated) void save({ theme: id }).catch(() => {});
  }
  // Light or dark by hand: the default theme's palette, pinned.
  function chooseMode(mode: Mode, origin?: { x: number; y: number }) {
    storeMode(mode);
    set(DEFAULT_THEME, true, origin);
    if (isAuthenticated && theme !== DEFAULT_THEME) void save({ theme: DEFAULT_THEME }).catch(() => {});
  }
  return [theme, choose, isPlus, chooseMode] as const;
}

// Whether the page is light or dark right now, as <html data-scheme> says.
function readScheme(): Mode | null {
  const scheme = document.documentElement.getAttribute("data-scheme");
  return scheme === "dark" || scheme === "light" ? scheme : null;
}

function subscribeScheme(listener: () => void) {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-scheme"] });
  return () => observer.disconnect();
}

// A sun or a moon that turns the page light or dark in one click: for the
// landing and sign-in pages, the header and the writing screen. A colour
// theme in use gives way to the default one, light or dark.
export function ModeButton({ className = "" }: { className?: string }) {
  const [, , , chooseMode] = useTheme();
  const scheme = useSyncExternalStore(subscribeScheme, readScheme, () => null);
  const t = useT();
  const label = scheme === "dark" ? t("Açık temaya geç") : t("Koyu temaya geç");
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={(event) => chooseMode(scheme === "dark" ? "light" : "dark", { x: event.clientX, y: event.clientY })}
      className={`${iconButton} ${className}`}
    >
      {/* Before hydration the scheme is unknown: the moon holds the place. */}
      {scheme === "dark" ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
    </button>
  );
}

// Mounted once in the layout: follows the system's light/dark setting for
// the default theme, brings a signed-in writer's theme to this device, and
// tells the server the device's time zone (for daily goals).
export function ThemeSync() {
  const { isAuthenticated } = useConvexAuth();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  const synced = useRef(false);
  const setTimezone = useMutation(api.goals.setTimezone);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (read() === DEFAULT_THEME) applyTheme(DEFAULT_THEME);
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!me || synced.current) return;
    synced.current = true;
    // A theme from Plus is only worn by a member (see the effect below).
    if (me.theme && me.theme !== read()) set(me.theme, true);
    // Daily goals count by the writer's own calendar day.
    const offset = -new Date().getTimezoneOffset();
    if (me.tzOffset !== offset) void setTimezone({ offset }).catch(() => {});
  }, [me, setTimezone]);

  // Without Plus, a theme that needs it gives way to the default (a
  // membership that ended, or a theme chosen before themes became Plus).
  const plus = useQuery(api.plus.mine, {});
  useEffect(() => {
    if (plus === undefined || plus.isPlus) return;
    if (isPremiumTheme(read())) set(DEFAULT_THEME, false);
  }, [plus]);

  return null;
}

/* ---------- Pieces ---------- */

// The theme's drawing on its own page colour.
function Swatch({ theme, size = "sm", frame = "idle" }: { theme: Theme; size?: "sm" | "lg"; frame?: FrameName }) {
  const [page, accent, highlight] = theme.swatch;
  if (size === "sm") {
    return (
      <span
        aria-hidden="true"
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-black/10"
        style={{ background: page }}
      >
        <ThemeIcon id={theme.id} className="h-5 w-5" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="relative flex h-24 w-full items-center justify-center overflow-hidden rounded-xl border border-black/10"
      style={{ background: page }}
    >
      <span
        className="absolute -bottom-6 -right-6 h-20 w-20 rounded-full opacity-25"
        style={{ background: highlight }}
      />
      <span className="absolute -left-4 -top-4 h-12 w-12 rounded-full opacity-15" style={{ background: accent }} />
      {/* Each theme shows its own owl, in that theme's colours. */}
      <OwlFrame
        frame={frame}
        crop
        style={owlThemeStyle(theme.swatch, theme.scheme)}
        className="relative h-[4.75rem] w-[3.4rem] drop-shadow-[0_6px_10px_rgba(0,0,0,0.12)]"
      />
      <span className="absolute bottom-2 left-2 flex gap-1">
        <span className="h-2 w-2 rounded-full" style={{ background: accent }} />
        <span className="h-2 w-2 rounded-full" style={{ background: highlight }} />
      </span>
    </span>
  );
}

// A small button that opens the theme list; for headers and toolbars. Light
// or dark sits at the top of the list, so no separate sun/moon is needed
// beside it.
export function ThemeButton({ className = "" }: { className?: string }) {
  const [theme, choose, isPlus, chooseMode] = useTheme();
  const scheme = useSyncExternalStore(subscribeScheme, readScheme, () => null);
  const t = useT();
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const popupPosition = usePopupPosition(boxRef, open, 240);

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
        title={t("Renk teması")}
        onClick={() => setOpen((o) => !o)}
        className={`${iconButton} ${className}`}
      >
        {/* The button wears the current theme's drawing. */}
        <ThemeIcon id={theme} className="h-5 w-5" />
        <span className="sr-only">{t("Renk teması")}</span>
      </button>
      {open && (
        <div
          role="menu"
          aria-label={t("Renk teması")}
          className="menu-pop fixed z-[60] max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-2xl border border-border bg-surface p-1.5 shadow-[0_24px_50px_-24px_rgba(15,25,57,0.45)]"
          style={{ ...popupPosition, transformOrigin: "100% 0" }}
        >
          <div role="group" aria-label={t("Açık ya da koyu")} className="mb-2 grid grid-cols-2 gap-1 rounded-xl bg-background p-1">
            {(["light", "dark"] as const).map((mode) => {
              const on = theme === DEFAULT_THEME && scheme === mode;
              const Icon = mode === "light" ? Sun : Moon;
              return (
                <button
                  key={mode}
                  type="button"
                  role="menuitemradio"
                  aria-checked={on}
                  onClick={(event) => chooseMode(mode, { x: event.clientX, y: event.clientY })}
                  className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg text-xs transition-colors ${
                    on ? "bg-surface font-medium text-foreground shadow-sm ring-1 ring-border" : "text-muted hover:text-foreground"
                  }`}
                >
                  <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                  {mode === "light" ? t("Açık") : t("Koyu")}
                </button>
              );
            })}
          </div>
          <p className="px-0.5 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">{t("Tema")}</p>
          <div data-stagger className="grid grid-cols-4 gap-1.5">
            {THEMES.map((option) => (
              <button
                key={option.id}
                type="button"
                role="menuitemradio"
                aria-checked={option.id === theme}
                title={t(option.label)}
                onClick={(event) => choose(option.id, { x: event.clientX, y: event.clientY })}
                className={`relative flex flex-col items-center gap-1 rounded-xl p-1.5 transition-colors ${
                  option.id === theme ? "bg-accent-soft/70" : "hover:bg-accent-soft/40"
                }`}
              >
                <Swatch theme={option} />
                {isPremiumTheme(option.id) && !isPlus && (
                  <span aria-hidden="true" className="absolute left-0.5 top-0.5">
                    <PlusSeal className="h-4 w-4" />
                  </span>
                )}
                <span className="w-full truncate text-center text-[10px] leading-tight text-muted">
                  {t(option.label)}
                </span>
                {option.id === theme && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-accent text-accent-contrast">
                    <Check aria-hidden="true" className="h-2.5 w-2.5" />
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// The full picker, for the account page.
export function ThemeGrid() {
  const [theme, choose, isPlus] = useTheme();
  const t = useT();
  // The owls react: happy under the pointer, cheering for the one just chosen.
  const [hovered, setHovered] = useState<string | null>(null);
  const [cheering, setCheering] = useState<string | null>(null);
  useEffect(() => {
    if (!cheering) return;
    const id = window.setTimeout(() => setCheering(null), 900);
    return () => window.clearTimeout(id);
  }, [cheering]);
  return (
    <div role="radiogroup" aria-label={t("Renk teması")} data-stagger className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {THEMES.map((option) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={option.id === theme}
          onClick={(event) => {
            choose(option.id, { x: event.clientX, y: event.clientY });
            setCheering(option.id);
          }}
          onMouseEnter={() => setHovered(option.id)}
          onMouseLeave={() => setHovered(null)}
          onFocus={() => setHovered(option.id)}
          onBlur={() => setHovered(null)}
          className={`group flex flex-col gap-2 rounded-2xl border p-2 text-left transition-[border-color,box-shadow,transform] hover:-translate-y-0.5 ${
            option.id === theme
              ? "border-accent shadow-[0_0_0_1px_var(--accent)]"
              : "border-border hover:border-border-hover"
          }`}
        >
          <Swatch
            theme={option}
            size="lg"
            frame={cheering === option.id ? "celebrate" : hovered === option.id ? "happy" : "idle"}
          />
          <span className="flex items-center justify-between gap-2 px-1 pb-0.5 text-sm">
            <span className={`flex items-center gap-1.5 ${option.id === theme ? "font-medium" : ""}`}>
              {t(option.label)}
              {isPremiumTheme(option.id) && !isPlus && <PlusSeal className="h-4 w-4" />}
            </span>
            <span className="text-xs text-muted">
              {option.scheme === "system" ? t("Sisteme uyar") : option.scheme === "dark" ? t("Koyu") : t("Açık")}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}
