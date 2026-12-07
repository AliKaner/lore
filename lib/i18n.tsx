"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Check, Globe } from "lucide-react";
import { LOCALE_COOKIE, type Locale } from "@/lib/locale";
import { intlLocale, translate, type Entry, type Vars } from "@/lib/translate";

export type { Locale };

export { translate, intlLocale };
export type { Vars, Entry };

type I18n = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (text: string, vars?: Vars) => string;
  // A number in the reader's own way: 1.234 or 1,234.
  num: (n: number) => string;
  // Lower case that knows Turkish I/İ and English I apart.
  lower: (text: string) => string;
};

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({ initialLocale, children }: { initialLocale: Locale; children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const router = useRouter();

  const setLocale = useCallback(
    (next: Locale) => {
      document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
      document.documentElement.lang = next;
      setLocaleState(next);
      // Server-rendered bits (the page title) follow on the next render.
      router.refresh();
    },
    [router],
  );

  const value = useMemo<I18n>(() => {
    const tag = intlLocale(locale);
    return {
      locale,
      setLocale,
      t: (text, vars) => translate(locale, text, vars),
      num: (n) => n.toLocaleString(tag),
      lower: (text) => text.toLocaleLowerCase(tag),
    };
  }, [locale, setLocale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside I18nProvider.");
  return value;
}

export function useT() {
  return useI18n().t;
}

// Languages the site is, or will be, offered in. Each is written in its own
// language; the ones not yet translated show in the list but can't be chosen.
const LANGUAGES: { code: string; name: string; ready: boolean }[] = [
  { code: "tr", name: "Türkçe", ready: true },
  { code: "en", name: "English", ready: true },
  { code: "fr", name: "Français", ready: false },
  { code: "it", name: "Italiano", ready: false },
  { code: "es", name: "Español", ready: false },
  { code: "ru", name: "Русский", ready: false },
  { code: "zh", name: "中文", ready: false },
];

// Language picker, for headers and the sign-in page: a globe and the two-letter
// code that opens a small list of full names. Languages still being translated
// are listed, dimmed, and can't be chosen.
export function LanguageSwitch({ className = "" }: { className?: string }) {
  const { locale, setLocale, t } = useI18n();
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState({ up: false, end: true });
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggle() {
    if (!open && root.current) {
      const rect = root.current.getBoundingClientRect();
      setPlacement({ up: window.innerHeight - rect.bottom < 300 && rect.top > 300, end: rect.left > window.innerWidth / 2 });
    }
    setOpen((value) => !value);
  }

  return (
    <div ref={root} className={`relative inline-block ${className}`}>
      <button
        type="button"
        onClick={toggle}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Language / Dil"
        className="inline-flex h-8 items-center gap-1 rounded-full border border-border px-2.5 text-[11px] font-semibold uppercase tracking-wide text-foreground transition-colors hover:border-border-hover focus-visible:border-accent"
      >
        <Globe aria-hidden="true" className="h-3.5 w-3.5 text-muted" />
        <span>{locale}</span>
      </button>
      {open && (
        <ul
          role="listbox"
          aria-label="Language / Dil"
          className={`menu-pop absolute z-50 w-52 rounded-2xl border border-border bg-surface p-1.5 shadow-[0_24px_60px_-28px_rgba(15,25,57,0.55)] ${
            placement.up ? "bottom-full mb-2" : "top-full mt-2"
          } ${placement.end ? "right-0" : "left-0"}`}
        >
          {LANGUAGES.map((language) => {
            const selected = language.code === locale;
            return (
              <li key={language.code} role="presentation">
                <button
                  type="button"
                  role="option"
                  aria-selected={selected}
                  disabled={!language.ready}
                  onClick={() => {
                    if (language.code === "tr" || language.code === "en") setLocale(language.code);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                    language.ready
                      ? selected
                        ? "bg-accent-soft/70 font-semibold text-foreground"
                        : "text-foreground hover:bg-accent-soft/60"
                      : "cursor-not-allowed text-muted/70"
                  }`}
                >
                  <span className="min-w-0 flex-1 truncate">{language.name}</span>
                  {selected && <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-accent" />}
                  {!language.ready && (
                    <span className="shrink-0 rounded-full bg-accent-soft/60 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted">
                      {t("yakında")}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}