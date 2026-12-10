import { DAY } from "@convex-dev/rate-limiter";
import { v, type Infer } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery, query, type QueryCtx } from "./lib/functions";
import { keyedHash, readPepper, siteUrl } from "./lib/secrets";
import { rateLimiter } from "./rateLimit";
import { isValidEmail, normalizeEmail } from "../lib/email";
import { EMAIL_TEMPLATES, renderEmail, resolveLocale, type EmailTemplate } from "../lib/emailTemplates";

// Sending mail. One internal action, `send`, behind which sits a provider,
// chosen by the deployment's environment:
//
//   EMAIL_PROVIDER      "resend" or "outbox". Unset: "resend" when RESEND_API_KEY
//                       is set, otherwise "outbox".
//   RESEND_API_KEY      the Resend API key (resend.com)
//   EMAIL_FROM          the sender, e.g. `Booktions <no-reply@booktions.com>`
//   SITE_URL            the public https address of the app: the logo and the links
//   EMAIL_SUPPORT       a support address for the footer of every mail (optional)
//   EMAIL_DAILY_CAP     most mails the whole deployment sends a day (default 500)
//   EMAIL_DEV_OUTBOX    "1" lets the dev outbox be read through `email:devOutbox`
//                       (the e2e tests do). Leave it unset anywhere real people sign in.
//
// "outbox" writes the mail to the emailOutbox table instead of sending it:
// for local development and tests. Read it with
//   npx convex run email:outbox '{"to":"ada@example.com"}'

const RESEND_URL = "https://api.resend.com/emails";
const RESEND_TIMEOUT_MS = 8_000;
const RETRY_DELAY_MS = 500;
const DEFAULT_DAILY_CAP = 500;
const OUTBOX_KEPT = 200;
const OUTBOX_SHOWN = 10;

export const emailLocale = v.union(v.literal("tr"), v.literal("en"));
const template = v.union(...EMAIL_TEMPLATES.map((name) => v.literal(name)));

// A mail to send: where, what, and the values the template fills in. Its
// language is, in this order: `locale` if given; the language stored for
// `userId` (the account the mail is about, or whose address it goes to); the
// language stored for `requesterId` (who asked, when the address has no
// account of its own to look at: a code sent to a new address); Turkish.
const mailFields = {
  to: v.string(),
  template,
  vars: v.record(v.string(), v.string()),
  locale: v.optional(emailLocale),
  userId: v.optional(v.id("users")),
  requesterId: v.optional(v.id("users")),
};
export const mailValidator = v.object(mailFields);
export type Mail = Infer<typeof mailValidator>;

export type SendFailure = "invalid_address" | "rate_limited" | "not_configured" | "transient" | "permanent";
export type SendResult = { ok: true } | { ok: false; reason: SendFailure };

const sendResult = v.union(
  v.object({ ok: v.literal(true) }),
  v.object({
    ok: v.literal(false),
    reason: v.union(
      v.literal("invalid_address"),
      v.literal("rate_limited"),
      v.literal("not_configured"),
      v.literal("transient"),
      v.literal("permanent"),
    ),
  }),
);

export function emailProvider(): "resend" | "outbox" {
  const chosen = process.env.EMAIL_PROVIDER;
  if (chosen === "resend" || chosen === "outbox") return chosen;
  return process.env.RESEND_API_KEY ? "resend" : "outbox";
}

function dailyCap(): number {
  const cap = Number(process.env.EMAIL_DAILY_CAP);
  return Number.isInteger(cap) && cap > 0 ? cap : DEFAULT_DAILY_CAP;
}

type Message = { to: string; subject: string; text: string; html: string };

// 408, 429 and 5xx are worth trying again later; any other refusal (a bad
// address, a bad key, an unverified sender) will not change by itself.
function classify(status: number): "transient" | "permanent" {
  return status === 408 || status === 429 || status >= 500 ? "transient" : "permanent";
}

type Attempt = SendResult | { ok: false; reason: "transient"; retryable: true };

export function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// One try. The Idempotency-Key is the same for the retry, so if the first
// request did reach Resend after all, the second does not send a duplicate.
async function tryResend(message: Message, name: EmailTemplate, apiKey: string, from: string, idempotencyKey: string): Promise<Attempt> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RESEND_TIMEOUT_MS);
  try {
    const response = await fetch(RESEND_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
      body: JSON.stringify({ from, to: [message.to], subject: message.subject, text: message.text, html: message.html }),
      signal: controller.signal,
    });
    if (response.ok) return { ok: true };
    const reason = classify(response.status);
    // Neither the address, the body nor the key goes into the log.
    console.error("E-mail not sent: the provider refused it.", { template: name, status: response.status, reason });
    return reason === "transient" ? { ok: false, reason, retryable: true } : { ok: false, reason };
  } catch (error) {
    console.error("E-mail not sent: the provider could not be reached.", {
      template: name,
      reason: error instanceof Error && error.name === "AbortError" ? "timeout" : "network",
    });
    return { ok: false, reason: "transient", retryable: true };
  } finally {
    clearTimeout(timer);
  }
}

// Resend, straight from this action. (Not the @convex-dev/resend component:
// it queues each mail with its HTML and text in its own tables for days, which
// would keep reset links and codes at rest in the clear. Here a secret lives
// only in memory, from the mutation that made it to the HTTPS request.)
// A refusal that may pass (408, 429, 5xx, no answer) is tried once more.
async function sendWithResend(message: Message, name: EmailTemplate): Promise<SendResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) {
    console.error("E-mail not sent: RESEND_API_KEY or EMAIL_FROM is not set.", { template: name });
    return { ok: false, reason: "not_configured" };
  }
  const key = crypto.randomUUID();
  let attempt = await tryResend(message, name, apiKey, from, key);
  if (!attempt.ok && "retryable" in attempt) {
    await pause(RETRY_DELAY_MS);
    attempt = await tryResend(message, name, apiKey, from, key);
  }
  return attempt.ok ? { ok: true } : { ok: false, reason: attempt.reason };
}

// Whether this mail may go out now: per address and per day for the whole
// deployment, both checked before either is spent so a refusal costs nothing.
export const reserve = internalMutation({
  args: { to: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const key = await keyedHash("mail-to", args.to);
    const daily = { key: "all", config: { kind: "fixed window", rate: dailyCap(), period: DAY } } as const;
    if (!(await rateLimiter.check(ctx, "emailPerAddress", { key })).ok) return false;
    if (!(await rateLimiter.check(ctx, "emailDaily", daily)).ok) return false;
    await rateLimiter.limit(ctx, "emailPerAddress", { key });
    await rateLimiter.limit(ctx, "emailDaily", daily);
    return true;
  },
});

export const writeOutbox = internalMutation({
  args: { to: v.string(), template: v.string(), subject: v.string(), body: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.insert("emailOutbox", { ...args, createdAt: Date.now() });
    // Keep the newest OUTBOX_KEPT; whatever is older goes.
    const rows = await ctx.db.query("emailOutbox").order("desc").take(OUTBOX_KEPT + 25);
    for (const row of rows.slice(OUTBOX_KEPT)) await ctx.db.delete(row._id);
    return null;
  },
});

// The language each of these accounts chose (users.locale), where they chose one.
export const storedLocales = internalQuery({
  args: { ids: v.array(v.id("users")) },
  returns: v.record(v.id("users"), emailLocale),
  handler: async (ctx, args) => {
    const found: Record<Id<"users">, "tr" | "en"> = {};
    for (const id of args.ids) {
      const user = await ctx.db.get(id);
      if (user?.locale !== undefined) found[id] = user.locale;
    }
    return found;
  },
});

// Sends a mail through the configured provider. Every caller goes through
// here, so the per-address and daily limits hold for all of them. Never
// throws for delivery trouble: the caller decides what the user is told (a
// password-reset request, for one, must answer the same whatever happened).
export const send = internalAction({
  args: mailFields,
  returns: sendResult,
  handler: async (ctx, args): Promise<SendResult> => {
    const to = normalizeEmail(args.to);
    if (!isValidEmail(to)) return { ok: false, reason: "invalid_address" };
    if (readPepper() === null) return { ok: false, reason: "not_configured" };
    if (!(await ctx.runMutation(internal.email.reserve, { to }))) return { ok: false, reason: "rate_limited" };

    const stored = await ctx.runQuery(internal.email.storedLocales, { ids: [args.userId, args.requesterId].filter((id) => id !== undefined) });
    const locale = resolveLocale(args.locale, args.userId && stored[args.userId], args.requesterId && stored[args.requesterId]);
    const { subject, text, html } = renderEmail(args.template, locale, args.vars, { siteUrl: siteUrl(), supportEmail: process.env.EMAIL_SUPPORT ?? null });
    if (emailProvider() === "resend") return await sendWithResend({ to, subject, text, html }, args.template);
    await ctx.runMutation(internal.email.writeOutbox, { to, template: args.template, subject, body: text });
    return { ok: true };
  },
});

const outboxRow = v.object({ template: v.string(), subject: v.string(), body: v.string(), createdAt: v.number() });

async function outboxFor(ctx: QueryCtx, to: string) {
  const rows = await ctx.db
    .query("emailOutbox")
    .withIndex("by_to_and_created", (q) => q.eq("to", normalizeEmail(to)))
    .order("desc")
    .take(OUTBOX_SHOWN);
  return rows.map(({ template: name, subject, body, createdAt }) => ({ template: name, subject, body, createdAt }));
}

// The mail written for an address, newest first. For an operator:
// `npx convex run email:outbox '{"to":"ada@example.com"}'`.
export const outbox = internalQuery({
  args: { to: v.string() },
  returns: v.array(outboxRow),
  handler: async (ctx, args) => await outboxFor(ctx, args.to),
});

// The same, for the browser tests: public, so it answers only on a deployment
// that was switched to it on purpose (EMAIL_DEV_OUTBOX=1) and writes to the
// outbox. Anywhere else it is null and reads nothing.
export const devOutbox = query({
  args: { to: v.string() },
  returns: v.union(v.null(), v.array(outboxRow)),
  handler: async (ctx, args) => {
    if (process.env.EMAIL_DEV_OUTBOX !== "1" || emailProvider() !== "outbox") return null;
    return await outboxFor(ctx, args.to);
  },
});
