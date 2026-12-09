import type { ReactNode } from "react";
import { describe, expect, test } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { I18nProvider, useI18n, useT } from "@/lib/i18n";
import { router } from "@/components/testing/router";
import type { Locale } from "@/lib/locale";

const wrap = (locale: Locale) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return <I18nProvider initialLocale={locale}>{children}</I18nProvider>;
  };

const cookie = () => document.cookie.split("; ").find((c) => c.startsWith("booktion-dil="));

describe("I18nProvider", () => {
  test("useI18n outside a provider is a loud error, not silent Turkish", () => {
    const quiet = console.error;
    console.error = () => undefined;
    try {
      expect(() => renderHook(() => useI18n())).toThrow(/I18nProvider/u);
    } finally {
      console.error = quiet;
    }
  });

  test("starts in the language the server rendered", () => {
    expect(renderHook(() => useI18n().locale, { wrapper: wrap("tr") }).result.current).toBe("tr");
    expect(renderHook(() => useI18n().locale, { wrapper: wrap("en") }).result.current).toBe("en");
  });

  test("t translates in the current language and fills variables", () => {
    const en = renderHook(() => useT(), { wrapper: wrap("en") }).result.current;
    const tr = renderHook(() => useT(), { wrapper: wrap("tr") }).result.current;
    expect(en("~1 dk")).toBe("~1 min");
    expect(tr("~1 dk")).toBe("~1 dk");
    expect(en("{n} kelime", { n: 2 })).toBe("2 words");
    expect(tr("{n} kelime", { n: 2 })).toBe("2 kelime");
  });

  test("numbers and lower-casing follow the language (Turkish dotted/dotless I)", () => {
    const en = renderHook(() => useI18n(), { wrapper: wrap("en") }).result.current;
    const tr = renderHook(() => useI18n(), { wrapper: wrap("tr") }).result.current;
    expect(en.num(1234567.5)).toBe("1,234,567.5");
    expect(tr.num(1234567.5)).toBe("1.234.567,5");
    expect(tr.lower("IĞDIR İSTANBUL")).toBe("ığdır istanbul");
    expect(en.lower("IĞDIR")).not.toBe("ığdır");
  });

  test("setLocale switches the language everywhere: state, cookie, <html lang>, and a server refresh", () => {
    const { result } = renderHook(() => useI18n(), { wrapper: wrap("tr") });
    act(() => result.current.setLocale("en"));
    expect(result.current.locale).toBe("en");
    expect(result.current.t("~1 dk")).toBe("~1 min");
    expect(cookie()).toBe("booktion-dil=en");
    expect(document.documentElement.lang).toBe("en");
    expect(router.refresh).toHaveBeenCalledTimes(1);
    act(() => result.current.setLocale("tr"));
    expect(result.current.t("~1 dk")).toBe("~1 dk");
    expect(cookie()).toBe("booktion-dil=tr");
    expect(router.refresh).toHaveBeenCalledTimes(2);
  });

  test("the language cookie lasts a year and covers the whole site", () => {
    const writes: string[] = [];
    const descriptor = Object.getOwnPropertyDescriptor(Document.prototype, "cookie")!;
    Object.defineProperty(document, "cookie", { configurable: true, get: () => "", set: (v: string) => void writes.push(v) });
    try {
      const { result } = renderHook(() => useI18n(), { wrapper: wrap("tr") });
      act(() => result.current.setLocale("en"));
    } finally {
      delete (document as unknown as { cookie?: string }).cookie;
      Object.defineProperty(Document.prototype, "cookie", descriptor);
    }
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatch(/^booktion-dil=en; /u);
    expect(writes[0]).toContain("path=/");
    expect(writes[0]).toContain("max-age=31536000");
  });

  test("the helpers keep their identity between renders in the same language (safe in effect deps)", () => {
    const { result, rerender } = renderHook(() => useI18n(), { wrapper: wrap("en") });
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });
});
