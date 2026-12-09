import { fileURLToPath } from "node:url";
import { defineConfig, configDefaults } from "vitest/config";

const alias = { "@": fileURLToPath(new URL("./", import.meta.url)) };
const exclude = [...configDefaults.exclude, "e2e/**"];

export default defineConfig({
  resolve: { alias },
  test: {
    projects: [
      {
        // Backend and plain-logic tests: Convex's edge runtime.
        resolve: { alias },
        test: {
          name: "node",
          environment: "edge-runtime",
          setupFiles: ["./lib/nodeTestSetup.ts"],
          include: ["**/*.test.ts"],
          server: { deps: { inline: ["convex-test"] } },
          env: { CONVEX_CLOUD_URL: "https://test.convex.cloud" },
          // testUtils.test.ts is a shared helper, not a suite. It is named
          // `*.test.ts` so Convex's bundler excludes it from the deployed
          // backend (it imports @convex-dev/auth's test-only, Vite-only code),
          // so it has to be excluded from vitest's own run the same way.
          exclude: [...exclude, "convex/testUtils.test.ts"],
        },
      },
      {
        // Component tests: a browser-like DOM.
        resolve: { alias },
        test: {
          name: "dom",
          environment: "jsdom",
          include: ["**/*.test.tsx"],
          exclude,
          setupFiles: ["./components/testSetup.ts"],
        },
      },
    ],
  },
});
