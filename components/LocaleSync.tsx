"use client";

import { writingLanguage } from "@/lib/locale";
import { useEffect, useRef } from "react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { useI18n, type Locale } from "@/lib/i18n";

// Tells the server which language the signed-in reader uses, so the e-mails
// we send them come in it. The cookie stays what the pages render from; this
// only reports it: once if the account has none stored yet, and whenever the
// reader switches language. No UI, and a failure is not worth a word.
export default function LocaleSync() {
  const { isAuthenticated } = useConvexAuth();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  const { locale } = useI18n();
  const setLocale = useMutation(api.users.setLocale);
  // The language of the interface the last time we looked while signed in.
  const seen = useRef<Locale | null>(null);
  const signedIn = Boolean(me);
  const stored = me?.locale;

  useEffect(() => {
    if (!signedIn) {
      seen.current = null;
      return;
    }
    const changed = seen.current !== null && seen.current !== locale;
    const backfill = seen.current === null && stored === undefined;
    seen.current = locale;
    if (!changed && !backfill) return;
    void (async () => {
      try {
        // The e-mails are written in Turkish and English only.
        await setLocale({ locale: writingLanguage(locale) });
      } catch {
        // Silent: the cookie still decides what the pages show.
      }
    })();
  }, [signedIn, stored, locale, setLocale]);

  return null;
}
