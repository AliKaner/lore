// An e-mail address as the account keeps it (recovery e-mail). Pure, so the
// backend, the forms and the tests all judge an address the same way.

export const EMAIL_MAX_LENGTH = 254;

// What a form field holds → what is stored and compared: trimmed and lower
// case. Two spellings of one mailbox ("Ada@Example.com ") are one address.
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

const LOCAL = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/u;
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u;

// A deliverable-looking address: ASCII only (an international domain is its
// punycode form), one "@", a dotted domain. Deliberately strict: no quoted
// local parts, no comments, no control characters or spaces, so the value is
// safe to put in a header or a link.
export function isValidEmail(normalized: string): boolean {
  if (normalized.length > EMAIL_MAX_LENGTH) return false;
  const at = normalized.indexOf("@");
  if (at < 1 || at !== normalized.lastIndexOf("@")) return false;
  const local = normalized.slice(0, at);
  const domain = normalized.slice(at + 1);
  if (local.length > 64 || !LOCAL.test(local)) return false;
  const labels = domain.split(".");
  if (labels.length < 2) return false;
  if (!labels.every((label) => LABEL.test(label))) return false;
  return /[a-z]{2,}$|^xn--/u.test(labels[labels.length - 1]);
}

// "j***@example.com": enough for the owner to recognise their own address
// without showing it whole to someone looking over their shoulder.
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return "***";
  return `${email.slice(0, 1)}***${email.slice(at)}`;
}
