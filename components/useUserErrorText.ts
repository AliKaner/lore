"use client";

import { useT } from "@/lib/i18n";
import { authErrorMessage } from "@/lib/authErrors";

// What a recovery action returns when it refuses: a code, and the length or
// wait the rule involves.
export type UserError = { error: string; minimumLength?: number; maximumLength?: number; retryAfterMs?: number };

// The sentence for a refused action. A wrong password is the *current*
// password here (the account forms and the recovery code form ask for it).
export function useUserErrorText() {
  const t = useT();
  return (error: UserError) => {
    if (error.error === "INVALID_CREDENTIALS") return t("Şu anki şifren yanlış.");
    const [message, vars] = authErrorMessage(error);
    return t(message, vars);
  };
}
