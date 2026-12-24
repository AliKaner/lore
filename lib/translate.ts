import { EN } from "@/lib/i18n/en";
import type { Locale } from "@/lib/locale";

// Shared by server and client components (lib/i18n.tsx wraps it in a hook,
// lib/serverI18n.ts reads the language from the cookie).

// Booktions is written in Turkish; every Turkish string the interface shows
// goes through `t`, which returns it as is in Turkish and its English
// version (lib/i18n/en) in English. `{name}` placeholders are filled from
// `vars`; an English entry can be a function when it needs plurals.

export type Vars = Record<string, string | number>;
export type Entry = string | ((vars: Vars) => string);

// The other languages, written as data: a string, or for a count the forms of
// that language (one/other, or one/few/many in Russian) and the variable counted.
export type Catalog = Record<string, string | { n: string; f: string[] }>;

const catalogs: Partial<Record<Locale, Catalog>> = {};

export const hasCatalog = (locale: Locale) => locale in catalogs;
export function registerCatalog(locale: Locale, catalog: Catalog) {
  catalogs[locale] = catalog;
}

const TAGS: Record<Locale, string> = { tr: "tr-TR", en: "en-GB", es: "es-ES", fr: "fr-FR", it: "it-IT", ru: "ru-RU", zh: "zh-CN" };

const rules = new Map<Locale, Intl.PluralRules>();

// Counts arrive as numbers or already formatted ("1.234"): only the digits matter.
function pluralForm(locale: Locale, forms: string[], count: string | number | undefined) {
  let rule = rules.get(locale);
  if (!rule) rules.set(locale, (rule = new Intl.PluralRules(TAGS[locale])));
  const category = rule.select(Number(String(count ?? "").replace(/\D/gu, "")));
  if (category === "one") return forms[0];
  return forms.length > 2 && category === "few" ? forms[1] : forms[forms.length - 1];
}

function fill(text: string, vars?: Vars) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/gu, (match, key: string) => (key in vars ? String(vars[key]) : match));
}

// Server errors arrive wrapped ("[CONVEX M(...)] ... Uncaught Error: …").
function bareMessage(text: string) {
  const match = /Uncaught Error: ([^\n]+)/u.exec(text);
  return match ? match[1].trim() : text;
}

export function translate(locale: Locale, text: string, vars?: Vars): string {
  // Turkish is the source text, but a wrapped server error still shows only its own message.
  if (locale === "tr") return fill(bareMessage(text), vars);
  // English stands in until a catalog has arrived, and for anything it lacks.
  // Own keys only: "constructor" or "toString" must not read the prototype.
  const catalog = catalogs[locale];
  if (catalog) {
    const key = Object.hasOwn(catalog, text) ? text : bareMessage(text);
    if (Object.hasOwn(catalog, key)) {
      const found = catalog[key];
      return fill(typeof found === "string" ? found : pluralForm(locale, found.f, vars?.[found.n]), vars);
    }
  }
  const own = (key: string) => (Object.hasOwn(EN, key) ? EN[key] : undefined);
  const entry = own(text) ?? own(bareMessage(text));
  if (entry === undefined) {
    return fill(bareMessage(text), vars);
  }
  return typeof entry === "function" ? entry(vars ?? {}) : fill(entry, vars);
}

export function intlLocale(locale: Locale) {
  return TAGS[locale];
}
