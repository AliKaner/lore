// The page's Content-Security-Policy. It carries a per-request nonce, so it is
// built in proxy.ts (next.config.ts headers() cannot hold a nonce). Next reads
// the nonce back from the request's CSP header and stamps it on its own
// scripts; the theme boot script in app/layout.tsx gets it by hand.

// The Convex deployment the browser talks to: HTTPS for storage URLs and
// actions, WSS for live queries. The HTTP-actions domain (.convex.site) is
// derived from the same address.
function convexOrigins(convexUrl: string | undefined) {
  const origins: { https: string[]; wss: string[] } = { https: [], wss: [] };
  if (!convexUrl) return origins;
  try {
    const { host } = new URL(convexUrl);
    const hosts = [host];
    if (host.endsWith(".convex.cloud")) hosts.push(host.replace(/\.convex\.cloud$/u, ".convex.site"));
    for (const h of hosts) {
      origins.https.push(`https://${h}`);
      origins.wss.push(`wss://${h}`);
    }
  } catch {
    // An unparsable address leaves the policy at 'self'; the app would not work either way.
  }
  return origins;
}

export function buildCsp({
  nonce,
  dev,
  convexUrl,
}: {
  nonce: string;
  dev: boolean;
  convexUrl: string | undefined;
}) {
  const convex = convexOrigins(convexUrl);
  const directives: [string, string[]][] = [
    ["default-src", ["'self'"]],
    // 'strict-dynamic' lets the nonce'd Next runtime load its own chunks.
    // Development needs eval for React's debugging stacks.
    ["script-src", ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(dev ? ["'unsafe-eval'"] : [])]],
    // Inline style attributes are everywhere (React style props); scripts are what matter.
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["img-src", ["'self'", "data:", "blob:", ...convex.https]],
    ["font-src", ["'self'", "data:"]],
    ["media-src", ["'self'", "blob:", ...convex.https]],
    ["connect-src", ["'self'", ...convex.https, ...convex.wss, ...(dev ? ["ws://localhost:*", "ws://127.0.0.1:*"] : [])]],
    // The spell checker runs in a module worker.
    ["worker-src", ["'self'", "blob:"]],
    ["manifest-src", ["'self'"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["frame-ancestors", ["'none'"]],
  ];
  return directives.map(([name, values]) => `${name} ${values.join(" ")}`).join("; ");
}

export function newNonce() {
  return btoa(crypto.randomUUID());
}
