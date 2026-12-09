import type { Page } from "@playwright/test";
import { EN } from "../lib/i18n/en";
import { LOCALE_COOKIE, expect, signUp, t, test } from "./helpers";

// Every Turkish line of the interface, as it is written in the source, that has a
// different English version: seeing one of these on an English page means a
// line that never went through `t`. Keys with placeholders and short ones
// (which could be part of a longer English line) are left out.
const TURKISH_LINES = Object.keys(EN).filter((key) => key.length >= 12 && !key.includes("{") && t(key) !== key);

async function rawTurkishOn(page: Page): Promise<string[]> {
  const shown = await page.locator("body").innerText();
  return TURKISH_LINES.filter((line) => shown.includes(line));
}

// The page's main heading, as the Turkish source line(s) it can be. Discover
// says it is opening soon until the community has enough writings.
const KEY_PAGES: { path: string; heading: string[] }[] = [
  { path: "/my-writing", heading: ["Yazılarım"] },
  { path: "/discover", heading: ["Keşfet", "Keşfet yakında açılıyor"] },
  { path: "/account", heading: ["Hesap ve güvenlik"] },
  { path: "/membership", heading: ["Yazdığın masaya biraz renk, biraz ses."] },
];

async function expectHeading(page: Page, turkish: string[], language: "en" | "tr") {
  const expected = language === "en" ? turkish.map((line) => t(line)) : turkish;
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(expected.length === 1 ? expected[0] : new RegExp(`^(${expected.join("|")})$`));
}

async function chooseLanguage(page: Page, name: "Türkçe" | "English") {
  await page.getByRole("button", { name: "Language / Dil" }).click();
  await page.getByRole("option", { name }).click();
}

test("the language switch changes the pages' headings and leaves no Turkish source lines on English pages", async ({ page, accounts }) => {
  await signUp(page, accounts.create());
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  // English first: every key page has its English heading and none of the interface's Turkish lines.
  for (const { path, heading } of KEY_PAGES) {
    await page.goto(path);
    await expectHeading(page, heading, "en");
    // A page may still be filling in; the lines must be gone once it has settled.
    await expect.poll(() => rawTurkishOn(page)).toEqual([]);
  }

  // Switch to Turkish from the header: the page changes language where it stands, and the choice is kept.
  await page.goto("/account");
  await chooseLanguage(page, "Türkçe");
  await expect(page.locator("html")).toHaveAttribute("lang", "tr");
  await expectHeading(page, ["Hesap ve güvenlik"], "tr");
  await expect.poll(async () => (await page.context().cookies()).find((cookie) => cookie.name === LOCALE_COOKIE)?.value).toBe("tr");

  // Control for the scan above: on a Turkish page it does find the source lines, so an empty answer on an English page means something.
  expect(TURKISH_LINES.length).toBeGreaterThan(500);
  await expect.poll(async () => (await rawTurkishOn(page)).length).toBeGreaterThan(3);

  for (const { path, heading } of KEY_PAGES) {
    await page.goto(path);
    await expectHeading(page, heading, "tr");
  }

  // And back to English: headings change again, and the English pages are free of Turkish lines as before.
  await chooseLanguage(page, "English");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  for (const { path, heading } of KEY_PAGES) {
    await page.goto(path);
    await expectHeading(page, heading, "en");
    await expect.poll(() => rawTurkishOn(page)).toEqual([]);
  }
});
