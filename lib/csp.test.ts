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

describe("content security policy: invariants", () => {
  const directivesOf = (csp: string) => csp.split("; ").map((d) => d.split(" ")[0]);
  const parse = (csp: string) => Object.fromEntries(csp.split("; ").map((d) => [d.split(" ")[0], d.split(" ").slice(1)]));

  test("has each directive exactly once, in every configuration", () => {
    for (const dev of [true, false]) {
      for (const convexUrl of [undefined, "", "junk", "https://a.convex.cloud", "http://127.0.0.1:3210"]) {
        const names = directivesOf(buildCsp({ nonce: "n", dev, convexUrl }));
        expect(new Set(names).size).toBe(names.length);
        for (const required of ["default-src", "script-src", "object-src", "base-uri", "frame-ancestors", "connect-src"]) expect(names).toContain(required);
      }
    }
  });

  test("production never allows unsafe-eval, wildcards, plain http or ws", () => {
    const csp = buildCsp({ nonce: "n", dev: false, convexUrl: "https://a.convex.cloud" });
    expect(csp).not.toMatch(/unsafe-eval|\*|http:|ws:/u);
    expect(parse(csp)["script-src"]).not.toContain("'unsafe-inline'");
  });

  test("the nonce lands in script-src only, and nowhere else", () => {
    const csp = buildCsp({ nonce: "UNIQUE-NONCE", dev: false, convexUrl: undefined });
    const policy = parse(csp);
    expect(policy["script-src"]).toContain("'nonce-UNIQUE-NONCE'");
    for (const [name, values] of Object.entries(policy)) {
      if (name !== "script-src") expect(values.join(" "), name).not.toContain("UNIQUE-NONCE");
    }
  });

  test("without a Convex address nothing but this site is allowed to connect", () => {
    for (const convexUrl of [undefined, "", "not a url"]) {
      const policy = parse(buildCsp({ nonce: "n", dev: false, convexUrl }));
      expect(policy["connect-src"]).toEqual(["'self'"]);
      expect(policy["img-src"]).toEqual(["'self'", "data:", "blob:"]);
    }
  });

  test("only the host of the address is used: no path, credentials or port-less guesses leak in", () => {
    const policy = parse(buildCsp({ nonce: "n", dev: false, convexUrl: "https://user:pw@a.convex.cloud/api/x?y=1#z" }));
    const all = Object.values(policy).flat().join(" ");
    expect(all).not.toMatch(/pw|\/api|\?y|#z/u);
    expect(policy["connect-src"]).toContain("https://a.convex.cloud");
    expect(policy["connect-src"]).toContain("wss://a.convex.cloud");
  });

  test("the HTTP-actions host is derived only for a real .convex.cloud suffix", () => {
    const own = parse(buildCsp({ nonce: "n", dev: false, convexUrl: "https://my.host.example:3210" }));
    expect(own["connect-src"]).toEqual(["'self'", "https://my.host.example:3210", "wss://my.host.example:3210"]);
    const lookalike = parse(buildCsp({ nonce: "n", dev: false, convexUrl: "https://x.convex.cloud.attacker.com" }));
    expect(lookalike["connect-src"].join(" ")).not.toContain("convex.site");
  });

  test("images and media may come from the deployment's storage, scripts and styles may not", () => {
    const policy = parse(buildCsp({ nonce: "n", dev: false, convexUrl: "https://a.convex.cloud" }));
    expect(policy["img-src"]).toContain("https://a.convex.cloud");
    expect(policy["media-src"]).toContain("https://a.convex.cloud");
    expect(policy["script-src"].join(" ")).not.toContain("convex");
    expect(policy["style-src"].join(" ")).not.toContain("convex");
  });

  test("development adds loopback sockets to connect-src only", () => {
    const prod = parse(buildCsp({ nonce: "n", dev: false, convexUrl: undefined }));
    const dev = parse(buildCsp({ nonce: "n", dev: true, convexUrl: undefined }));
    expect(dev["connect-src"].filter((x) => !prod["connect-src"].includes(x))).toEqual(["ws://localhost:*", "ws://127.0.0.1:*"]);
    for (const name of Object.keys(prod)) if (!["connect-src", "script-src"].includes(name)) expect(dev[name]).toEqual(prod[name]);
  });
});

describe("newNonce", () => {
  test("is base64 that is safe inside a header and a quoted source", () => {
    for (let i = 0; i < 50; i++) {
      const nonce = newNonce();
      expect(nonce).toMatch(/^[A-Za-z0-9+/]+=*$/u);
      expect(nonce.length).toBeGreaterThanOrEqual(16);
      expect(nonce).not.toMatch(/[';\s]/u);
    }
  });

  test("a thousand nonces are all different", () => {
    expect(new Set(Array.from({ length: 1000 }, newNonce)).size).toBe(1000);
  });
});
