// Secrets for account recovery: random tokens and codes, and how they are
// stored. A token or code is only ever kept as an HMAC-SHA-256 under a server
// pepper (EMAIL_TOKEN_PEPPER), so a copy of the database can't be used to reset
// anybody's password: it holds neither the secrets nor the key to forge them.

export const NOT_CONFIGURED = "E-posta ile hesap kurtarma bu sunucuda henüz kurulmamış.";

const MIN_PEPPER_LENGTH = 32;

// The pepper, or null when the deployment has none (or a weak one): recovery
// is then switched off rather than run with a guessable key.
export function readPepper(): string | null {
  const pepper = process.env.EMAIL_TOKEN_PEPPER;
  return pepper !== undefined && pepper.length >= MIN_PEPPER_LENGTH ? pepper : null;
}

export function requirePepper(): string {
  const pepper = readPepper();
  if (pepper === null) throw new Error(NOT_CONFIGURED);
  return pepper;
}

const toHex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");

// HMAC-SHA-256 of `value`, separated by `purpose` so a hash made for one use
// (a reset token) never equals one made for another (a limiter key).
export async function keyedHash(purpose: string, value: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(requirePepper()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toHex(await crypto.subtle.sign("HMAC", key, encoder.encode(`${purpose}\n${value}`)));
}

// Same time whatever the first differing character is.
export function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// 256 random bits for a link.
export function randomToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/gu, "-").replace(/\//gu, "_").replace(/=+$/u, "");
}

// 32 characters with nothing easily mistaken for another (no I, O, 0, 1), so
// the low 5 bits of a random byte pick one with no bias.
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomChars(length: number): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => CODE_CHARS[b & 31]).join("");
}

// "ABCDEF-GHJKLM-NPQRST-UVWXYZ": 120 random bits, written in groups to be read
// and pasted.
export function randomVerificationCode(): string {
  return randomChars(24).match(/.{6}/gu)!.join("-");
}

// "ABCDE-FGHJK": 50 random bits, one of a set of eight.
export function randomRecoveryCode(): string {
  return randomChars(10).match(/.{5}/gu)!.join("-");
}

// What was typed → what was issued: no case, no dashes, no spaces.
export function normalizeCode(typed: string): string {
  return typed.toUpperCase().replace(/[^A-Z0-9]/gu, "");
}

// The public address the app is served from (SITE_URL), for links in mail. It
// comes from the deployment's settings and never from a request, so nobody can
// have a reset link point at a site of their own.
export function siteUrl(): string | null {
  const raw = process.env.SITE_URL;
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (url.protocol !== "https:" && !(local && url.protocol === "http:")) return null;
    return url.origin;
  } catch {
    return null;
  }
}
