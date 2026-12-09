import type { FullConfig } from "@playwright/test";
import { devDeployment } from "./env";

// Runs once, after the web server is up. It makes sure the server the tests
// are about to drive (a freshly started one or an already running `next dev`)
// really talks to the *dev* Convex deployment, then touches the pages a
// signed-out visitor can open so Next's on-demand compiler has them ready
// before the first test's clock starts.
export default async function globalSetup(config: FullConfig) {
  const { name } = devDeployment();
  const base = config.projects[0].use.baseURL ?? "http://localhost:3000";

  const response = await fetch(`${base}/sign-in`);
  const csp = response.headers.get("content-security-policy") ?? "";
  if (!csp.includes(`${name}.`)) {
    throw new Error(
      `e2e refuses to run: the server at ${base} does not use the dev deployment "${name}" (its Content-Security-Policy names other hosts). Stop it and run the suite again.`,
    );
  }

  for (const path of ["/", "/discover", "/membership", "/search?q=warm", "/book/warm", "/book/warm/chapter/warm"]) {
    await fetch(`${base}${path}`).then((res) => res.arrayBuffer());
  }
}
