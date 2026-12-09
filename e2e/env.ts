import { existsSync } from "node:fs";
import { resolve } from "node:path";

// The e2e suite signs real accounts up and deletes them again, so it must only
// ever talk to a development Convex deployment. Next reads these files in this
// order (the first one that sets a variable wins, and the shell beats them
// all); `process.loadEnvFile` never overrides, so loading them the same way
// gives the same answer Next's dev server will see.
const ENV_FILES = [".env.development.local", ".env.local", ".env.development", ".env"];

export function loadDevEnv() {
  for (const file of ENV_FILES) {
    const path = resolve(process.cwd(), file);
    if (existsSync(path)) process.loadEnvFile(path);
  }
}

export type DevDeployment = {
  // e.g. "benevolent-alpaca-600".
  name: string;
  // The deployment's cloud URL, e.g. https://benevolent-alpaca-600.eu-west-1.convex.cloud.
  url: string;
};

// Throws unless CONVEX_DEPLOYMENT is a `dev:` deployment and the URL the app
// is built with points at that very deployment.
export function devDeployment(): DevDeployment {
  loadDevEnv();
  const deployment = process.env.CONVEX_DEPLOYMENT ?? "";
  const url = process.env.NEXT_PUBLIC_CONVEX_URL ?? "";
  if (!deployment.startsWith("dev:")) {
    throw new Error(
      `e2e refuses to run: CONVEX_DEPLOYMENT must start with "dev:" (got "${deployment.split(/\s/u)[0] || "nothing"}"). The suite creates and deletes real accounts.`,
    );
  }
  const name = deployment.slice("dev:".length).split(/\s/u)[0];
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    // Reported below.
  }
  if (!name || !host.startsWith(`${name}.`)) {
    throw new Error(
      `e2e refuses to run: NEXT_PUBLIC_CONVEX_URL ("${url}") does not belong to the dev deployment "${name}" named by CONVEX_DEPLOYMENT.`,
    );
  }
  return { name, url };
}
