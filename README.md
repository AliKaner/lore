This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## End-to-end tests

`npm run test:e2e` drives a real Chromium (Playwright) through the app: sign-up, writing and autosave, publishing and the +18 gate, search, projects, writing rooms, the language switch, security headers and account deletion. Specs live in `e2e/`; `playwright.config.ts` starts `npm run dev` (or reuses a server already on port 3000).

- First time: `npx playwright install chromium`.
- The tests talk to the **dev** Convex deployment from `.env.local` and create real accounts named `e2e-<random>`. They refuse to run unless `CONVEX_DEPLOYMENT` starts with `dev:` and the running server uses that deployment. Every account is deleted again when its test ends, pass or fail.
- The recovery specs also need, on the dev deployment: `EMAIL_TOKEN_PEPPER`, `SITE_URL=http://localhost:3000` and `EMAIL_DEV_OUTBOX=1` (see below), and no `RESEND_API_KEY`.
- `npx playwright test e2e/room.spec.ts` runs one spec, `--headed` shows the browser, `E2E_RETRIES=1` retries failures. Traces and screenshots of failures land in `test-results/`.

## Account recovery and e-mail

Signing in is a username and a password. A forgotten password can be recovered in two optional ways, both set up in **Account**: a verified **recovery e-mail** (a one-time link, 30 minutes, single use) or eight one-time **recovery codes**. Nothing is mailed unless the person added an address.

How it is built (`convex/recovery.ts`, `convex/email.ts`, `lib/emailTemplates.ts`, `lib/emailLayout.ts`):

- **Mail goes out through Resend, called with `fetch` from an internal Convex action** (`email:send`), not through the `@convex-dev/resend` component. The component queues every mail with its HTML and text in its own tables for days (7 days after delivery, 30 if abandoned), which would keep reset links and verification codes at rest in the clear; here a secret exists only in memory, from the mutation that made it to the HTTPS request. `send` has an 8 s timeout, retries once on 408/429/5xx/no answer with the same `Idempotency-Key` (no duplicate if the first request did arrive), classifies failures (`transient`/`permanent`/`not_configured`) and never logs keys, addresses or bodies. Delivery-status webhooks are not used, so there is no webhook secret to set.
- Tokens and codes are kept only as HMAC-SHA-256 under `EMAIL_TOKEN_PEPPER`, expire, and are single use. Only a **verified** address is ever used to reset a password; an address belongs to one account. "Forgot password" answers the same whether or not the name or address has an account; the owner of an address someone else tried to add gets a notice instead.
- Limits: per address and per account on mail, per typed name on reset requests, per link on submissions, per account on wrong recovery codes, and a global daily cap.
- The language of each mail comes from the account's own choice (`users.locale`, saved when the interface language changes while signed in), never from the requester's browser.
- Without a Resend key, mail is written to the `emailOutbox` table instead (local development, tests): `npx convex run email:outbox '{"to":"ada@example.com"}'`.

### What the operator sets

```bash
# Required for recovery to work at all (≥ 32 characters; keep it secret. Changing it later invalidates
# every outstanding link and every recovery code)
npx convex env set EMAIL_TOKEN_PEPPER "$(openssl rand -base64 48)"
# The public https address of the app: reset links and the logo in mail point here
npx convex env set SITE_URL https://booktions.com

# Sending (production): without these, mail only goes to the dev outbox
npx convex env set RESEND_API_KEY re_xxxxxxxxxxxx
npx convex env set EMAIL_FROM "Booktions <no-reply@booktions.com>"

# Optional
npx convex env set EMAIL_SUPPORT support@booktions.com   # shown in the mail footer
npx convex env set EMAIL_DAILY_CAP 500                    # most mails a day, whole deployment (default 500)
npx convex env set EMAIL_PROVIDER outbox                  # force the dev outbox even with a key
```

Add `--prod` to set a variable on the production deployment. Verify the sending domain in Resend (DNS records) before going live. Resend's sandbox sender `onboarding@resend.dev` only delivers to the e-mail address of the Resend account owner, so it is good for a first test and nothing else.

`EMAIL_DEV_OUTBOX=1` lets the **end-to-end tests** read the outbox through the public query `email:devOutbox`. Set it on the **dev** deployment only (`npx convex env set EMAIL_DEV_OUTBOX 1`); it is off by default, answers nothing when a Resend key is configured, and anybody who knows an address can read its dev mail while it is on. The logo pictures in mail are `public/email/logo.jpg` and `logo@2x.jpg`; `node scripts/email-logo.mjs` (with `npm run dev` running) redraws them from the app's own wordmark.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
