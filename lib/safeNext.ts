// Where to send someone after they sign in. Only a path on this site counts:
// "//evil.com" or "https://…" would turn the sign-in page into an open
// redirect. The value is parsed the way a browser parses it (which drops tabs
// and newlines and folds "/..//host" into "//host"), and what comes back is
// the parsed path, so nothing the parser would reinterpret reaches a redirect.
const CONTROL_OR_BACKSLASH = /[\u0000-\u001F\u007F-\u009F\\]/u;
const PROBE_ORIGIN = "http://safe-next.invalid";

export function safeNext(value: string | null | undefined, fallback = "/my-writing") {
  if (!value || !value.startsWith("/") || value.startsWith("//") || CONTROL_OR_BACKSLASH.test(value)) {
    return fallback;
  }
  let parsed: URL;
  try {
    parsed = new URL(value, PROBE_ORIGIN);
  } catch {
    return fallback;
  }
  if (parsed.origin !== PROBE_ORIGIN) return fallback;
  const path = parsed.pathname + parsed.search + parsed.hash;
  // "/.//evil.com" normalises to "//evil.com": still a protocol-relative URL.
  if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/\\")) return fallback;
  if (path === "/" || path.startsWith("/sign-in")) return fallback;
  return path;
}
