// Shared look for the social preview cards (WhatsApp, X/Twitter, Telegram,
// LinkedIn…), drawn with next/og at 1200×630.

import type { Locale } from "@/lib/locale";
import { intlLocale } from "@/lib/translate";
import { owlSvg } from "@/lib/owlSvg";

export { owlSvg };

export const OG_SIZE = { width: 1200, height: 630 };

export const BRAND = {
  ink: "#0f1939",
  paper: "#f6f3e7",
  caramel: "#e3af64",
  sapphire: "#8fa2e6",
  muted: "#a9b1cf",
};

// EB Garamond, subset to just the letters the card uses. Falls back to the
// default font if Google Fonts can't be reached in time. Both requests give
// up after a few seconds (a slow font host must not hang the card) and are
// cached for a day, since the same title asks for the same subset.
const FONT_TIMEOUT_MS = 4000;
const FONT_REVALIDATE_S = 86400;

export async function garamond(text: string, weight = 500): Promise<ArrayBuffer | null> {
  try {
    const css = await fetch(
      `https://fonts.googleapis.com/css2?family=EB+Garamond:wght@${weight}&text=${encodeURIComponent(text)}`,
      {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; og-image)" },
        signal: AbortSignal.timeout(FONT_TIMEOUT_MS),
        next: { revalidate: FONT_REVALIDATE_S },
      },
    ).then((r) => r.text());
    const url = /src: url\((.+?)\) format\('(opentype|truetype)'\)/u.exec(css)?.[1];
    if (!url) return null;
    return await fetch(url, {
      signal: AbortSignal.timeout(FONT_TIMEOUT_MS),
      next: { revalidate: FONT_REVALIDATE_S },
    }).then((r) => r.arrayBuffer());
  } catch {
    return null;
  }
}

export function Diamond({ size = 18 }: { size?: number }) {
  return (
    <div
      style={{
        width: size,
        height: size,
        background: BRAND.caramel,
        transform: "rotate(45deg)",
        marginLeft: size * 0.6,
        marginBottom: size * 0.4,
      }}
    />
  );
}

export function OwlMark({ size, dark = false }: { size: number; dark?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element -- drawn by the card renderer, not the page
  return <img alt="" width={size} height={size} src={`data:image/svg+xml;utf8,${encodeURIComponent(owlSvg(dark))}`} />;
}

// ---- The branded card every shareable page uses ---------------------------

export type OgCardContent = {
  // The small caps line above the title: the kind of writing, "Chapter", "Quote"…
  eyebrow: string;
  title: string;
  // A few lines under the title: an excerpt, a bio, the passage's source.
  body?: string;
  // Who or what it is from, bottom left; "Booktions" always sits bottom right.
  footer?: string;
  // A passage: the title is set as a quotation, with a large opening mark.
  quote?: boolean;
};

// A bigger title for a short one: the card stays readable at thumbnail size.
export function titleSize(text: string, quote = false) {
  const length = [...text].length;
  if (quote) return length > 200 ? 40 : length > 120 ? 48 : length > 60 ? 60 : 76;
  return length > 60 ? 64 : length > 32 ? 84 : 108;
}

// The page of a book lying on the desk, the same for every kind of card.
function OgCardView({ card, font, upper }: { card: OgCardContent; font: boolean; upper: string }) {
  const quote = card.quote === true;
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        padding: 56,
        background: `radial-gradient(70% 90% at 0% 0%, rgba(227,175,100,0.3), rgba(227,175,100,0) 60%), ${BRAND.ink}`,
        fontFamily: font ? "Garamond" : "serif",
      }}
    >
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "52px 64px",
          background: BRAND.paper,
          color: BRAND.ink,
          borderRadius: 18,
          boxShadow: "0 30px 60px rgba(0,0,0,0.35)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 28, letterSpacing: 5, color: "#9a6a22" }}>
          <div style={{ width: 40, height: 2, background: BRAND.caramel }} />
          {upper}
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: titleSize(card.title, quote), lineHeight: quote ? 1.18 : 1.05, letterSpacing: quote ? 0 : -1, lineClamp: quote ? 6 : 3 }}>
            {quote ? `“${card.title}”` : card.title}
          </div>
          {card.body ? (
            <div style={{ display: "flex", marginTop: 22, fontSize: 32, lineHeight: 1.3, color: "#535b78", lineClamp: 3 }}>{card.body}</div>
          ) : null}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", fontSize: 32 }}>
          <div style={{ display: "flex", color: "#535b78", lineClamp: 1 }}>{card.footer ?? ""}</div>
          <div style={{ display: "flex", alignItems: "center", fontSize: 40 }}>
            <OwlMark size={64} />
            <div style={{ display: "flex", marginLeft: 12 }}>Booktions</div>
          </div>
        </div>
      </div>
    </div>
  );
}

// The card as a PNG. The font is cut to the letters on the card (Turkish
// ones included, in capitals too). The response is cached for a few minutes
// by browsers and the CDN: long enough that a viral link does not hit the
// backend on every preview, short enough that a writing turned private or +18
// stops showing its title soon.
export const OG_CACHE_SECONDS = 600;

export async function cardImage(card: OgCardContent, locale: Locale): Promise<Response> {
  const { ImageResponse } = await import("next/og");
  const upper = card.eyebrow.toLocaleUpperCase(intlLocale(locale));
  const font = await garamond(`${card.title}${card.body ?? ""}${card.footer ?? ""}${upper}Booktions“”`);
  return new ImageResponse(<OgCardView card={card} font={font !== null} upper={upper} />, {
    ...OG_SIZE,
    fonts: font ? [{ name: "Garamond", data: font, weight: 500, style: "normal" }] : undefined,
    headers: { "Cache-Control": `public, max-age=${OG_CACHE_SECONDS}, s-maxage=${OG_CACHE_SECONDS}, stale-while-revalidate=${OG_CACHE_SECONDS * 6}` },
  });
}
