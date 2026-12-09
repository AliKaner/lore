import { describe, expect, test } from "vitest";
import { AUTH_FALLBACK, AUTH_MESSAGES, authErrorMessage } from "@/lib/authErrors";

describe("authErrorMessage", () => {
  test("every known code gives its own message, never the fallback", () => {
    for (const [code, message] of Object.entries(AUTH_MESSAGES)) {
      expect(authErrorMessage({ error: code })[0]).toBe(message);
      expect(message).not.toBe(AUTH_FALLBACK);
    }
  });

  test("an unknown code, an empty error, or no error at all gives the generic message, never the raw code", () => {
    for (const error of [{ error: "SOMETHING_NEW" }, { error: "" }, { error: "toString" }, { error: "__proto__" }, undefined, null]) {
      const [message] = authErrorMessage(error);
      expect(message).toBe(AUTH_FALLBACK);
      expect(message).not.toMatch(/[A-Z]{3,}_[A-Z]/u);
    }
  });

  test("the length the rule asks for fills {n}: minimum first, else maximum, else 0", () => {
    expect(authErrorMessage({ error: "PASSWORD_TOO_SHORT", minimumLength: 8 })[1]).toEqual({ n: 8 });
    expect(authErrorMessage({ error: "PASSWORD_TOO_LONG", maximumLength: 128 })[1]).toEqual({ n: 128 });
    expect(authErrorMessage({ error: "PASSWORD_TOO_SHORT", minimumLength: 8, maximumLength: 128 })[1]).toEqual({ n: 8 });
    expect(authErrorMessage({ error: "RATE_LIMITED" })[1]).toEqual({ n: 0 });
    expect(authErrorMessage(undefined)[1]).toEqual({ n: 0 });
  });

  test("a minimum of 0 is kept (it is a value, not 'missing')", () => {
    expect(authErrorMessage({ error: "PASSWORD_TOO_SHORT", minimumLength: 0, maximumLength: 9 })[1]).toEqual({ n: 0 });
  });

  test("only the length messages carry {n}; others must not show a stray number", () => {
    for (const [code, message] of Object.entries(AUTH_MESSAGES)) {
      const takesLength = code === "PASSWORD_TOO_SHORT" || code === "PASSWORD_TOO_LONG";
      expect(message.includes("{n}"), code).toBe(takesLength);
    }
  });

  test("every message is a sentence a reader can act on (ends with punctuation, no code leaked)", () => {
    for (const [code, message] of Object.entries(AUTH_MESSAGES)) {
      expect(message, code).toMatch(/[.?!]$/u);
      expect(message, code).not.toContain(code);
    }
  });
});
