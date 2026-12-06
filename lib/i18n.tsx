"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Globe } from "lucide-react";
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
// code. The real select sits invisibly over it, so the list that opens shows the
// full names.
export function LanguageSwitch({ className = "" }: { className?: string }) {
  const { locale, setLocale, t } = useI18n();
  return (
    <div
      className={`relative inline-flex h-8 items-center gap-1 rounded-full border border-border px-2.5 text-[11px] font-semibold uppercase tracking-wide text-foreground transition-colors focus-within:border-accent hover:border-border-hover ${className}`}
    >
      <Globe aria-hidden="true" className="h-3.5 w-3.5 text-muted" />
      <span aria-hidden="true">{locale}</span>
      <select
        value={locale}
        onChange={(event) => {
          const next = event.target.value;
          if (next === "tr" || next === "en") setLocale(next);
        }}
        aria-label="Language / Dil"
        className="absolute inset-0 h-full w-full cursor-pointer appearance-none rounded-full opacity-0"
      >
        {LANGUAGES.map((language) => (
          <option key={language.code} value={language.code} disabled={!language.ready}>
            {language.ready ? language.name : `${language.name} · ${t("yakında")}`}
          </option>
        ))}
      </select>
    </div>
  );
}
