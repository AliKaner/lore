import { defineConfig, devices } from "@playwright/test";
import { devDeployment } from "./e2e/env";

// End-to-end tests drive a real browser against `next dev` and the *dev* Convex
// deployment from .env.local. They sign real accounts up and delete them again,
// so the run is refused unless CONVEX_DEPLOYMENT is a `dev:` deployment (see
// e2e/env.ts, which global setup also uses to check the running server).
devDeployment();

const PORT = 3000;
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  outputDir: "test-results",
  globalSetup: "./e2e/global-setup.ts",
  // One deployment and one dev server are shared by every test, and each spec
  // owns its own accounts, so a couple of workers is the most that stays calm
  // while Next compiles pages on demand.
  workers: 2,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  // A failing test is a finding, not noise: retries only when asked for.
  retries: Number(process.env.E2E_RETRIES ?? 0),
  // Dev builds compile a page the first time it is opened; give it room.
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: BASE_URL,
    actionTimeout: 15_000,
    navigationTimeout: 60_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    locale: "en-GB",
    timezoneId: "Europe/Istanbul",
    viewport: { width: 1440, height: 900 },
    // The site opens in English unless a cookie says otherwise; pin it so a
    // change of the default can't change what every test reads.
    storageState: {
      cookies: [
        { name: "booktion-dil", value: "en", domain: "localhost", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" },
      ],
      origins: [],
    },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: "npm run dev",
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 180_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
