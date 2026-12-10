/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { registerPasswordStub, setupTest, signInAsNewUser, type TestT } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");
const PEPPER = "p".repeat(48);
const PASSWORD = "correct horse battery";
const NEW_PASSWORD = "a brand new passphrase";
const SITE = "https://booktions.test";
const CODE_PATTERN = /[A-Z2-9]{6}(?:-[A-Z2-9]{6}){3}/u;
const LINK_PATTERN = /https:\/\/booktions\.test\/reset-password\?token=([\w-]+)/u;

type Env = ReturnType<typeof setupTest>;
type Me = Awaited<ReturnType<typeof signInAsNewUser>>;

beforeEach(() => {
  vi.stubEnv("EMAIL_TOKEN_PEPPER", PEPPER);
  vi.stubEnv("SITE_URL", SITE);
  for (const name of ["EMAIL_PROVIDER", "RESEND_API_KEY", "EMAIL_FROM", "EMAIL_DAILY_CAP", "EMAIL_DEV_OUTBOX"]) vi.stubEnv(name, undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function setup(): Env {
  const env = setupTest(modules);
  registerPasswordStub(env.t);
  return env;
}

// A signed-in account with a username and a password.
async function account(env: Env, username: string): Promise<Me & { username: string }> {
  const me = await signInAsNewUser(env.t, env.authApi);
  await env.t.run(async (ctx) => {
    await ctx.runMutation(components.authUsername.public.setUsername, { userId: me.userId, username });
    await ctx.runMutation(components.authPassword.public._internal_dangerous_setPassword, { userId: me.userId, password: PASSWORD, minimumLength: 10 });
  });
  return { ...me, username };
}

const inbox = (t: TestT, to: string) => t.query(internal.email.outbox, { to });

async function lastMail(t: TestT, to: string, template: string) {
  const mail = (await inbox(t, to)).find((row) => row.template === template);
  if (!mail) throw new Error(`No ${template} mail for ${to}.`);
  return mail;
}

async function verified(env: Env, me: Me, address: string) {
  expect(await me.t.action(api.recovery.addEmail, { email: address, password: PASSWORD })).toEqual({ ok: true });
  const code = CODE_PATTERN.exec((await lastMail(env.t, address.trim().toLowerCase(), "verify-email")).body)![0];
  expect(await me.t.action(api.recovery.verifyEmail, { code })).toEqual({ ok: true });
}

async function passwordWorks(t: TestT, userId: Id<"users">, password: string) {
  const result = await t.run((ctx) => ctx.runMutation(components.authPassword.public.verifyPassword, { userId, password }));
  return result.success;
}

const sessionsOf = (t: TestT, userId: Id<"users">) => t.run((ctx) => ctx.runQuery(components.auth.public.listSessions, { userId }));
const dump = async (t: TestT) =>
  JSON.stringify(
    await t.run(async (ctx) => ({
      tokens: await ctx.db.query("emailTokens").collect(),
      codes: await ctx.db.query("recoveryCodes").collect(),
      emails: await ctx.db.query("recoveryEmails").collect(),
    })),
  );

describe("adding a recovery e-mail", () => {
  test("needs the current password, and a wrong one sends and stores nothing", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    expect(await ada.t.action(api.recovery.addEmail, { email: "ada@example.com", password: "wrong password!" })).toEqual({
      ok: false,
      userError: { error: "INVALID_CREDENTIALS" },
    });
    expect(await inbox(env.t, "ada@example.com")).toHaveLength(0);
    expect(await env.t.run((ctx) => ctx.db.query("emailTokens").collect())).toHaveLength(0);
  });

  test("refuses what is not an address", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    for (const email of ["", "ada", "ada@", "@example.com", "a b@example.com", "ada@example", "ada@@example.com", "ada@example.com\nBcc: x@y.zz"]) {
      expect(await ada.t.action(api.recovery.addEmail, { email, password: PASSWORD }), email).toEqual({ ok: false, userError: { error: "INVALID_EMAIL" } });
    }
  });

  test("needs a signed-in account", async () => {
    const env = setup();
    await expect(env.t.action(api.recovery.addEmail, { email: "ada@example.com", password: PASSWORD })).rejects.toThrow("Giriş yapmalısın.");
  });

  test("sends a long code to the address; it is pending, not usable, and only its hash is stored", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    expect(await ada.t.action(api.recovery.addEmail, { email: "  Ada@Example.COM ", password: PASSWORD })).toEqual({ ok: true });

    const mail = await lastMail(env.t, "ada@example.com", "verify-email");
    const code = CODE_PATTERN.exec(mail.body)![0];
    expect(code.replace(/-/gu, "")).toHaveLength(24);
    expect(mail.body).toContain("30 dakika");

    const rows = await env.t.run((ctx) => ctx.db.query("emailTokens").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0].purpose).toBe("verify-email");
    expect(rows[0].emailLower).toBe("ada@example.com");
    expect(rows[0].expiresAt - Date.now()).toBeGreaterThan(29 * 60_000);
    expect(rows[0].expiresAt - Date.now()).toBeLessThanOrEqual(30 * 60_000);
    // The secret is nowhere in the database; the row holds a 64-hex HMAC.
    expect(rows[0].tokenHash).toMatch(/^[0-9a-f]{64}$/u);
    const stored = await dump(env.t);
    expect(stored).not.toContain(code);
    expect(stored).not.toContain(code.replace(/-/gu, ""));

    // Not verified: no recovery address yet.
    expect(await env.t.run((ctx) => ctx.db.query("recoveryEmails").collect())).toHaveLength(0);
    const status = await ada.t.query(api.recovery.status, {});
    expect(status).toMatchObject({ configured: true, email: null, pending: { email: "a***@example.com" }, codes: 0 });
  });

  test("an unverified address is never used to reset a password", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await ada.t.action(api.recovery.addEmail, { email: "ada@example.com", password: PASSWORD });
    const before = (await inbox(env.t, "ada@example.com")).length;
    expect(await env.t.action(api.recovery.requestReset, { identifier: "ada@example.com" })).toEqual({ ok: true });
    expect(await env.t.action(api.recovery.requestReset, { identifier: "ada" })).toEqual({ ok: true });
    expect(await inbox(env.t, "ada@example.com")).toHaveLength(before);
    expect((await inbox(env.t, "ada@example.com")).some((row) => row.template === "password-reset")).toBe(false);
  });

  test("a new request replaces the code still waiting", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await ada.t.action(api.recovery.addEmail, { email: "ada@example.com", password: PASSWORD });
    const first = CODE_PATTERN.exec((await lastMail(env.t, "ada@example.com", "verify-email")).body)![0];
    await ada.t.action(api.recovery.addEmail, { email: "ada@example.com", password: PASSWORD });
    const [latest] = await inbox(env.t, "ada@example.com");
    const second = CODE_PATTERN.exec(latest.body)![0];
    expect(second).not.toBe(first);
    expect(await env.t.run((ctx) => ctx.db.query("emailTokens").collect())).toHaveLength(1);
    expect(await ada.t.action(api.recovery.verifyEmail, { code: first })).toEqual({ ok: false, userError: { error: "INVALID_CODE" } });
    expect(await ada.t.action(api.recovery.verifyEmail, { code: second })).toEqual({ ok: true });
  });

  test("the sender of a mail that cannot be sent is told, and can ask again", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    vi.stubEnv("RESEND_API_KEY", "re_x");
    vi.stubEnv("EMAIL_FROM", "Booktions <no-reply@booktions.test>");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 422 })));
    expect(await ada.t.action(api.recovery.addEmail, { email: "ada@example.com", password: PASSWORD })).toEqual({
      ok: false,
      userError: { error: "SEND_FAILED" },
    });
    vi.unstubAllGlobals();
  });

  test("a verification code is mailed to at most five new addresses an hour per account", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    const results = [];
    for (let i = 0; i < 6; i++) results.push(await ada.t.action(api.recovery.addEmail, { email: `a${i}@example.com`, password: PASSWORD }));
    expect(results.slice(0, 5).every((r) => r.ok)).toBe(true);
    expect(results[5]).toMatchObject({ ok: false, userError: { error: "RATE_LIMITED" } });
  });
});

describe("verifying it", () => {
  test("the code verifies it once: the address is stored normalised, and the code is spent", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await ada.t.action(api.recovery.addEmail, { email: " Ada@Example.COM ", password: PASSWORD });
    const code = CODE_PATTERN.exec((await lastMail(env.t, "ada@example.com", "verify-email")).body)![0];

    // Typed any way a person might: lower case, spaces for dashes.
    expect(await ada.t.action(api.recovery.verifyEmail, { code: code.toLowerCase().replace(/-/gu, " ") })).toEqual({ ok: true });
    const rows = await env.t.run((ctx) => ctx.db.query("recoveryEmails").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: ada.userId, emailLower: "ada@example.com" });
    expect(rows[0].verifiedAt).toBeTypeOf("number");
    expect(await env.t.run((ctx) => ctx.db.query("emailTokens").collect())).toHaveLength(0);
    expect(await ada.t.query(api.recovery.status, {})).toMatchObject({ email: "a***@example.com", pending: null });

    // Single use.
    expect(await ada.t.action(api.recovery.verifyEmail, { code })).toEqual({ ok: false, userError: { error: "INVALID_CODE" } });
  });

  test("a wrong code fails the same way as an expired one", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await ada.t.action(api.recovery.addEmail, { email: "ada@example.com", password: PASSWORD });
    const code = CODE_PATTERN.exec((await lastMail(env.t, "ada@example.com", "verify-email")).body)![0];
    expect(await ada.t.action(api.recovery.verifyEmail, { code: "AAAAAA-AAAAAA-AAAAAA-AAAAAA" })).toEqual({ ok: false, userError: { error: "INVALID_CODE" } });

    await env.t.run(async (ctx) => {
      const [row] = await ctx.db.query("emailTokens").collect();
      await ctx.db.patch(row._id, { expiresAt: Date.now() - 1 });
    });
    expect(await ada.t.action(api.recovery.verifyEmail, { code })).toEqual({ ok: false, userError: { error: "INVALID_CODE" } });
    expect(await env.t.run((ctx) => ctx.db.query("recoveryEmails").collect())).toHaveLength(0);
  });

  test("another account cannot use a code sent for yours", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    const bob = await account(env, "bob");
    await ada.t.action(api.recovery.addEmail, { email: "ada@example.com", password: PASSWORD });
    const code = CODE_PATTERN.exec((await lastMail(env.t, "ada@example.com", "verify-email")).body)![0];
    expect(await bob.t.action(api.recovery.verifyEmail, { code })).toEqual({ ok: false, userError: { error: "INVALID_CODE" } });
    expect(await env.t.run((ctx) => ctx.db.query("recoveryEmails").collect())).toHaveLength(0);
    expect(await ada.t.action(api.recovery.verifyEmail, { code })).toEqual({ ok: true });
  });

  test("guessing is limited per account: ten wrong codes, then even the right one waits", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await ada.t.action(api.recovery.addEmail, { email: "ada@example.com", password: PASSWORD });
    const code = CODE_PATTERN.exec((await lastMail(env.t, "ada@example.com", "verify-email")).body)![0];
    for (let i = 0; i < 10; i++) {
      expect(await ada.t.action(api.recovery.verifyEmail, { code: `WRONG${i}-AAAAAA-AAAAAA-AAAAAA` })).toEqual({ ok: false, userError: { error: "INVALID_CODE" } });
    }
    expect(await ada.t.action(api.recovery.verifyEmail, { code })).toMatchObject({ ok: false, userError: { error: "RATE_LIMITED" } });
  });

  test("an expired token is swept; a live one is kept", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await ada.t.action(api.recovery.addEmail, { email: "ada@example.com", password: PASSWORD });
    await env.t.run(async (ctx) => {
      await ctx.db.insert("emailTokens", { purpose: "password-reset", userId: ada.userId, emailLower: "x@example.com", tokenHash: "h", expiresAt: Date.now() - 1000 });
    });
    await env.t.mutation(internal.recovery.sweepExpired, {});
    const left = await env.t.run((ctx) => ctx.db.query("emailTokens").collect());
    expect(left.map((row) => row.purpose)).toEqual(["verify-email"]);
  });
});

describe("one address, one account", () => {
  test("someone adding an address that is verified elsewhere gets the same answer, no code, and the owner gets a notice", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    const eve = await account(env, "eve");
    await verified(env, ada, "shared@example.com");
    const before = (await inbox(env.t, "shared@example.com")).length;

    const taken = await eve.t.action(api.recovery.addEmail, { email: "Shared@Example.com", password: PASSWORD });
    // Eve has no code for it, so nothing for her to verify.
    expect(await eve.t.query(api.recovery.status, {})).toMatchObject({ email: null, pending: null });
    expect(await eve.t.action(api.recovery.verifyEmail, { code: "AAAAAA-AAAAAA-AAAAAA-AAAAAA" })).toMatchObject({ ok: false });
    const free = await eve.t.action(api.recovery.addEmail, { email: "free@example.com", password: PASSWORD });
    expect(taken).toEqual(free);
    expect(taken).toEqual({ ok: true });

    const mails = await inbox(env.t, "shared@example.com");
    expect(mails).toHaveLength(before + 1);
    expect(mails[0].template).toBe("email-in-use");
    expect(mails.filter((row) => row.template === "verify-email")).toHaveLength(1); // Ada's own, earlier
    const rows = await env.t.run((ctx) => ctx.db.query("recoveryEmails").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0].userId).toBe(ada.userId);
  });

  test("when two accounts are waiting on the same address, the first to verify wins and the other's code dies", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    const eve = await account(env, "eve");
    await ada.t.action(api.recovery.addEmail, { email: "both@example.com", password: PASSWORD });
    await eve.t.action(api.recovery.addEmail, { email: "both@example.com", password: PASSWORD });
    const mails = await inbox(env.t, "both@example.com");
    const codes = mails.map((row) => CODE_PATTERN.exec(row.body)![0]);
    expect(codes).toHaveLength(2);
    const [eveCode, adaCode] = codes; // newest first

    expect(await ada.t.action(api.recovery.verifyEmail, { code: adaCode })).toEqual({ ok: true });
    expect(await eve.t.action(api.recovery.verifyEmail, { code: eveCode })).toEqual({ ok: false, userError: { error: "INVALID_CODE" } });
    const rows = await env.t.run((ctx) => ctx.db.query("recoveryEmails").collect());
    expect(rows.map((row) => row.userId)).toEqual([ada.userId]);
  });

  test("adding the address an account already has is said so, to that account", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await verified(env, ada, "ada@example.com");
    expect(await ada.t.action(api.recovery.addEmail, { email: "ADA@example.com", password: PASSWORD })).toEqual({
      ok: false,
      userError: { error: "SAME_EMAIL" },
    });
  });

  test("an account has one: verifying a new address replaces the old and the old one is told", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await verified(env, ada, "old@example.com");
    await verified(env, ada, "new@example.com");
    const rows = await env.t.run((ctx) => ctx.db.query("recoveryEmails").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0].emailLower).toBe("new@example.com");
    const notice = await lastMail(env.t, "old@example.com", "email-changed");
    expect(notice.body).toContain("n***@example.com");
    expect(notice.body).not.toContain("new@example.com");
    expect(notice.body).toContain("Bunu sen yapmadıysan");
    // The new address got no such notice.
    expect((await inbox(env.t, "new@example.com")).some((row) => row.template === "email-changed")).toBe(false);
  });

  test("until the new address is verified the old one still works, and a reset link sent to it dies when it is replaced", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await verified(env, ada, "old@example.com");
    await env.t.action(api.recovery.requestReset, { identifier: "ada" });
    const token = LINK_PATTERN.exec((await lastMail(env.t, "old@example.com", "password-reset")).body)![1];

    await ada.t.action(api.recovery.addEmail, { email: "new@example.com", password: PASSWORD });
    expect(await env.t.run((ctx) => ctx.db.query("recoveryEmails").collect())).toMatchObject([{ emailLower: "old@example.com" }]);
    const code = CODE_PATTERN.exec((await lastMail(env.t, "new@example.com", "verify-email")).body)![0];
    await ada.t.action(api.recovery.verifyEmail, { code });

    expect(await env.t.action(api.recovery.resetPassword, { token, newPassword: NEW_PASSWORD })).toEqual({ ok: false, userError: { error: "INVALID_TOKEN" } });
    expect(await passwordWorks(env.t, ada.userId, PASSWORD)).toBe(true);
  });
});

describe("removing it", () => {
  test("needs the password, deletes the address and its links, and tells the old address", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await verified(env, ada, "ada@example.com");
    await env.t.action(api.recovery.requestReset, { identifier: "ada" });

    expect(await ada.t.action(api.recovery.removeRecoveryEmail, { password: "wrong password!" })).toEqual({ ok: false, userError: { error: "INVALID_CREDENTIALS" } });
    expect(await env.t.run((ctx) => ctx.db.query("recoveryEmails").collect())).toHaveLength(1);

    expect(await ada.t.action(api.recovery.removeRecoveryEmail, { password: PASSWORD })).toEqual({ ok: true });
    expect(await env.t.run((ctx) => ctx.db.query("recoveryEmails").collect())).toHaveLength(0);
    expect(await env.t.run((ctx) => ctx.db.query("emailTokens").collect())).toHaveLength(0);
    const notice = await lastMail(env.t, "ada@example.com", "email-changed");
    expect(notice.subject).toBe("Booktions: kurtarma e-postan kaldırıldı");

    // And no reset is possible any more.
    const before = (await inbox(env.t, "ada@example.com")).length;
    await env.t.action(api.recovery.requestReset, { identifier: "ada" });
    expect(await inbox(env.t, "ada@example.com")).toHaveLength(before);
  });
});

describe("resetting a forgotten password by e-mail", () => {
  test("answers exactly the same for a name with an address, one without, an unknown name and an unknown address", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await verified(env, ada, "ada@example.com");
    await account(env, "bob");
    const answers = [
      await env.t.action(api.recovery.requestReset, { identifier: "ada" }),
      await env.t.action(api.recovery.requestReset, { identifier: "@Bob" }),
      await env.t.action(api.recovery.requestReset, { identifier: "nobody-at-all" }),
      await env.t.action(api.recovery.requestReset, { identifier: "stranger@example.com" }),
      await env.t.action(api.recovery.requestReset, { identifier: "" }),
    ];
    for (const answer of answers) expect(answer).toEqual({ ok: true });
    // Only the one with a verified address got mail, and no one else's inbox was touched.
    expect((await inbox(env.t, "ada@example.com")).filter((row) => row.template === "password-reset")).toHaveLength(1);
    expect(await inbox(env.t, "stranger@example.com")).toHaveLength(0);
    expect(await env.t.run((ctx) => ctx.db.query("emailOutbox").collect())).toHaveLength(2); // verification + reset
  });

  test("works from the address too, in any case", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await verified(env, ada, "ada@example.com");
    await env.t.action(api.recovery.requestReset, { identifier: "  ADA@Example.com " });
    expect((await inbox(env.t, "ada@example.com")).some((row) => row.template === "password-reset")).toBe(true);
  });

  test("the link is on the site's own address, valid 30 minutes, and only its hash is stored", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await verified(env, ada, "ada@example.com");
    await env.t.action(api.recovery.requestReset, { identifier: "ada" });
    const mail = await lastMail(env.t, "ada@example.com", "password-reset");
    const token = LINK_PATTERN.exec(mail.body)![1];
    expect(token.length).toBeGreaterThanOrEqual(43);
    expect(mail.body).toContain("30 dakika");

    const [row] = await env.t.run((ctx) => ctx.db.query("emailTokens").collect());
    expect(row.purpose).toBe("password-reset");
    expect(row.emailLower).toBe("ada@example.com");
    expect(row.expiresAt - Date.now()).toBeGreaterThan(29 * 60_000);
    expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/u);
    expect(await dump(env.t)).not.toContain(token);
  });

  test("a link never points at an address a request chose: with SITE_URL unset nothing is sent", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await verified(env, ada, "ada@example.com");
    vi.stubEnv("SITE_URL", undefined);
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await env.t.action(api.recovery.requestReset, { identifier: "ada" })).toEqual({ ok: true });
    expect((await inbox(env.t, "ada@example.com")).some((row) => row.template === "password-reset")).toBe(false);
    vi.stubEnv("SITE_URL", "javascript:alert(1)");
    expect(await env.t.action(api.recovery.requestReset, { identifier: "ada" })).toEqual({ ok: true });
    expect((await inbox(env.t, "ada@example.com")).some((row) => row.template === "password-reset")).toBe(false);
  });

  test("the mail is in the language the ACCOUNT chose, not the asker's", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await verified(env, ada, "ada@example.com");
    await ada.t.mutation(api.users.setLocale, { locale: "en" });
    await env.t.action(api.recovery.requestReset, { identifier: "ada" });
    expect((await lastMail(env.t, "ada@example.com", "password-reset")).subject).toBe("Booktions: reset your password");
  });

  test("the new password is set, every session ends, the notice is sent, and the link is single-use", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await verified(env, ada, "ada@example.com");
    // Two more devices.
    for (let i = 0; i < 2; i++) {
      await env.t.mutation(env.authApi.public._internal_dangerous_signIn, {
        claims: { method: "test", profile: {} },
        componentPath: "test",
        userId: ada.userId,
        accessTokenTtlSeconds: 3600,
        refreshInactivityTimeoutSeconds: 86400,
        sessionMaxLifetimeSeconds: 2_592_000,
      });
    }
    expect((await sessionsOf(env.t, ada.userId)).length).toBe(3);

    await env.t.action(api.recovery.requestReset, { identifier: "ada" });
    const token = LINK_PATTERN.exec((await lastMail(env.t, "ada@example.com", "password-reset")).body)![1];
    expect(await env.t.action(api.recovery.resetPassword, { token, newPassword: NEW_PASSWORD })).toEqual({ ok: true });

    expect(await passwordWorks(env.t, ada.userId, NEW_PASSWORD)).toBe(true);
    expect(await passwordWorks(env.t, ada.userId, PASSWORD)).toBe(false);
    expect(await sessionsOf(env.t, ada.userId)).toEqual([]);
    // The old session's identity no longer resolves to a user.
    expect(await ada.t.query(api.users.me, {})).toBeNull();
    const notice = await lastMail(env.t, "ada@example.com", "password-changed");
    expect(notice.body).toContain("Bunu sen yapmadıysan");

    expect(await env.t.action(api.recovery.resetPassword, { token, newPassword: "yet another passphrase" })).toEqual({ ok: false, userError: { error: "INVALID_TOKEN" } });
    expect(await passwordWorks(env.t, ada.userId, NEW_PASSWORD)).toBe(true);
  });

  test("other links outstanding for the account die with it", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await verified(env, ada, "ada@example.com");
    await env.t.action(api.recovery.requestReset, { identifier: "ada" });
    const token = LINK_PATTERN.exec((await lastMail(env.t, "ada@example.com", "password-reset")).body)![1];
    await env.t.run((ctx) =>
      ctx.db.insert("emailTokens", { purpose: "password-reset", userId: ada.userId, emailLower: "ada@example.com", tokenHash: "f".repeat(64), expiresAt: Date.now() + 60_000 }),
    );
    expect(await env.t.action(api.recovery.resetPassword, { token, newPassword: NEW_PASSWORD })).toEqual({ ok: true });
    expect((await env.t.run((ctx) => ctx.db.query("emailTokens").collect())).filter((row) => row.purpose === "password-reset")).toEqual([]);
  });

  test("a newer request replaces the older link", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await verified(env, ada, "ada@example.com");
    await env.t.action(api.recovery.requestReset, { identifier: "ada" });
    const first = LINK_PATTERN.exec((await lastMail(env.t, "ada@example.com", "password-reset")).body)![1];
    await env.t.action(api.recovery.requestReset, { identifier: "ada@example.com" });
    const [latest] = await inbox(env.t, "ada@example.com");
    const second = LINK_PATTERN.exec(latest.body)![1];
    expect(second).not.toBe(first);
    expect(await env.t.action(api.recovery.resetPassword, { token: first, newPassword: NEW_PASSWORD })).toEqual({ ok: false, userError: { error: "INVALID_TOKEN" } });
    expect(await env.t.action(api.recovery.resetPassword, { token: second, newPassword: NEW_PASSWORD })).toEqual({ ok: true });
  });

  test("an expired, a made-up and a garbage token all fail the same way and change nothing", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await verified(env, ada, "ada@example.com");
    await env.t.action(api.recovery.requestReset, { identifier: "ada" });
    const token = LINK_PATTERN.exec((await lastMail(env.t, "ada@example.com", "password-reset")).body)![1];
    await env.t.run(async (ctx) => {
      const [row] = await ctx.db.query("emailTokens").collect();
      await ctx.db.patch(row._id, { expiresAt: Date.now() - 1 });
    });
    for (const candidate of [token, "A".repeat(43), "", "x".repeat(500)]) {
      expect(await env.t.action(api.recovery.resetPassword, { token: candidate, newPassword: NEW_PASSWORD })).toEqual({ ok: false, userError: { error: "INVALID_TOKEN" } });
    }
    expect(await passwordWorks(env.t, ada.userId, PASSWORD)).toBe(true);
  });

  test("a weak password is refused with its reason and the link still works", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await verified(env, ada, "ada@example.com");
    await env.t.action(api.recovery.requestReset, { identifier: "ada" });
    const token = LINK_PATTERN.exec((await lastMail(env.t, "ada@example.com", "password-reset")).body)![1];
    expect(await env.t.action(api.recovery.resetPassword, { token, newPassword: "short" })).toEqual({
      ok: false,
      userError: { error: "PASSWORD_TOO_SHORT", minimumLength: 10 },
    });
    expect(await env.t.action(api.recovery.resetPassword, { token, newPassword: "passwordpassword" })).toEqual({ ok: false, userError: { error: "PASSWORD_TOO_COMMON" } });
    expect(await passwordWorks(env.t, ada.userId, PASSWORD)).toBe(true);
    expect(await sessionsOf(env.t, ada.userId)).toHaveLength(1);
    expect(await env.t.action(api.recovery.resetPassword, { token, newPassword: NEW_PASSWORD })).toEqual({ ok: true });
  });

  test("submissions on one link are limited", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await verified(env, ada, "ada@example.com");
    await env.t.action(api.recovery.requestReset, { identifier: "ada" });
    const token = LINK_PATTERN.exec((await lastMail(env.t, "ada@example.com", "password-reset")).body)![1];
    for (let i = 0; i < 10; i++) {
      expect(await env.t.action(api.recovery.resetPassword, { token, newPassword: "short" })).toMatchObject({ ok: false, userError: { error: "PASSWORD_TOO_SHORT" } });
    }
    expect(await env.t.action(api.recovery.resetPassword, { token, newPassword: NEW_PASSWORD })).toMatchObject({ ok: false, userError: { error: "RATE_LIMITED" } });
  });

  test("requests are limited per typed name, the same for a real name and a made-up one", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await verified(env, ada, "ada@example.com");
    const sequence = async (identifier: string) => {
      const answers = [];
      for (let i = 0; i < 7; i++) answers.push((await env.t.action(api.recovery.requestReset, { identifier })).ok);
      return answers;
    };
    const real = await sequence("ada");
    const unknown = await sequence("nobody-at-all");
    expect(real).toEqual([true, true, true, true, true, false, false]);
    expect(unknown).toEqual(real);
    expect(await env.t.action(api.recovery.requestReset, { identifier: "ada" })).toMatchObject({ ok: false, userError: { error: "RATE_LIMITED" } });
  });

  test("per account, past three links an hour nothing more is sent and nothing says so", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await verified(env, ada, "ada@example.com");
    // Different spellings so the per-name limit is not what stops it.
    for (const identifier of ["ada", "@ada", "ADA", "ada@example.com", "Ada@example.com"]) {
      expect(await env.t.action(api.recovery.requestReset, { identifier })).toEqual({ ok: true });
    }
    expect((await inbox(env.t, "ada@example.com")).filter((row) => row.template === "password-reset")).toHaveLength(3);
  });

  test("a deleted account can no longer be reset, and its recovery data is gone", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await verified(env, ada, "ada@example.com");
    await ada.t.action(api.recovery.regenerateCodes, { password: PASSWORD });
    await env.t.action(api.recovery.requestReset, { identifier: "ada" });
    const token = LINK_PATTERN.exec((await lastMail(env.t, "ada@example.com", "password-reset")).body)![1];
    expect(JSON.parse(await dump(env.t))).toMatchObject({ emails: [expect.anything()], codes: expect.any(Array), tokens: [expect.anything()] });

    await env.t.mutation(internal.users.erase, { userId: ada.userId });
    await env.t.finishAllScheduledFunctions(() => {});
    expect(JSON.parse(await dump(env.t))).toEqual({ tokens: [], codes: [], emails: [] });
    expect(await env.t.action(api.recovery.resetPassword, { token, newPassword: NEW_PASSWORD })).toEqual({ ok: false, userError: { error: "INVALID_TOKEN" } });
    const before = (await inbox(env.t, "ada@example.com")).length;
    await env.t.action(api.recovery.requestReset, { identifier: "ada@example.com" });
    expect(await inbox(env.t, "ada@example.com")).toHaveLength(before);
  });

  test("without a pepper recovery is off: no token, no mail, and the same answer", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await verified(env, ada, "ada@example.com");
    vi.stubEnv("EMAIL_TOKEN_PEPPER", "short");
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await env.t.action(api.recovery.requestReset, { identifier: "ada" })).toEqual({ ok: true });
    await expect(env.t.action(api.recovery.resetPassword, { token: "A".repeat(43), newPassword: NEW_PASSWORD })).rejects.toThrow("E-posta ile hesap kurtarma");
    expect(await ada.t.query(api.recovery.status, {})).toMatchObject({ configured: false });
    await expect(ada.t.action(api.recovery.addEmail, { email: "x@example.com", password: PASSWORD })).rejects.toThrow("E-posta ile hesap kurtarma");
  });
});

describe("recovery codes", () => {
  const CODE = /^[A-Z2-9]{5}-[A-Z2-9]{5}$/u;

  test("need the password and come as eight distinct codes shown once, stored only as hashes", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    expect(await ada.t.action(api.recovery.regenerateCodes, { password: "wrong password!" })).toEqual({ ok: false, userError: { error: "INVALID_CREDENTIALS" } });
    expect(await ada.t.query(api.recovery.status, {})).toMatchObject({ codes: 0 });

    const result = await ada.t.action(api.recovery.regenerateCodes, { password: PASSWORD });
    if (!result.ok) throw new Error("expected codes");
    expect(result.codes).toHaveLength(8);
    expect(new Set(result.codes).size).toBe(8);
    for (const code of result.codes) expect(code).toMatch(CODE);
    expect(await ada.t.query(api.recovery.status, {})).toMatchObject({ codes: 8 });

    const stored = await dump(env.t);
    for (const code of result.codes) {
      expect(stored).not.toContain(code);
      expect(stored).not.toContain(code.replace("-", ""));
    }
    const rows = await env.t.run((ctx) => ctx.db.query("recoveryCodes").collect());
    expect(rows).toHaveLength(8);
    for (const row of rows) expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/u);
    // Nothing else hands the codes out again.
    expect(await ada.t.query(api.recovery.status, {})).not.toHaveProperty("list");
  });

  test("regenerating invalidates the old ones, and the verified address is told", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await verified(env, ada, "ada@example.com");
    const first = await ada.t.action(api.recovery.regenerateCodes, { password: PASSWORD });
    const second = await ada.t.action(api.recovery.regenerateCodes, { password: PASSWORD });
    if (!first.ok || !second.ok) throw new Error("expected codes");
    expect(first.codes.some((code) => second.codes.includes(code))).toBe(false);
    expect(await env.t.run((ctx) => ctx.db.query("recoveryCodes").collect())).toHaveLength(8);
    expect(await env.t.action(api.recovery.resetPasswordWithCode, { username: "ada", code: first.codes[0], newPassword: NEW_PASSWORD })).toEqual({
      ok: false,
      userError: { error: "INVALID_CODE" },
    });
    expect((await inbox(env.t, "ada@example.com")).filter((row) => row.template === "recovery-codes-regenerated")).toHaveLength(2);
  });

  test("a code resets the password once: sessions end, the code is spent, seven remain", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    const issued = await ada.t.action(api.recovery.regenerateCodes, { password: PASSWORD });
    if (!issued.ok) throw new Error("expected codes");
    expect(await sessionsOf(env.t, ada.userId)).toHaveLength(1);

    // Typed loosely, with the name as people write it.
    const typed = issued.codes[3].toLowerCase().replace("-", " ");
    expect(await env.t.action(api.recovery.resetPasswordWithCode, { username: "@ADA", code: typed, newPassword: NEW_PASSWORD })).toEqual({ ok: true });
    expect(await passwordWorks(env.t, ada.userId, NEW_PASSWORD)).toBe(true);
    expect(await passwordWorks(env.t, ada.userId, PASSWORD)).toBe(false);
    expect(await sessionsOf(env.t, ada.userId)).toEqual([]);
    expect(await env.t.run((ctx) => ctx.db.query("recoveryCodes").collect())).toHaveLength(7);

    // The same code again fails; another still works.
    expect(await env.t.action(api.recovery.resetPasswordWithCode, { username: "ada", code: issued.codes[3], newPassword: "yet another passphrase" })).toEqual({
      ok: false,
      userError: { error: "INVALID_CODE" },
    });
    expect(await env.t.action(api.recovery.resetPasswordWithCode, { username: "ada", code: issued.codes[4], newPassword: "yet another passphrase" })).toEqual({ ok: true });
    // No verified address: no notice anywhere.
    expect(await env.t.run((ctx) => ctx.db.query("emailOutbox").collect())).toHaveLength(0);
  });

  test("with a verified address the reset sends the password-changed notice and drops pending links", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await verified(env, ada, "ada@example.com");
    await env.t.action(api.recovery.requestReset, { identifier: "ada" });
    const issued = await ada.t.action(api.recovery.regenerateCodes, { password: PASSWORD });
    if (!issued.ok) throw new Error("expected codes");
    expect(await env.t.action(api.recovery.resetPasswordWithCode, { username: "ada", code: issued.codes[0], newPassword: NEW_PASSWORD })).toEqual({ ok: true });
    expect((await inbox(env.t, "ada@example.com")).some((row) => row.template === "password-changed")).toBe(true);
    expect((await env.t.run((ctx) => ctx.db.query("emailTokens").collect())).filter((row) => row.purpose === "password-reset")).toEqual([]);
  });

  test("a weak new password is refused and the code is not spent", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    const issued = await ada.t.action(api.recovery.regenerateCodes, { password: PASSWORD });
    if (!issued.ok) throw new Error("expected codes");
    expect(await env.t.action(api.recovery.resetPasswordWithCode, { username: "ada", code: issued.codes[0], newPassword: "short" })).toEqual({
      ok: false,
      userError: { error: "PASSWORD_TOO_SHORT", minimumLength: 10 },
    });
    expect(await env.t.run((ctx) => ctx.db.query("recoveryCodes").collect())).toHaveLength(8);
    expect(await env.t.action(api.recovery.resetPasswordWithCode, { username: "ada", code: issued.codes[0], newPassword: NEW_PASSWORD })).toEqual({ ok: true });
  });

  test("a code of someone else's does not reset yours", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    const bob = await account(env, "bob");
    const bobs = await bob.t.action(api.recovery.regenerateCodes, { password: PASSWORD });
    await ada.t.action(api.recovery.regenerateCodes, { password: PASSWORD });
    if (!bobs.ok) throw new Error("expected codes");
    expect(await env.t.action(api.recovery.resetPasswordWithCode, { username: "ada", code: bobs.codes[0], newPassword: NEW_PASSWORD })).toEqual({
      ok: false,
      userError: { error: "INVALID_CODE" },
    });
    expect(await passwordWorks(env.t, ada.userId, PASSWORD)).toBe(true);
  });

  test("wrong guesses are counted per account: five, then even the right code waits (the failure is returned, so the count is kept)", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    const issued = await ada.t.action(api.recovery.regenerateCodes, { password: PASSWORD });
    if (!issued.ok) throw new Error("expected codes");
    for (let i = 0; i < 5; i++) {
      expect(await env.t.action(api.recovery.resetPasswordWithCode, { username: "ada", code: `AAAA${i + 2}-AAAAA`, newPassword: NEW_PASSWORD })).toEqual({
        ok: false,
        userError: { error: "INVALID_CODE" },
      });
    }
    expect(await env.t.action(api.recovery.resetPasswordWithCode, { username: "ada", code: issued.codes[0], newPassword: NEW_PASSWORD })).toMatchObject({
      ok: false,
      userError: { error: "RATE_LIMITED" },
    });
    expect(await passwordWorks(env.t, ada.userId, PASSWORD)).toBe(true);
  });

  test("a name with no account fails exactly like a wrong code, limiter included", async () => {
    const env = setup();
    const ada = await account(env, "ada");
    await ada.t.action(api.recovery.regenerateCodes, { password: PASSWORD });
    const run = async (username: string) => {
      const answers = [];
      for (let i = 0; i < 7; i++) {
        const result = await env.t.action(api.recovery.resetPasswordWithCode, { username, code: "BBBBB-CCCCC", newPassword: NEW_PASSWORD });
        answers.push(result.ok ? "ok" : result.userError.error);
      }
      return answers;
    };
    const real = await run("ada");
    const unknown = await run("nobody-at-all");
    expect(real).toEqual(["INVALID_CODE", "INVALID_CODE", "INVALID_CODE", "INVALID_CODE", "INVALID_CODE", "RATE_LIMITED", "RATE_LIMITED"]);
    expect(unknown).toEqual(real);
  });
});
