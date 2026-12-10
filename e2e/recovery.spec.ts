import { randomBytes } from "node:crypto";
import type { Browser, Locator, Page } from "@playwright/test";
import { api } from "../convex/_generated/api";
import { DICTIONARY, type EmailTemplate } from "../lib/emailTemplates";
import { anonymousClient, apiSession, expect, fillCredentials, openSignIn, signIn, signUp, t, test, type Account } from "./helpers";

// Account recovery, end to end: a recovery e-mail (added, verified, used to reset a
// forgotten password) and recovery codes. Mail is not sent: with no Resend key the
// dev deployment writes it to its outbox, which the tests read through
// `email:devOutbox`. That needs, on the dev deployment (see README.md): EMAIL_TOKEN_PEPPER,
// SITE_URL=http://localhost:3000 and EMAIL_DEV_OUTBOX=1.

// The password component lets an account check its password 5 times, then once a
// minute, and every sign-in, every "current password" on a form and the clean-up that
// deletes the account (two checks) spends one: the specs below keep within that.
const NEW_PASSWORD = () => `New-${randomBytes(12).toString("base64url")}`;
const CODE = /[A-Z2-9]{6}(?:-[A-Z2-9]{6}){3}/u;
const LINK = /https?:\/\/[^\s]+\/reset-password\?token=[\w-]+/u;

type Mail = { template: string; subject: string; body: string; createdAt: number };

// The newest mail of this kind written for the address.
async function waitForMail(to: string, template: EmailTemplate): Promise<Mail> {
  const client = anonymousClient();
  let found: Mail | undefined;
  await expect
    .poll(
      async () => {
        const rows = await client.query(api.email.devOutbox, { to });
        if (rows === null) throw new Error("The dev outbox is off: set EMAIL_DEV_OUTBOX=1 on the dev deployment (npx convex env set EMAIL_DEV_OUTBOX 1).");
        found = rows.find((row) => row.template === template);
        return found !== undefined;
      },
      { timeout: 30_000, message: `no ${template} mail for ${to}` },
    )
    .toBe(true);
  return found!;
}

const mailCount = async (to: string) => (await anonymousClient().query(api.email.devOutbox, { to }))?.length ?? 0;

const section = (page: Page, heading: string): Locator =>
  page.locator("section").filter({ has: page.getByRole("heading", { level: 2, name: t(heading), exact: true }) });

const english = (template: EmailTemplate) => DICTIONARY.en.templates[template].subject;

// A visitor who is not signed in anywhere (another browser).
async function visitor(browser: Browser) {
  const context = await browser.newContext({ storageState: { cookies: [{ name: "booktion-dil", value: "en", domain: "localhost", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" }], origins: [] } });
  return { context, page: await context.newPage() };
}

async function addRecoveryEmail(page: Page, account: Account, email: string) {
  await page.goto("/account");
  const box = section(page, "Kurtarma e-postası");
  await expect(box.getByTestId("recovery-email-status")).toHaveText(t("Henüz bir kurtarma e-postası eklemedin."));
  await box.getByLabel(t("E-posta adresi"), { exact: true }).fill(email);
  await box.getByLabel(t("Şu anki şifren"), { exact: true }).fill(account.password);
  await box.getByRole("button", { name: t("Kod gönder") }).click();
  // The form turns into the one that asks for the code.
  await expect(box.getByRole("form", { name: t("Kodu gir") })).toBeVisible();
  return box;
}

test("a recovery e-mail is verified, resets a forgotten password, and ends the old sessions", async ({ page, browser, accounts }) => {
  const account = accounts.create();
  const previous = { ...account };
  const email = `${account.username}@example.com`;
  await signUp(page, account);

  // Add the address: it is pending, not usable, and the mail is in the language the account chose.
  const box = await addRecoveryEmail(page, account, email);
  const verification = await waitForMail(email, "verify-email");
  expect(verification.subject).toBe(english("verify-email"));
  const code = CODE.exec(verification.body)![0];

  // Before it is verified it resets nothing.
  const stranger = await visitor(browser);
  try {
    await stranger.page.goto("/forgot-password");
    await stranger.page.getByLabel(t("Kullanıcı adın ya da e-posta adresin")).fill(email);
    await stranger.page.getByRole("button", { name: t("Sıfırlama bağlantısı gönder") }).click();
    await expect(stranger.page.getByRole("status")).toBeVisible();
    expect(await mailCount(email)).toBe(1);

    // A wrong code is refused; the right one verifies.
    await box.getByLabel(t("Doğrulama kodu")).fill("AAAAAA-AAAAAA-AAAAAA-AAAAAA");
    await box.getByRole("button", { name: t("Doğrula") }).click();
    await expect(box.getByRole("alert").filter({ hasText: t("Kod geçersiz ya da süresi dolmuş.") })).toBeVisible();
    await box.getByLabel(t("Doğrulama kodu")).fill(code);
    await box.getByRole("button", { name: t("Doğrula") }).click();
    await expect(box.getByTestId("recovery-email-status")).toContainText(t("Doğrulanmış kurtarma e-postan:"));
    await expect(box.getByTestId("recovery-email-status")).toContainText("@example.com");
    // The address is shown masked, never whole.
    await expect(box.getByTestId("recovery-email-status")).not.toContainText(email);

    // Forgot password, by username: the answer is the neutral one, and a link is mailed.
    const forgot = stranger.page;
    await forgot.goto("/sign-in");
    await forgot.getByRole("link", { name: t("Şifreni mi unuttun?") }).click();
    await expect(forgot).toHaveURL(/\/forgot-password$/);
    await forgot.getByLabel(t("Kullanıcı adın ya da e-posta adresin")).fill(account.username);
    await forgot.getByRole("button", { name: t("Sıfırlama bağlantısı gönder") }).click();
    const neutral = t("Hesabın doğrulanmış bir kurtarma e-postası varsa, şifre sıfırlama bağlantısını gönderdik. Birkaç dakika içinde gelen kutunu (ve spam klasörünü) kontrol et.");
    await expect(forgot.getByRole("status")).toContainText(neutral);

    // A name nobody has gets the very same answer, and no mail.
    const unknown = await visitor(browser);
    try {
      await unknown.page.goto("/forgot-password");
      await unknown.page.getByLabel(t("Kullanıcı adın ya da e-posta adresin")).fill(`nobody-${randomBytes(4).toString("hex")}`);
      await unknown.page.getByRole("button", { name: t("Sıfırlama bağlantısı gönder") }).click();
      await expect(unknown.page.getByRole("status")).toContainText(neutral);
    } finally {
      await unknown.context.close();
    }

    const reset = await waitForMail(email, "password-reset");
    expect(reset.subject).toBe(english("password-reset"));
    const link = new URL(LINK.exec(reset.body)![0]);
    expect(link.pathname).toBe("/reset-password");

    // The link opens the form, and the token leaves the address bar at once.
    await forgot.goto(`${link.pathname}${link.search}`);
    await expect(forgot).toHaveURL((url) => url.pathname === "/reset-password" && url.search === "");
    const fresh = NEW_PASSWORD();
    await forgot.getByLabel(t("Yeni şifre"), { exact: true }).fill(fresh);
    await forgot.getByLabel(t("Yeni şifre (tekrar)"), { exact: true }).fill(`${fresh}x`);
    await forgot.getByRole("button", { name: t("Şifreyi değiştir") }).click();
    await expect(forgot.getByText(t("İki şifre aynı değil."))).toBeVisible();
    await forgot.getByLabel(t("Yeni şifre (tekrar)"), { exact: true }).fill(fresh);
    await forgot.getByRole("button", { name: t("Şifreyi değiştir") }).click();
    await expect(forgot.getByRole("status")).toContainText(t("Şifren değişti. Bütün oturumların kapatıldı, yeni şifrenle giriş yap."));
    account.password = fresh; // the clean-up deletes the account with its new password

    // The notice reached the address.
    expect((await waitForMail(email, "password-changed")).subject).toBe(english("password-changed"));

    // The link is single-use.
    await forgot.goto(`${link.pathname}${link.search}`);
    await forgot.getByLabel(t("Yeni şifre"), { exact: true }).fill(NEW_PASSWORD());
    await forgot.getByLabel(t("Yeni şifre (tekrar)"), { exact: true }).fill(await forgot.getByLabel(t("Yeni şifre"), { exact: true }).inputValue());
    await forgot.getByRole("button", { name: t("Şifreyi değiştir") }).click();
    await expect(forgot.getByRole("heading", { name: t("Bağlantı geçersiz") })).toBeVisible();

    // The old password no longer works; the new one does.
    expect(await apiSession(previous)).toBeNull();
    await openSignIn(forgot);
    await fillCredentials(forgot, { username: account.username, password: fresh });
    await forgot.getByRole("button", { name: t("Giriş yap") }).click();
    await expect(forgot).toHaveURL(/\/my-writing$/);
  } finally {
    await stranger.context.close();
  }

  // The session that existed before the reset is dead.
  await page.goto("/account");
  await expect(page).toHaveURL(/\/sign-in\?next=/);
});

test("changing and removing the recovery e-mail asks for the password and tells the old address", async ({ page, accounts }) => {
  const account = accounts.create();
  const first = `${account.username}-a@example.com`;
  const second = `${account.username}-b@example.com`;
  await signUp(page, account);
  const box = await addRecoveryEmail(page, account, first);
  await box.getByLabel(t("Doğrulama kodu")).fill(CODE.exec((await waitForMail(first, "verify-email")).body)![0]);
  await box.getByRole("button", { name: t("Doğrula") }).click();
  await expect(box.getByTestId("recovery-email-status")).toContainText(t("Doğrulanmış kurtarma e-postan:"));

  // A change asks for the password again, and the old address is told once the new one is verified.
  await box.getByLabel(t("E-posta adresi"), { exact: true }).fill(second);
  await box.getByLabel(t("Şu anki şifren"), { exact: true }).fill(account.password);
  await box.getByRole("button", { name: t("Adresi değiştir") }).last().click();
  await box.getByLabel(t("Doğrulama kodu")).fill(CODE.exec((await waitForMail(second, "verify-email")).body)![0]);
  await box.getByRole("button", { name: t("Doğrula") }).click();
  const notice = await waitForMail(first, "email-changed");
  expect(notice.subject).toBe(english("email-changed"));
  expect(notice.body).not.toContain(second);

  // Removing it needs the password too, and the address that was removed is told.
  await box.getByRole("button", { name: t("Kurtarma e-postasını kaldır") }).click();
  const removal = box.getByRole("form", { name: t("Kurtarma e-postasını kaldır") });
  await removal.getByLabel(t("Şu anki şifren")).fill(account.password);
  await removal.getByRole("button", { name: t("Evet, kaldır") }).click();
  await expect(box.getByTestId("recovery-email-status")).toHaveText(t("Henüz bir kurtarma e-postası eklemedin."));
  expect((await waitForMail(second, "email-changed")).subject).toBe(DICTIONARY.en.templates["email-removed"].subject);
});

test("recovery codes are shown once, regenerating kills the old ones, and one resets a password", async ({ page, browser, accounts }) => {
  const account = accounts.create();
  await signUp(page, account);
  await page.goto("/account");
  const box = section(page, "Kurtarma kodları");

  await expect(box.getByTestId("recovery-codes-left")).toHaveText(t("{n} kod kaldı", { n: 0 }));
  await box.getByLabel(t("Şu anki şifren")).fill(account.password);
  await box.getByRole("button", { name: t("Kodları oluştur") }).click();
  const list = box.getByTestId("recovery-codes").locator("li");
  await expect(list).toHaveCount(8);
  const first = (await list.allTextContents()).map((text) => text.trim());
  expect(new Set(first).size).toBe(8);
  for (const code of first) expect(code).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/u);
  await box.getByRole("button", { name: t("Kaydettim, kapat") }).click();
  // Shown once: gone after closing, and a reload shows only how many are left.
  await expect(box.getByTestId("recovery-codes")).toHaveCount(0);
  await page.reload();
  await expect(box.getByTestId("recovery-codes")).toHaveCount(0);
  await expect(box.getByTestId("recovery-codes-left")).toHaveText(t("{n} kod kaldı", { n: 8 }));

  // Regenerating gives eight different ones and the old set stops working.
  await box.getByLabel(t("Şu anki şifren")).fill(account.password);
  await box.getByRole("button", { name: t("Yeniden oluştur") }).click();
  await expect(list).toHaveCount(8);
  const second = (await list.allTextContents()).map((text) => text.trim());
  expect(second.some((code) => first.includes(code))).toBe(false);
  await box.getByRole("button", { name: t("Kaydettim, kapat") }).click();

  const stranger = await visitor(browser);
  try {
    const forgot = stranger.page;
    await forgot.goto("/forgot-password");
    await forgot.getByRole("button", { name: t("Kurtarma kodum var") }).click();
    const fresh = NEW_PASSWORD();
    const fill = async (code: string) => {
      await forgot.getByLabel(t("Kullanıcı adı"), { exact: true }).fill(account.username);
      await forgot.getByLabel(t("Kurtarma kodu"), { exact: true }).fill(code);
      await forgot.getByLabel(t("Yeni şifre"), { exact: true }).fill(fresh);
      await forgot.getByRole("button", { name: t("Şifreyi sıfırla") }).click();
    };

    // An old code, and a name that does not exist, fail with the same words.
    await fill(first[0]);
    const generic = t("Kullanıcı adı ya da kurtarma kodu geçersiz.");
    await expect(forgot.getByRole("alert").filter({ hasText: generic })).toBeVisible();
    await forgot.getByLabel(t("Kullanıcı adı"), { exact: true }).fill("nobody-at-all");
    await forgot.getByRole("button", { name: t("Şifreyi sıfırla") }).click();
    await expect(forgot.getByRole("alert").filter({ hasText: generic })).toBeVisible();

    // A current one resets the password.
    await fill(second[2].toLowerCase());
    await expect(forgot.getByRole("status")).toContainText(t("Şifren değişti. Bütün oturumların kapatıldı, yeni şifrenle giriş yap."));
    account.password = fresh; // the clean-up deletes the account with its new password
    // The session the account had is dead.
    await page.goto("/account");
    await expect(page).toHaveURL(/\/sign-in\?next=/);

    // That code is spent; one is used, seven are left.
    await signIn(forgot, { username: account.username, password: fresh });
    await expect(forgot).toHaveURL(/\/my-writing$/);
    await forgot.goto("/account");
    await expect(section(forgot, "Kurtarma kodları").getByTestId("recovery-codes-left")).toHaveText(t("{n} kod kaldı", { n: 7 }));
  } finally {
    await stranger.context.close();
  }
});

test("wrong recovery codes are limited per account", async ({ page, browser, accounts }) => {
  const account = accounts.create();
  await signUp(page, account);
  await page.goto("/account");
  const box = section(page, "Kurtarma kodları");
  await box.getByLabel(t("Şu anki şifren")).fill(account.password);
  await box.getByRole("button", { name: t("Kodları oluştur") }).click();
  const list = box.getByTestId("recovery-codes").locator("li");
  await expect(list).toHaveCount(8);
  const real = ((await list.allTextContents())[0] ?? "").trim();
  expect(real).not.toBe("");

  const stranger = await visitor(browser);
  try {
    const forgot = stranger.page;
    await forgot.goto("/forgot-password");
    await forgot.getByRole("button", { name: t("Kurtarma kodum var") }).click();
    await forgot.getByLabel(t("Kullanıcı adı"), { exact: true }).fill(account.username);
    await forgot.getByLabel(t("Yeni şifre"), { exact: true }).fill(NEW_PASSWORD());
    const submit = forgot.getByRole("button", { name: t("Şifreyi sıfırla") });
    for (let i = 0; i < 5; i++) {
      await forgot.getByLabel(t("Kurtarma kodu"), { exact: true }).fill(`AAAA${i + 2}-AAAAA`);
      await submit.click();
      await expect(forgot.getByRole("alert").filter({ hasText: t("Kullanıcı adı ya da kurtarma kodu geçersiz.") })).toBeVisible();
    }
    // Now even the right code has to wait.
    await forgot.getByLabel(t("Kurtarma kodu"), { exact: true }).fill(real);
    await submit.click();
    await expect(forgot.getByRole("alert").filter({ hasText: t("Çok fazla deneme yaptın. Biraz bekleyip tekrar dene.") })).toBeVisible();
  } finally {
    await stranger.context.close();
  }
});

test("the recovery pages are open to a visitor, kept out of search, and the policy still holds", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (/content security policy|refused to/iu.test(message.text())) problems.push(message.text());
  });

  const forgot = await page.goto("/forgot-password");
  expect(forgot?.status()).toBe(200);
  expect(forgot?.headers()["content-security-policy"] ?? "").toMatch(/script-src[^;]*'nonce-/u);
  await expect(page.getByRole("heading", { name: t("Şifremi unuttum") })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/u);

  const reset = await page.goto("/reset-password?token=not-a-real-token");
  expect(reset?.status()).toBe(200);
  expect(reset?.headers()["referrer-policy"]).toBe("no-referrer");
  expect(reset?.headers()["cache-control"] ?? "").toContain("no-store");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/u);
  await expect(page).toHaveURL((url) => url.pathname === "/reset-password" && url.search === "");

  // A made-up token gets the same refusal as a used one.
  const fresh = NEW_PASSWORD();
  await page.getByLabel(t("Yeni şifre"), { exact: true }).fill(fresh);
  await page.getByLabel(t("Yeni şifre (tekrar)"), { exact: true }).fill(fresh);
  await page.getByRole("button", { name: t("Şifreyi değiştir") }).click();
  await expect(page.getByRole("heading", { name: t("Bağlantı geçersiz") })).toBeVisible();

  // Without a token there is nothing to reset.
  await page.goto("/reset-password");
  await expect(page.getByRole("heading", { name: t("Bağlantı geçersiz") })).toBeVisible();

  // The mail's logo is served without signing in.
  const logo = await page.request.get("/email/logo@2x.jpg");
  expect(logo.status()).toBe(200);
  expect(logo.headers()["content-type"]).toContain("image/jpeg");

  // The link is on the sign-in page.
  await page.goto("/sign-in");
  await expect(page.getByTestId("forgot-password-link")).toHaveAttribute("href", "/forgot-password");
  expect(problems).toEqual([]);
});

test("the dev outbox answers only for the address it is asked about", async () => {
  const client = anonymousClient();
  expect(await client.query(api.email.devOutbox, { to: `nobody-${randomBytes(6).toString("hex")}@example.com` })).toEqual([]);
});
