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
- `npx playwright test e2e/room.spec.ts` runs one spec, `--headed` shows the browser, `E2E_RETRIES=1` retries failures. Traces and screenshots of failures land in `test-results/`.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
