import { beforeEach, describe, expect, test, vi } from "vitest";
import { LOCALE_COOKIE } from "@/lib/locale";
import { currentLocale, getT } from "@/lib/serverI18n";

// The reader's language on the server comes from the cookie only.
let cookieValue: string | undefined;
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === LOCALE_COOKIE && cookieValue !== undefined ? { value: cookieValue } : undefined) }),
}));


beforeEach(() => {
  cookieValue = undefined;
});

describe("currentLocale", () => {
  test("follows the language cookie", async () => {
    cookieValue = "tr";
    expect(await currentLocale()).toBe("tr");
    cookieValue = "en";
    expect(await currentLocale()).toBe("en");
  });

  test("falls back to the site default (English) with no cookie or an unsupported value", async () => {
    expect(await currentLocale()).toBe("en");
    cookieValue = "de";
    expect(await currentLocale()).toBe("en");
    cookieValue = "";
    expect(await currentLocale()).toBe("en");
  });
});

describe("getT", () => {
  test("translates into the cookie's language", async () => {
    cookieValue = "en";
    const { t, locale } = await getT();
    expect(locale).toBe("en");
    expect(t("{n} kelime", { n: 3 })).toBe("3 words");
  });

  test("Turkish returns the source text, filled", async () => {
    cookieValue = "tr";
    const { t, locale } = await getT();
    expect(locale).toBe("tr");
    expect(t("{n} kelime", { n: 3 })).toBe("3 kelime");
  });
});
