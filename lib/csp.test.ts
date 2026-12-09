import { describe, expect, test } from "vitest";
import { buildCsp, newNonce } from "./csp";

const convexUrl = "https://happy-otter-123.eu-west-1.convex.cloud";

describe("content security policy", () => {
  const csp = buildCsp({ nonce: "abc123", dev: false, convexUrl });
  const directive = (name: string) => csp.split("; ").find((d) => d.startsWith(`${name} `)) ?? "";

  test("scripts need the nonce and no inline or eval is allowed in production", () => {
    expect(directive("script-src")).toBe("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(csp).not.toContain("unsafe-eval");
    expect(directive("script-src")).not.toContain("unsafe-inline");
  });

  test("development adds eval and the hot-reload socket only", () => {
    const dev = buildCsp({ nonce: "abc123", dev: true, convexUrl });
    expect(dev).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic' 'unsafe-eval'");
    expect(dev).toContain("ws://localhost:*");
    expect(csp).not.toContain("ws://localhost");
  });

  test("talks to its Convex deployment only", () => {
    expect(directive("connect-src")).toBe(
      "connect-src 'self' https://happy-otter-123.eu-west-1.convex.cloud https://happy-otter-123.eu-west-1.convex.site wss://happy-otter-123.eu-west-1.convex.cloud wss://happy-otter-123.eu-west-1.convex.site",
    );
    expect(directive("img-src")).toContain("https://happy-otter-123.eu-west-1.convex.cloud");
    expect(csp).not.toContain("*.convex.cloud");
  });

  test("cannot be framed, embed objects or change the base URL", () => {
    expect(directive("frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(directive("object-src")).toBe("object-src 'none'");
    expect(directive("base-uri")).toBe("base-uri 'self'");
    expect(directive("default-src")).toBe("default-src 'self'");
  });

  test("the spell worker may start from a blob or its own origin", () => {
    expect(directive("worker-src")).toBe("worker-src 'self' blob:");
  });

  test("an unparsable Convex address leaves 'self' only", () => {
    expect(buildCsp({ nonce: "n", dev: false, convexUrl: "not a url" })).toContain("connect-src 'self'; ");
  });

  test("every request gets a different nonce", () => {
    expect(newNonce()).not.toBe(newNonce());
  });
});
