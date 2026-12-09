"use client";

import { useSyncExternalStore } from "react";
import { GLOBAL_ERROR_TEXT, localeFromCookie } from "@/lib/globalErrorText";
import { DEFAULT_LOCALE } from "@/lib/locale";

const subscribe = () => () => {};

// The last resort: the layout itself failed, so there is no theme, no
// translations and no providers to lean on. Plain, and with a way out. The
// text comes from its own small dictionary, in the language cookie's language
// (the server render and hydration use the site default, then the browser's
// cookie takes over).
export default function GlobalError({ retry }: { retry: () => void }) {
  const locale = useSyncExternalStore(subscribe, () => localeFromCookie(document.cookie), () => DEFAULT_LOCALE);
  const text = GLOBAL_ERROR_TEXT[locale];
  return (
    <html lang={locale}>
      <body style={{ margin: 0, fontFamily: "Georgia, serif", background: "#f6f3e7", color: "#1b2447" }}>
        <main style={{ maxWidth: 520, margin: "20vh auto", padding: "0 24px", textAlign: "center" }}>
          <p style={{ fontSize: 12, letterSpacing: "0.18em", textTransform: "uppercase", opacity: 0.6 }}>{text.label}</p>
          <h1 style={{ fontSize: 34, margin: "12px 0" }}>{text.title}</h1>
          <p style={{ lineHeight: 1.6, opacity: 0.8 }}>{text.body}</p>
          <p style={{ marginTop: 24 }}>
            <button
              onClick={() => retry()}
              style={{ padding: "10px 22px", borderRadius: 999, border: 0, background: "#e3af64", color: "#1b2447", fontSize: 16, cursor: "pointer" }}
            >
              {text.retry}
            </button>{" "}
            <button
              // A full reload on purpose: this boundary replaces the whole app, so the router may be what broke.
              // eslint-disable-next-line @next/next/no-location-assign-relative-destination
              onClick={() => window.location.assign("/")}
              style={{ marginLeft: 12, padding: 0, border: 0, background: "none", color: "inherit", fontSize: 16, textDecoration: "underline", cursor: "pointer" }}
            >
              {text.home}
            </button>
          </p>
        </main>
      </body>
    </html>
  );
}
