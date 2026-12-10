import { describe, expect, test } from "vitest";
import { shareTargets } from "@/lib/shareLinks";

const url = "https://booktions.com/book/b1";
const title = "Rüzgârın Ezgisi & “Yol”";

describe("shareTargets", () => {
  const targets = Object.fromEntries(shareTargets(url, title).map((t) => [t.id, t.href]));

  test("offers X, WhatsApp, Telegram, Facebook and e-mail", () => {
    expect(Object.keys(targets)).toEqual(["x", "whatsapp", "telegram", "facebook", "email"]);
  });

  test("each address carries the page's address and title, encoded", () => {
    const u = encodeURIComponent(url);
    const text = encodeURIComponent(title);
    expect(targets.x).toBe(`https://x.com/intent/post?text=${text}&url=${u}`);
    expect(targets.telegram).toBe(`https://t.me/share/url?url=${u}&text=${text}`);
    expect(targets.facebook).toBe(`https://www.facebook.com/sharer/sharer.php?u=${u}`);
    expect(targets.email).toBe(`mailto:?subject=${text}&body=${u}`);
    expect(targets.whatsapp).toBe(`https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}`);
  });

  test("an '&' or a quote in the title cannot break out of its parameter", () => {
    for (const href of Object.values(targets)) {
      const query = new URL(href.replace("mailto:", "mailto://x")).searchParams;
      expect([...query.keys()].every((key) => ["text", "url", "u", "subject", "body"].includes(key))).toBe(true);
    }
  });

  test("no tracking parameters are added to the address", () => {
    for (const href of Object.values(targets)) expect(decodeURIComponent(href)).not.toMatch(/utm_|ref=/u);
  });
});
