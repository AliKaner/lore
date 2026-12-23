import { ImageResponse } from "next/og";
import { BRAND, Diamond, OG_SIZE, OwlMark, garamond } from "@/lib/og";

// The card every link to booktions.com shows (X, WhatsApp, Telegram, LinkedIn…).
// English on purpose: the crawlers that fetch it send no language, and the
// site's own default is English too (SITE_TEXT in lib/site.ts).
export const alt = "Booktions — A desk for every kind of writing";
export const size = OG_SIZE;
export const contentType = "image/png";

const TITLE = "Booktions";
const TAGLINE = "A desk for every kind of writing";
const SUB = "Novels, poems and projects. Stories that branch. Free to write, free to read.";
const EYEBROW = "WRITE · BRANCH · READ";

export default async function Image() {
  const font = await garamond(`${TITLE}${TAGLINE}${SUB}${EYEBROW}`);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "72px 88px",
          background: `radial-gradient(70% 90% at 10% 0%, rgba(227,175,100,0.35), rgba(227,175,100,0) 60%), radial-gradient(80% 100% at 90% 100%, rgba(81,106,200,0.45), rgba(81,106,200,0) 70%), ${BRAND.ink}`,
          color: BRAND.paper,
          fontFamily: font ? "Garamond" : "serif",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", height: "100%", flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 28, color: BRAND.caramel, letterSpacing: 6 }}>
            <div style={{ width: 44, height: 2, background: BRAND.caramel }} />
            {EYEBROW}
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", alignItems: "flex-end", fontSize: 140, lineHeight: 1, letterSpacing: -2 }}>
              {TITLE}
              <Diamond size={24} />
            </div>
            <div style={{ display: "flex", fontSize: 54, marginTop: 18, color: BRAND.paper, maxWidth: 640 }}>{TAGLINE}</div>
          </div>
          <div style={{ display: "flex", fontSize: 28, color: BRAND.muted, maxWidth: 700 }}>{SUB}</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 360, height: 360, marginLeft: 40 }}>
          <OwlMark size={340} dark />
        </div>
      </div>
    ),
    {
      ...size,
      fonts: font ? [{ name: "Garamond", data: font, weight: 500, style: "normal" }] : undefined,
    },
  );
}
