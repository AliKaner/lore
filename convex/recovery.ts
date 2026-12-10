import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { DEFAULT_MIN_PASSWORD_LENGTH } from "@convex-dev/auth/methods/username-password";
import { action, type ActionCtx } from "./_generated/server";
import { components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, query, type MutationCtx } from "./lib/functions";
import { emailProvider, mailValidator, pause, type Mail } from "./email";
import { signedInUser } from "./billing";
import { rateLimiter } from "./rateLimit";
import { revokeAllSessions } from "./lib/sessions";
import {
  keyedHash,
  normalizeCode,
  randomRecoveryCode,
  randomToken,
  randomVerificationCode,
  readPepper,
  requirePepper,
  sameText,
  siteUrl,
} from "./lib/secrets";
import { isValidEmail, maskEmail, normalizeEmail } from "../lib/email";

// Account recovery: an optional, verified recovery e-mail, one-time recovery
// codes, and the two ways of resetting a forgotten password (a link mailed to
// the verified address; a recovery code). Sessions, hashing and password rules
// are @convex-dev/auth's: the new password is set through its password
// component and every session goes through its core component.
//
// Rules that hold throughout:
//  - Only a verified address is ever used to reset a password, and an address
//    belongs to one account (recoveryEmails.by_email).
//  - A secret (code or token) is kept only as an HMAC (convex/lib/secrets.ts),
//    is single-use and expires after 30 minutes.
//  - Nothing a stranger can submit tells them whether a username or an address
//    has an account: a reset request answers the same either way, and so does a
//    wrong recovery code.
//  - A wrong password or code is RETURNED, never thrown, so the rate limiter's
//    write commits with the mutation.
//  - Secrets reach the mail only inside an action (never as scheduled-function
//    arguments, which are stored).

const TOKEN_TTL_MS = 30 * 60 * 1000;
const TOKEN_MINUTES = "30";
const RECOVERY_CODES = 8;
// A reset request takes at least this long when mail goes out for real, so the
// time it takes does not tell an account with an address from one without.
const REQUEST_MIN_MS = 1500;
const SWEEP_BATCH = 200;

export type UserError = { error: string; minimumLength?: number; maximumLength?: number; retryAfterMs?: number };
const userErrorValidator = v.object({
  error: v.string(),
  minimumLength: v.optional(v.number()),
  maximumLength: v.optional(v.number()),
  retryAfterMs: v.optional(v.number()),
});

const maybeMail = v.union(mailValidator, v.null());

type Outcome = { ok: true; mail: Mail | null } | { ok: false; userError: UserError };
const outcome = v.union(
  v.object({ ok: v.literal(true), mail: maybeMail }),
  v.object({ ok: v.literal(false), userError: userErrorValidator }),
);

export type Result = { ok: true } | { ok: false; userError: UserError };

const fail = (error: string): { ok: false; userError: UserError } => ({ ok: false, userError: { error } });
const limited = (retryAfter: number | undefined): { ok: false; userError: UserError } => ({
  ok: false,
  userError: { error: "RATE_LIMITED", retryAfterMs: retryAfter ?? 0 },
});

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

async function liveUser(ctx: MutationCtx, userId: Id<"users">) {
  const user = await ctx.db.get(userId);
  return user !== null && user.deletedAt === undefined;
}

function verifiedEmailOf(ctx: MutationCtx, userId: Id<"users">) {
  return ctx.db.query("recoveryEmails").withIndex("by_user", (q) => q.eq("userId", userId)).unique();
}

function holderOf(ctx: MutationCtx, emailLower: string) {
  return ctx.db.query("recoveryEmails").withIndex("by_email", (q) => q.eq("emailLower", emailLower)).unique();
}

async function usernameOf(ctx: MutationCtx, userId: Id<"users">): Promise<string> {
  return (await ctx.runQuery(components.authUsername.public.getUsername, { userId })) ?? "";
}

async function dropTokens(ctx: MutationCtx, userId: Id<"users">, purpose: "verify-email" | "password-reset") {
  const rows = await ctx.db
    .query("emailTokens")
    .withIndex("by_user_and_purpose", (q) => q.eq("userId", userId).eq("purpose", purpose))
    .take(20);
  for (const row of rows) await ctx.db.delete(row._id);
}

// Keeps the HMAC of `secret` (what the user will present) for 30 minutes; a
// newer token of the same kind for the account replaces the older one.
async function issueToken(
  ctx: MutationCtx,
  userId: Id<"users">,
  purpose: "verify-email" | "password-reset",
  emailLower: string,
  secret: string,
) {
  await dropTokens(ctx, userId, purpose);
  await ctx.db.insert("emailTokens", {
    purpose,
    userId,
    emailLower,
    tokenHash: await keyedHash(purpose, secret),
    expiresAt: Date.now() + TOKEN_TTL_MS,
  });
}

// Everything recovery keeps about an account: its address, the codes and the
// tokens in flight. Used when the account is deleted (users.erase).
export async function dropRecoveryOf(ctx: MutationCtx, userId: Id<"users">) {
  for (const row of await ctx.db.query("recoveryEmails").withIndex("by_user", (q) => q.eq("userId", userId)).take(5)) {
    await ctx.db.delete(row._id);
  }
  for (const row of await ctx.db.query("recoveryCodes").withIndex("by_user", (q) => q.eq("userId", userId)).take(20)) {
    await ctx.db.delete(row._id);
  }
  await dropTokens(ctx, userId, "verify-email");
  await dropTokens(ctx, userId, "password-reset");
}

// The current password, asked again before anything that weakens or changes
// how an account is recovered. verifyPassword has its own limiter (per
// account) and returns, rather than throws, so a wrong guess still counts.
async function checkPassword(ctx: MutationCtx, userId: Id<"users">, password: string): Promise<UserError | null> {
  const result = await ctx.runMutation(components.authPassword.public.verifyPassword, { userId, password });
  if (result.success) return null;
  if (result.userError.error === "RATE_LIMITED") return { error: "RATE_LIMITED", retryAfterMs: result.userError.retryAfterMs };
  // A format error here would only say the new-password rules are the problem.
  return { error: "INVALID_CREDENTIALS" };
}

async function setPassword(ctx: MutationCtx, userId: Id<"users">, password: string): Promise<UserError | null> {
  const result = await ctx.runMutation(components.authPassword.public._internal_dangerous_setPassword, {
    userId,
    password,
    minimumLength: DEFAULT_MIN_PASSWORD_LENGTH,
  });
  return result.success ? null : result.userError;
}

// After a password was reset: nobody who knew the old one stays signed in, and
// no other link or token that could reset it again is left. Returns the notice
// to the verified address, if there is one.
async function afterReset(ctx: MutationCtx, userId: Id<"users">): Promise<Mail | null> {
  await revokeAllSessions(ctx, userId);
  await dropTokens(ctx, userId, "password-reset");
  const email = await verifiedEmailOf(ctx, userId);
  if (email === null) return null;
  return { to: email.emailLower, template: "password-changed", vars: { username: await usernameOf(ctx, userId) }, userId };
}

// ---------------------------------------------------------------------------
// What the account page shows
// ---------------------------------------------------------------------------

export const status = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      // False when this deployment has no pepper, so recovery is switched off.
      configured: v.boolean(),
      email: v.union(v.string(), v.null()),
      pending: v.union(v.object({ email: v.string(), expiresAt: v.number() }), v.null()),
      codes: v.number(),
    }),
  ),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return null;
    const email = await ctx.db.query("recoveryEmails").withIndex("by_user", (q) => q.eq("userId", userId)).unique();
    const pending = await ctx.db
      .query("emailTokens")
      .withIndex("by_user_and_purpose", (q) => q.eq("userId", userId).eq("purpose", "verify-email"))
      .first();
    const codes = await ctx.db.query("recoveryCodes").withIndex("by_user", (q) => q.eq("userId", userId)).take(RECOVERY_CODES + 1);
    return {
      configured: readPepper() !== null,
      email: email === null ? null : maskEmail(email.emailLower),
      pending: pending === null ? null : { email: maskEmail(pending.emailLower), expiresAt: pending.expiresAt },
      codes: codes.length,
    };
  },
});

// ---------------------------------------------------------------------------
// Adding, verifying, changing and removing the recovery address
// ---------------------------------------------------------------------------

// Starts verifying an address. The caller is told the same thing whether or
// not the address already belongs to another account: only the owner of the
// address hears about it (a notice instead of a code).
export const beginEmailVerification = internalMutation({
  args: { userId: v.id("users"), email: v.string(), password: v.string() },
  returns: outcome,
  handler: async (ctx, args): Promise<Outcome> => {
    requirePepper();
    const address = normalizeEmail(args.email);
    if (!isValidEmail(address)) return fail("INVALID_EMAIL");
    if (!(await liveUser(ctx, args.userId))) throw new Error("Hesap bulunamadı.");

    const wrong = await checkPassword(ctx, args.userId, args.password);
    if (wrong) return { ok: false, userError: wrong };
    const sends = await rateLimiter.limit(ctx, "emailPerUser", { key: args.userId });
    if (!sends.ok) return limited(sends.retryAfter);

    const mine = await verifiedEmailOf(ctx, args.userId);
    if (mine !== null && mine.emailLower === address) return fail("SAME_EMAIL");

    const holder = await holderOf(ctx, address);
    // A new request replaces the code still waiting.
    await dropTokens(ctx, args.userId, "verify-email");
    if (holder !== null) return { ok: true, mail: { to: address, template: "email-in-use", vars: {}, userId: holder.userId } };

    const code = randomVerificationCode();
    await issueToken(ctx, args.userId, "verify-email", address, `${args.userId}:${normalizeCode(code)}`);
    return {
      ok: true,
      mail: {
        to: address,
        template: "verify-email",
        vars: { code, minutes: TOKEN_MINUTES, username: await usernameOf(ctx, args.userId) },
        requesterId: args.userId,
      },
    };
  },
});

export const completeEmailVerification = internalMutation({
  args: { userId: v.id("users"), code: v.string() },
  returns: outcome,
  handler: async (ctx, args): Promise<Outcome> => {
    requirePepper();
    if (!(await liveUser(ctx, args.userId))) throw new Error("Hesap bulunamadı.");
    const attempts = await rateLimiter.check(ctx, "verifyEmailGuess", { key: args.userId });
    if (!attempts.ok) return limited(attempts.retryAfter);

    const now = Date.now();
    const hash = await keyedHash("verify-email", `${args.userId}:${normalizeCode(args.code.slice(0, 64))}`);
    const token = await ctx.db.query("emailTokens").withIndex("by_hash", (q) => q.eq("tokenHash", hash)).unique();
    if (token === null || token.purpose !== "verify-email" || token.userId !== args.userId || token.expiresAt <= now) {
      await rateLimiter.limit(ctx, "verifyEmailGuess", { key: args.userId });
      if (token !== null && token.expiresAt <= now) await ctx.db.delete(token._id);
      return fail("INVALID_CODE");
    }

    await ctx.db.delete(token._id);
    // Somebody else may have verified the same address while this code was
    // out; this person did prove they read it, so they are told.
    const holder = await holderOf(ctx, token.emailLower);
    if (holder !== null && holder.userId !== args.userId) return fail("EMAIL_TAKEN");

    const mine = await verifiedEmailOf(ctx, args.userId);
    let mail: Mail | null = null;
    if (mine === null) {
      await ctx.db.insert("recoveryEmails", { userId: args.userId, emailLower: token.emailLower, verifiedAt: now });
    } else if (mine.emailLower !== token.emailLower) {
      await ctx.db.patch(mine._id, { emailLower: token.emailLower, verifiedAt: now });
      // A link sent to the old address must not reset anything any more.
      await dropTokens(ctx, args.userId, "password-reset");
      mail = {
        to: mine.emailLower,
        template: "email-changed",
        vars: { username: await usernameOf(ctx, args.userId), newEmail: maskEmail(token.emailLower) },
        userId: args.userId,
      };
    }
    // Nobody else's pending claim on this address survives its verification.
    const rivals = await ctx.db
      .query("emailTokens")
      .withIndex("by_email_and_purpose", (q) => q.eq("emailLower", token.emailLower).eq("purpose", "verify-email"))
      .take(50);
    for (const rival of rivals) await ctx.db.delete(rival._id);
    await dropTokens(ctx, args.userId, "verify-email");
    return { ok: true, mail };
  },
});

export const removeEmail = internalMutation({
  args: { userId: v.id("users"), password: v.string() },
  returns: outcome,
  handler: async (ctx, args): Promise<Outcome> => {
    if (!(await liveUser(ctx, args.userId))) throw new Error("Hesap bulunamadı.");
    const wrong = await checkPassword(ctx, args.userId, args.password);
    if (wrong) return { ok: false, userError: wrong };
    const mine = await verifiedEmailOf(ctx, args.userId);
    await dropTokens(ctx, args.userId, "verify-email");
    if (mine === null) return { ok: true, mail: null };
    await ctx.db.delete(mine._id);
    await dropTokens(ctx, args.userId, "password-reset");
    return {
      ok: true,
      mail: {
        to: mine.emailLower,
        template: "email-changed",
        vars: { username: await usernameOf(ctx, args.userId), newEmail: "" },
        userId: args.userId,
      },
    };
  },
});

// ---------------------------------------------------------------------------
// Recovery codes
// ---------------------------------------------------------------------------

export const issueRecoveryCodes = internalMutation({
  args: { userId: v.id("users"), password: v.string() },
  returns: v.union(
    v.object({ ok: v.literal(true), codes: v.array(v.string()), mail: maybeMail }),
    v.object({ ok: v.literal(false), userError: userErrorValidator }),
  ),
  handler: async (ctx, args) => {
    requirePepper();
    if (!(await liveUser(ctx, args.userId))) throw new Error("Hesap bulunamadı.");
    const wrong = await checkPassword(ctx, args.userId, args.password);
    if (wrong) return { ok: false as const, userError: wrong };

    // The old set stops working the moment the new one exists.
    for (const row of await ctx.db.query("recoveryCodes").withIndex("by_user", (q) => q.eq("userId", args.userId)).take(20)) {
      await ctx.db.delete(row._id);
    }
    const codes: string[] = [];
    while (codes.length < RECOVERY_CODES) {
      const code = randomRecoveryCode();
      if (!codes.includes(code)) codes.push(code);
    }
    for (const code of codes) {
      await ctx.db.insert("recoveryCodes", {
        userId: args.userId,
        codeHash: await keyedHash("recovery-code", `${args.userId}:${normalizeCode(code)}`),
        createdAt: Date.now(),
      });
    }
    const email = await verifiedEmailOf(ctx, args.userId);
    const mail: Mail | null =
      email === null
        ? null
        : { to: email.emailLower, template: "recovery-codes-regenerated", vars: { username: await usernameOf(ctx, args.userId) }, userId: args.userId };
    return { ok: true as const, codes, mail };
  },
});

// A forgotten password, with one of the codes. The same answer for a name that
// has no account and for a wrong code, and a limit on wrong tries per account
// (per typed name when there is none).
export const resetWithRecoveryCode = internalMutation({
  args: { username: v.string(), code: v.string(), newPassword: v.string() },
  returns: outcome,
  handler: async (ctx, args): Promise<Outcome> => {
    requirePepper();
    const name = args.username.trim().replace(/^@/u, "");
    const found = name === "" || name.length > 100 ? null : await ctx.runQuery(components.authUsername.public.getUserIdByUsername, { username: name });
    const candidate = found === null ? null : ctx.db.normalizeId("users", found);
    const userId = candidate !== null && (await liveUser(ctx, candidate)) ? candidate : null;

    const key = await keyedHash("code-guess", userId ?? `name:${name.normalize("NFC").toLowerCase()}`);
    const attempts = await rateLimiter.check(ctx, "recoveryCodeGuess", { key });
    if (!attempts.ok) return limited(attempts.retryAfter);

    const hash = await keyedHash("recovery-code", `${userId ?? "none"}:${normalizeCode(args.code.slice(0, 64))}`);
    const kept = userId === null ? [] : await ctx.db.query("recoveryCodes").withIndex("by_user", (q) => q.eq("userId", userId)).take(20);
    let match: (typeof kept)[number] | null = null;
    for (const row of kept) if (sameText(row.codeHash, hash)) match = row;
    if (userId === null || match === null) {
      await rateLimiter.limit(ctx, "recoveryCodeGuess", { key });
      return fail("INVALID_CODE");
    }

    const bad = await setPassword(ctx, userId, args.newPassword);
    if (bad) return { ok: false, userError: bad };
    await ctx.db.delete(match._id);
    return { ok: true, mail: await afterReset(ctx, userId) };
  },
});

// ---------------------------------------------------------------------------
// Resetting a password by e-mail
// ---------------------------------------------------------------------------

// What was typed on the "forgot password" page: an address or a username.
function parseIdentifier(raw: string): { kind: "email" | "username"; value: string } | null {
  const text = raw.trim();
  if (text === "" || text.length > 254) return null;
  if (text.includes("@") && !text.startsWith("@")) return { kind: "email", value: normalizeEmail(text) };
  return { kind: "username", value: text.replace(/^@/u, "") };
}

// Makes a reset link for the account behind a username or a verified address,
// if there is one. What it returns for the caller to show never depends on
// that: "limited" is decided before the account is looked up.
export const startPasswordReset = internalMutation({
  args: { identifier: v.string() },
  returns: v.union(
    v.object({ status: v.literal("limited"), retryAfterMs: v.number() }),
    v.object({ status: v.literal("done"), mail: maybeMail }),
  ),
  handler: async (ctx, args) => {
    const none = { status: "done" as const, mail: null };
    const id = parseIdentifier(args.identifier);
    if (id === null) return none;
    if (readPepper() === null) {
      console.error("Password reset requested, but EMAIL_TOKEN_PEPPER is not set.");
      return none;
    }
    const asked = await rateLimiter.limit(ctx, "resetRequest", { key: await keyedHash("reset-id", id.value.normalize("NFC").toLowerCase()) });
    if (!asked.ok) return { status: "limited" as const, retryAfterMs: asked.retryAfter };

    let userId: Id<"users"> | null = null;
    let address: string | null = null;
    if (id.kind === "email") {
      const row = await holderOf(ctx, id.value);
      userId = row?.userId ?? null;
      address = row?.emailLower ?? null;
    } else {
      const found = await ctx.runQuery(components.authUsername.public.getUserIdByUsername, { username: id.value });
      userId = found === null ? null : ctx.db.normalizeId("users", found);
      const row = userId === null ? null : await verifiedEmailOf(ctx, userId);
      address = row?.emailLower ?? null;
    }
    if (userId === null || address === null || !(await liveUser(ctx, userId))) return none;

    // Past this limit nothing more is sent, and nothing says so.
    if (!(await rateLimiter.limit(ctx, "resetPerUser", { key: userId })).ok) return none;
    const site = siteUrl();
    if (site === null) {
      console.error("Password reset requested, but SITE_URL is not set to an https address.");
      return none;
    }

    const token = randomToken();
    // The newest link is the only one that works.
    await issueToken(ctx, userId, "password-reset", address, token);
    const link = `${site}/reset-password?token=${token}`;
    return { status: "done" as const, mail: { to: address, template: "password-reset" as const, vars: { link, minutes: TOKEN_MINUTES, username: await usernameOf(ctx, userId) }, userId } };
  },
});

export const resetWithToken = internalMutation({
  args: { token: v.string(), newPassword: v.string() },
  returns: outcome,
  handler: async (ctx, args): Promise<Outcome> => {
    requirePepper();
    if (args.token.length > 200) return fail("INVALID_TOKEN");
    const hash = await keyedHash("password-reset", args.token);
    const row = await ctx.db.query("emailTokens").withIndex("by_hash", (q) => q.eq("tokenHash", hash)).unique();
    if (row === null || row.purpose !== "password-reset") return fail("INVALID_TOKEN");
    if (row.expiresAt <= Date.now()) {
      await ctx.db.delete(row._id);
      return fail("INVALID_TOKEN");
    }
    // The link only counts while it still points at the account's verified address.
    const email = (await liveUser(ctx, row.userId)) ? await verifiedEmailOf(ctx, row.userId) : null;
    if (email === null || email.emailLower !== row.emailLower) {
      await ctx.db.delete(row._id);
      return fail("INVALID_TOKEN");
    }

    const tries = await rateLimiter.limit(ctx, "resetToken", { key: hash });
    if (!tries.ok) return limited(tries.retryAfter);
    const bad = await setPassword(ctx, row.userId, args.newPassword);
    if (bad) return { ok: false, userError: bad };
    await ctx.db.delete(row._id);
    return { ok: true, mail: await afterReset(ctx, row.userId) };
  },
});

// Tokens nobody used before they expired.
export const sweepExpired = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const rows = await ctx.db.query("emailTokens").withIndex("by_expires", (q) => q.lt("expiresAt", Date.now())).take(SWEEP_BATCH);
    for (const row of rows) await ctx.db.delete(row._id);
    if (rows.length === SWEEP_BATCH) await ctx.scheduler.runAfter(0, internal.recovery.sweepExpired, {});
    return null;
  },
});

// ---------------------------------------------------------------------------
// What the browser calls. Actions, because mail goes out over the network; the
// secret in a mail never leaves this process except in the mail itself.
// ---------------------------------------------------------------------------

async function deliver(ctx: ActionCtx, mail: Mail | null) {
  if (mail !== null) await ctx.runAction(internal.email.send, mail);
}

async function requireUser(ctx: ActionCtx): Promise<Id<"users">> {
  const userId = await signedInUser(ctx);
  if (userId === null) throw new Error("Giriş yapmalısın.");
  return userId;
}

// A notice after the work is done: if it cannot be sent, the work stands.
async function notify(ctx: ActionCtx, done: Outcome): Promise<Result> {
  if (!done.ok) return done;
  await deliver(ctx, done.mail);
  return { ok: true };
}

export const addEmail = action({
  args: { email: v.string(), password: v.string() },
  handler: async (ctx, args): Promise<Result> => {
    const userId = await requireUser(ctx);
    const begun: Outcome = await ctx.runMutation(internal.recovery.beginEmailVerification, {
      userId,
      email: args.email,
      password: args.password,
    });
    if (!begun.ok) return begun;
    if (begun.mail === null) return { ok: true };
    const sent = await ctx.runAction(internal.email.send, begun.mail);
    // A code that could not be sent is no use to anyone: say so, so it can be asked for again.
    return sent.ok || begun.mail.template === "email-in-use" ? { ok: true } : fail("SEND_FAILED");
  },
});

export const verifyEmail = action({
  args: { code: v.string() },
  handler: async (ctx, args): Promise<Result> => {
    const userId = await requireUser(ctx);
    return await notify(ctx, await ctx.runMutation(internal.recovery.completeEmailVerification, { userId, code: args.code }));
  },
});

export const removeRecoveryEmail = action({
  args: { password: v.string() },
  handler: async (ctx, args): Promise<Result> => {
    const userId = await requireUser(ctx);
    return await notify(ctx, await ctx.runMutation(internal.recovery.removeEmail, { userId, password: args.password }));
  },
});

// Eight new codes, shown once; the old ones stop working.
export const regenerateCodes = action({
  args: { password: v.string() },
  handler: async (ctx, args): Promise<{ ok: true; codes: string[] } | { ok: false; userError: UserError }> => {
    const userId = await requireUser(ctx);
    const issued = await ctx.runMutation(internal.recovery.issueRecoveryCodes, { userId, password: args.password });
    if (!issued.ok) return issued;
    await deliver(ctx, issued.mail);
    return { ok: true, codes: issued.codes };
  },
});

// "Forgot password": always the same answer, whoever (or nobody) the name
// belongs to. The mail is in the language the ACCOUNT chose, not the asker's.
export const requestReset = action({
  args: { identifier: v.string() },
  handler: async (ctx, args): Promise<Result> => {
    const started = Date.now();
    const asked = await ctx.runMutation(internal.recovery.startPasswordReset, { identifier: args.identifier });
    if (asked.status === "limited") return limited(asked.retryAfterMs);
    await deliver(ctx, asked.mail);
    if (emailProvider() === "resend") await pause(started + REQUEST_MIN_MS - Date.now());
    return { ok: true };
  },
});

export const resetPassword = action({
  args: { token: v.string(), newPassword: v.string() },
  handler: async (ctx, args): Promise<Result> =>
    await notify(ctx, await ctx.runMutation(internal.recovery.resetWithToken, { token: args.token, newPassword: args.newPassword })),
});

export const resetPasswordWithCode = action({
  args: { username: v.string(), code: v.string(), newPassword: v.string() },
  handler: async (ctx, args): Promise<Result> =>
    await notify(
      ctx,
      await ctx.runMutation(internal.recovery.resetWithRecoveryCode, { username: args.username, code: args.code, newPassword: args.newPassword }),
    ),
});
