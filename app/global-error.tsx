"use client";

// The last resort: the layout itself failed, so there is no theme, no
// translations and no providers to lean on. Plain, and with a way out.
export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="tr">
      <body style={{ margin: 0, fontFamily: "Georgia, serif", background: "#f6f3e7", color: "#1b2447" }}>
        <main style={{ maxWidth: 520, margin: "20vh auto", padding: "0 24px", textAlign: "center" }}>
          <p style={{ fontSize: 12, letterSpacing: "0.18em", textTransform: "uppercase", opacity: 0.6 }}>Sunucu hatası · 500</p>
          <h1 style={{ fontSize: 34, margin: "12px 0" }}>Bir şeyler ters gitti</h1>
          <p style={{ lineHeight: 1.6, opacity: 0.8 }}>
            Bu bizim tarafımızdaki bir hata. Yazdıkların kaybolmadı; tekrar denemek çoğu zaman yeter.
          </p>
          <p style={{ marginTop: 24 }}>
            <button
              onClick={() => retry()}
              style={{ padding: "10px 22px", borderRadius: 999, border: 0, background: "#e3af64", color: "#1b2447", fontSize: 16, cursor: "pointer" }}
            >
              Tekrar dene
            </button>{" "}
            <button
              onClick={() => window.location.assign("/")}
              style={{ marginLeft: 12, padding: 0, border: 0, background: "none", color: "inherit", fontSize: 16, textDecoration: "underline", cursor: "pointer" }}
            >
              Ana sayfa
            </button>
          </p>
        </main>
      </body>
    </html>
  );
}
