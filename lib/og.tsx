// Shared look for the social preview cards (WhatsApp, X/Twitter, Telegram,
// LinkedIn…), drawn with next/og at 1200×630.

import type { Locale } from "@/lib/locale";
import { intlLocale } from "@/lib/translate";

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

// The mascot, drawn as a picture the card renderer can place (the app's own
// Owl component needs the theme's CSS, which a card has no access to). The
// lighter blues are for the dark cards, so the owl stays readable on navy.
const OWL_BODY = "M100 32 C140 32 158 58 157 90 C166 126 162 168 140 192 Q100 212 60 192 C38 168 34 126 43 90 C42 58 60 32 100 32 Z";
const OWL_FACE = "M100 80 C88 63 57 61 47.5 81 C40 101 58 125 100 143 C142 125 160 101 152.5 81 C143 61 112 63 100 80 Z";
const OWL_WING = "M-11 0 C-15 20 -12 44 -1 58 C3 63 9 61 11 54 C16 36 15 16 11 2 C7 -6 -7 -6 -11 0 Z";

export function owlSvg(dark = false): string {
  const body = dark ? "#3b5bb0" : "#26428b";
  const wing = dark ? "#2d4690" : "#1f336e";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><g transform="translate(0 -18)"><rect x="76" y="193" width="16" height="10" rx="5" fill="#e3af64"/><rect x="108" y="193" width="16" height="10" rx="5" fill="#e3af64"/><path fill="${body}" d="${OWL_BODY}"/><clipPath id="c"><path d="${OWL_BODY}"/></clipPath><g clip-path="url(#c)"><ellipse cx="100" cy="186" rx="33" ry="32" fill="#f4f6fb"/></g><g transform="translate(50 128) scale(-1 1)"><path fill="${wing}" d="${OWL_WING}"/></g><g transform="translate(150 128)"><path fill="${wing}" d="${OWL_WING}"/></g><path fill="#f4f6fb" d="${OWL_FACE}"/><g transform="translate(49.16 76.22) scale(.82)"><circle cx="29" cy="29" r="24.7" fill="#f4f6fb"/><circle cx="95" cy="29" r="24.7" fill="#f4f6fb"/><circle cx="31" cy="31" r="11" fill="#14214a"/><circle cx="34.8" cy="27.2" r="3.6" fill="#fff"/><circle cx="93" cy="31" r="11" fill="#14214a"/><circle cx="96.8" cy="27.2" r="3.6" fill="#fff"/><g fill="none" stroke="#e3af64" stroke-width="8.4"><circle cx="29" cy="29" r="24.7"/><circle cx="95" cy="29" r="24.7"/><path d="M52.6 24 Q62 15.5 71.4 24" stroke-width="6.4" stroke-linecap="round"/></g></g><path fill="#e3af64" d="M95 121 Q100 119.4 105 121 L101.2 130.5 Q100 132.6 98.8 130.5 Z"/></g></svg>`;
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
