"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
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

// Language picker, for headers and the sign-in page.
export function LanguageSwitch({ className = "" }: { className?: string }) {
  const { locale, setLocale, t } = useI18n();
  return (
    <select
      value={locale}
      onChange={(event) => {
        const next = event.target.value;
        if (next === "tr" || next === "en") setLocale(next);
      }}
      aria-label="Language / Dil"
      className={`h-8 cursor-pointer rounded-full border border-border bg-transparent px-2.5 text-xs font-medium text-foreground outline-none transition-colors hover:border-border-hover focus:border-accent ${className}`}
    >
      {LANGUAGES.map((language) => (
        <option key={language.code} value={language.code} disabled={!language.ready}>
          {language.ready ? language.name : `${language.name} · ${t("yakında")}`}
        </option>
      ))}
    </select>
  );
}
