// Makes the logo pictures the e-mails use (public/email/logo.jpg and
// logo@2x.jpg): the app's own wordmark, with the owl, in the dark theme on the
// brand navy. JPEG on purpose: every mail client shows it (no SVG, WebP or
// transparency), and the navy is also the header cell's background colour, so
// the band still reads when images are blocked.
//
// It draws the real <Wordmark> (components/Wordmark.tsx, Owl.tsx) in the
// running app, so the fonts and colours are the site's:
//
//   npm run dev            # in one terminal
//   node scripts/email-logo.mjs [http://localhost:3000]
//
// The mail layout (lib/emailLayout.ts) shows logo@2x.jpg at half its size
// (220 x 56), which keeps it sharp on high-density screens.

import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const BASE = process.argv[2] ?? "http://localhost:3000";
const WIDTH = 220;
const HEIGHT = 56;
const NAVY = "#0f1939";
const OUT = new URL("../public/email/", import.meta.url).pathname;

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [file, scale] of [["logo.jpg", 1], ["logo@2x.jpg", 2]]) {
    const context = await browser.newContext({ deviceScaleFactor: scale, viewport: { width: 800, height: 600 } });
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: "networkidle" });
    // The dark theme: navy ground, cream letters, amber glasses, the owl in its dark colours.
    await page.evaluate(
      ({ w, h, navy }) => {
        document.documentElement.setAttribute("data-theme", "karanlik");
        document.documentElement.setAttribute("data-scheme", "dark");
        const mark = document.querySelector('[role="img"][aria-label="Booktions"]');
        if (!mark) throw new Error("No wordmark on the page.");
        const frame = document.createElement("div");
        frame.id = "logo-frame";
        frame.style.cssText = `position:fixed;left:0;top:0;z-index:2147483647;width:${w}px;height:${h}px;display:flex;align-items:center;justify-content:center;background:${navy};color:#f6f3e7;font-size:28px;`;
        frame.appendChild(mark.cloneNode(true));
        document.body.appendChild(frame);
      },
      { w: WIDTH, h: HEIGHT, navy: NAVY },
    );
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `${OUT}${file}`, type: "jpeg", quality: 92, clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT } });
    await context.close();
    console.log(`wrote public/email/${file} (${WIDTH * scale} x ${HEIGHT * scale})`);
  }
} finally {
  await browser.close();
}
