import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, type Locale } from "@/lib/locale";

// The page shown when the root layout itself failed (app/global-error.tsx).
// It renders outside every provider, so it can't use `t`: it carries its own
// two-language text and reads the language cookie directly.
export const GLOBAL_ERROR_TEXT: Record<Locale, { label: string; title: string; body: string; retry: string; home: string }> = {
  tr: {
    label: "Sunucu hatası · 500",
    title: "Bir şeyler ters gitti",
    body: "Bu bizim tarafımızdaki bir hata. Yazdıkların kaybolmadı; tekrar denemek çoğu zaman yeter.",
    retry: "Tekrar dene",
    home: "Ana sayfa",
  },
  en: {
    label: "Server error · 500",
    title: "Something went wrong",
    body: "This one's on our side. What you wrote isn't lost; trying again usually works.",
    retry: "Try again",
    home: "Home page",
  },
};

// The language in a `document.cookie` string, else the site default.
export function localeFromCookie(cookie: string): Locale {
  for (const part of cookie.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === LOCALE_COOKIE) {
      const value = rest.join("=");
      return isLocale(value) ? value : DEFAULT_LOCALE;
    }
  }
  return DEFAULT_LOCALE;
}
