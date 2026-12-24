import { hasCatalog, registerCatalog, type Catalog } from "@/lib/translate";
import type { Locale } from "@/lib/locale";

// Turkish and English ship with the app; the other catalogs are only fetched
// by readers who use them.
const LOADERS: Partial<Record<Locale, () => Promise<{ default: unknown }>>> = {
  es: () => import("./es.json"),
  fr: () => import("./fr.json"),
  it: () => import("./it.json"),
  ru: () => import("./ru.json"),
  zh: () => import("./zh.json"),
};

const pending = new Map<Locale, Promise<void>>();

export const needsCatalog = (locale: Locale) => locale in LOADERS && !hasCatalog(locale);

// The same promise on every call, so React's `use` can wait on it.
export function loadCatalog(locale: Locale): Promise<void> {
  let promise = pending.get(locale);
  if (!promise) {
    promise = (LOADERS[locale]?.() ?? Promise.resolve(null)).then(
      (module) => {
        if (module) registerCatalog(locale, module.default as Catalog);
      },
      () => {
        // A dropped connection: the page reads in English and tries again next time.
        pending.delete(locale);
      },
    );
    pending.set(locale, promise);
  }
  return promise;
}
