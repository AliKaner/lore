import { describe, expect, test } from "vitest";
import { GLOBAL_ERROR_TEXT, localeFromCookie } from "@/lib/globalErrorText";
import { DEFAULT_LOCALE, LOCALE_COOKIE } from "@/lib/locale";

describe("localeFromCookie (the layout-less error page reads the language cookie itself)", () => {
  test("finds the language among other cookies", () => {
    expect(localeFromCookie(`a=1; ${LOCALE_COOKIE}=tr; b=2`)).toBe("tr");
    expect(localeFromCookie(`${LOCALE_COOKIE}=en`)).toBe("en");
  });

  test("no cookie, an empty string or someone else's cookie gives the site default", () => {
    expect(localeFromCookie("")).toBe(DEFAULT_LOCALE);
    expect(localeFromCookie("theme=dark; other=tr")).toBe(DEFAULT_LOCALE);
  });

  test("an unsupported or tampered value gives the site default, not a crash", () => {
    expect(localeFromCookie(`${LOCALE_COOKIE}=fr`)).toBe(DEFAULT_LOCALE);
    expect(localeFromCookie(`${LOCALE_COOKIE}=`)).toBe(DEFAULT_LOCALE);
    expect(localeFromCookie(`${LOCALE_COOKIE}=tr=en`)).toBe(DEFAULT_LOCALE);
  });

  test("a cookie whose name merely ends with the language cookie's name is not it", () => {
    expect(localeFromCookie(`x${LOCALE_COOKIE}=tr`)).toBe(DEFAULT_LOCALE);
  });
});

describe("the layout-less error page text", () => {
  test("every language has every line, and the two languages differ", () => {
    const keys = Object.keys(GLOBAL_ERROR_TEXT.tr) as (keyof typeof GLOBAL_ERROR_TEXT.tr)[];
    for (const key of keys) {
      expect(GLOBAL_ERROR_TEXT.en[key].trim(), key).not.toBe("");
      expect(GLOBAL_ERROR_TEXT.tr[key].trim(), key).not.toBe("");
      expect(GLOBAL_ERROR_TEXT.en[key], key).not.toBe(GLOBAL_ERROR_TEXT.tr[key]);
    }
    expect(Object.keys(GLOBAL_ERROR_TEXT.en).sort()).toEqual([...keys].sort());
  });
});
