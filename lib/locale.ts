// Shared by the server (layout) and the browser.

export const LOCALES = ["tr", "en", "es", "fr", "it", "ru", "zh"] as const;
export type Locale = (typeof LOCALES)[number];
export const LOCALE_COOKIE = "booktion-dil";

export function isLocale(value: unknown): value is Locale {
  return (LOCALES as readonly unknown[]).includes(value);
}

// The language before anyone chooses one. English, so the site opens the
// same for every visitor; the TR | EN switch is always one click away.
export const DEFAULT_LOCALE: Locale = "en";

// Writing tools (spelling, rhyme, read aloud, book language) and e-mails exist
// in Turkish and English; readers of the other languages get the English.
export const writingLanguage = (locale: Locale): "tr" | "en" => (locale === "tr" ? "tr" : "en");
