import { randomBytes } from "node:crypto";
import { expect, test as base, type Locator, type Page } from "@playwright/test";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { translate, type Vars } from "../lib/translate";
import { KINDS } from "../lib/writingKinds";
import { devDeployment } from "./env";

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

// The interface is written in Turkish and shown in English; the tests read the
// English version of the very same keys, so a reworded English line follows
// along and only a changed Turkish key breaks a locator.
export function t(turkish: string, vars?: Vars) {
  return translate("en", turkish, vars);
}

export const LOCALE_COOKIE = "booktion-dil";

// A word nothing else on the dev deployment contains, for searching.
export function uniqueWord(prefix = "zq") {
  return `${prefix}${randomBytes(5).toString("hex")}`;
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

export type Account = { username: string; password: string };

export function newAccount(): Account {
  return {
    username: `e2e-${randomBytes(5).toString("hex")}`,
    // Long and random: the sign-up refuses short or common passwords.
    password: `Pw-${randomBytes(12).toString("base64url")}`,
  };
}

// Signed out: what any visitor of the site can ask the backend. Signed-in
// sessions below start from one of these.
export function anonymousClient(): ConvexHttpClient {
  return new ConvexHttpClient(devDeployment().url, { logger: false });
}

export type ApiSession = { convex: ConvexHttpClient; userId: Id<"users"> };

// Makes an account through the API, without a screen, and returns it signed in.
// Throws if the sign-up is refused.
export async function apiSignUp(account: Account): Promise<ApiSession> {
  const convex = anonymousClient();
  const result = await convex.mutation(api.auth.signUpWithUsernamePassword, account);
  if (result.status !== "complete") throw new Error(`Could not sign ${account.username} up: ${JSON.stringify(result.userError)}`);
  convex.setAuth(result.tokens.accessToken);
  return { convex, userId: result.tokens.userId as Id<"users"> };
}

// A signed-in API session for an account, for setting up or checking data
// without going through the screens. Null when the credentials don't work (the
// account was never made, or is gone).
export async function apiSession(account: Account): Promise<ApiSession | null> {
  const convex = anonymousClient();
  const result = await convex.mutation(api.auth.signInWithUsernamePassword, account);
  if (result.status !== "complete") return null;
  convex.setAuth(result.tokens.accessToken);
  return { convex, userId: result.tokens.userId as Id<"users"> };
}

// Deletes the account the same way the "Delete my account" button does. Quiet
// when there is nothing to delete.
export async function apiDeleteAccount(account: Account): Promise<void> {
  const session = await apiSession(account);
  if (!session) return;
  const { error } = await session.convex.action(api.users.deleteAccount, account);
  if (error) throw new Error(`Could not delete ${account.username}: ${error}`);
}

// Every account a test makes is tracked here and deleted when the test ends,
// whether it passed or failed and whatever state the page was left in.
export type Accounts = { create: () => Account; track: (account: Account) => Account };

export const test = base.extend<{ accounts: Accounts }>({
  // Playwright wants a destructured first argument; this fixture needs nothing from it.
  accounts: async ({}, provide) => {
    const made: Account[] = [];
    const accounts: Accounts = {
      track: (account) => {
        made.push(account);
        return account;
      },
      create: () => accounts.track(newAccount()),
    };
    try {
      await provide(accounts);
    } finally {
      const failures: unknown[] = [];
      for (const account of made) {
        await apiDeleteAccount(account).catch((error: unknown) => failures.push(error));
      }
      if (failures.length > 0) throw new Error(`Cleanup failed: ${failures.map(String).join("; ")}`);
    }
  },
});

export { expect };

// ---------------------------------------------------------------------------
// Signing in and out through the screens
// ---------------------------------------------------------------------------

// A click that only does something once React has hydrated the page: retried
// until its effect shows.
async function clickUntil(target: Locator, effect: () => Promise<void>) {
  await expect(async () => {
    await target.click();
    await effect();
  }).toPass({ timeout: 30_000 });
}

export async function openSignIn(page: Page, next?: string) {
  await page.goto(next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in");
  const tab = page.getByRole("tab", { name: t("Giriş yap") });
  await clickUntil(tab, () => expect(tab).toHaveAttribute("aria-selected", "true", { timeout: 1_500 }));
}

export async function fillCredentials(page: Page, account: Account) {
  await page.getByLabel(t("Kullanıcı adı"), { exact: true }).fill(account.username);
  await page.getByLabel(t("Şifre"), { exact: true }).fill(account.password);
}

// Makes the account on the sign-up screen and waits for the writer's desk.
export async function signUp(page: Page, account: Account) {
  await page.goto("/sign-in");
  const tab = page.getByRole("tab", { name: t("Hesap aç") });
  await clickUntil(tab, () => expect(tab).toHaveAttribute("aria-selected", "true", { timeout: 1_500 }));
  await fillCredentials(page, account);
  await page.getByRole("button", { name: t("Hesabı aç") }).click();
  await expect(page).toHaveURL(/\/my-writing$/);
  await expect(page.getByRole("heading", { level: 1, name: t("Yazılarım") })).toBeVisible();
}

export async function signIn(page: Page, account: Account, next?: string) {
  await openSignIn(page, next);
  await fillCredentials(page, account);
  await page.getByRole("button", { name: t("Giriş yap") }).click();
}

// Deletes the signed-in account through the Account page, typing the name and
// password again as the form asks.
export async function deleteAccountOnScreen(page: Page, account: Account) {
  await page.goto("/account");
  await page.getByRole("button", { name: t("Hesabımı sil") }).click();
  await page.getByLabel(t("Onaylamak için kullanıcı adını yaz: {name}", { name: `@${account.username}` })).fill(account.username);
  await page.getByLabel(t("Şifren")).fill(account.password);
  await page.getByRole("button", { name: t("Hesabımı kalıcı olarak sil") }).click();
}

// ---------------------------------------------------------------------------
// Writings
// ---------------------------------------------------------------------------

export type KindKey = keyof typeof KINDS;

// Creates a writing of this kind from the "new writing" chooser and waits for
// its first screen. The id comes from the address. A card clicked before the
// page has hydrated (or before the account has loaded) does nothing, so the
// click is repeated until the new writing opens.
export async function createWriting(page: Page, kind: KindKey): Promise<Id<"books">> {
  await page.goto("/new");
  // The kind's name opens the card's label, which goes on with its pitch ("Book Novels and…").
  const card = page.getByRole("button", { name: new RegExp(`^${t(KINDS[kind].label)}\\b`) });
  await expect(async () => {
    if (!/\/book\//u.test(page.url())) await card.click({ timeout: 2_000 });
    await expect(page).toHaveURL(/\/book\/[^/]+(\/write)?$/, { timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  const match = /\/book\/([^/?#]+)/u.exec(new URL(page.url()).pathname);
  if (!match) throw new Error(`No book id in ${page.url()}`);
  return match[1] as Id<"books">;
}

// The editable text of the editor, in a chapter or in a project document.
export function editorBody(page: Page): Locator {
  return page.locator(".writing-surface .ProseMirror[contenteditable='true']");
}

export function chapterTitleField(page: Page): Locator {
  return page.getByRole("textbox", { name: t("Başlık"), exact: true });
}

// The save indicator on the writing screen.
export function saveStatus(page: Page): Locator {
  return page.locator("header [aria-live='polite']").first();
}

// Types a chapter's title and text and waits until the bar says it is saved.
// Returns the chapter's id, which the first save puts in the address.
export async function writeChapter(page: Page, chapter: { title: string; text: string }): Promise<Id<"chapters">> {
  await chapterTitleField(page).fill(chapter.title);
  await editorBody(page).click();
  await page.keyboard.type(chapter.text);
  await expect(saveStatus(page)).toContainText(t("Kaydedildi"));
  await expect(page).toHaveURL(/\/chapter\/[^/]+\/edit$/);
  const match = /\/chapter\/([^/]+)\/edit$/u.exec(new URL(page.url()).pathname);
  return match![1] as Id<"chapters">;
}

// Opens the writing's settings (name, who can see it, +18…) from the writing
// screen's top bar. An unnamed writing's button asks for its name instead.
export async function openBookSettings(page: Page) {
  await page.getByRole("button", { name: new RegExp(`^(${t("Yazı ayarları")}|${t("Yazına ad ver")})$`) }).click();
}

// Publishes the chapter being written and ends on its reading page. A private
// writing asks first who may read it: `answer` picks "anyone with the link"
// or "only me". Leave it out for a writing that is already public.
export async function publishChapter(page: Page, answer?: "link" | "private") {
  await page.getByRole("button", { name: t("Yayınla"), exact: true }).click();
  if (answer) {
    const ask = page.getByRole("dialog");
    await ask.getByRole("button", { name: answer === "link" ? t("Bağlantıyla aç ve yayınla") : t("Gizli kalsın, yine de yayınla") }).click();
  }
  await expect(page).toHaveURL(/\/book\/[^/]+\/chapter\/[^/]+$/);
}
