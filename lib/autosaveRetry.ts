// What to do after an autosave fails. Only a failure that looks like the
// connection is worth trying again (and then ever more slowly); one the
// server answered on purpose — not allowed, gone, too fast, too long — will
// fail the same way every time, so the editor stops and says so.

export type SaveFailure = "network" | "rateLimit" | "notFound" | "permission" | "rejected";

// Server errors arrive wrapped ("[CONVEX M(...)] ... Uncaught Error: …").
const SERVER_ERROR = /Uncaught Error: ([^\n]+)/u;

export function serverMessage(error: unknown): string | null {
  const text = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return SERVER_ERROR.exec(text)?.[1]?.trim() ?? null;
}

export function classifySaveError(error: unknown): SaveFailure {
  const message = serverMessage(error);
  // No answer from the app: a dropped connection, a timeout, a failed fetch.
  if (message === null) return "network";
  if (/çok hızlı|rate limit/iu.test(message)) return "rateLimit";
  if (/bulunamadı|not found/iu.test(message)) return "notFound";
  if (/giriş yapmalısın|düzenleyemezsin|yapamazsın|gizledi|yalnızca|not authorized|unauthenticated/iu.test(message)) {
    return "permission";
  }
  return "rejected";
}

export const retries = (failure: SaveFailure) => failure === "network";

const FIRST_RETRY_MS = 2_000;
const LONGEST_RETRY_MS = 60_000;

// 2s, 4s, 8s … up to a minute, for the nth failure in a row (1 = the first).
export function retryDelay(failures: number): number {
  return Math.min(LONGEST_RETRY_MS, FIRST_RETRY_MS * 2 ** Math.max(0, failures - 1));
}
