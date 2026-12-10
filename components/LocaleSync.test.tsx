import { describe, expect, test } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import LocaleSync from "@/components/LocaleSync";
import { I18nProvider, useI18n, type Locale } from "@/lib/i18n";
import { fake } from "@/components/testing/convex";

function Switcher() {
  const { setLocale } = useI18n();
  return (
    <>
      <button data-testid="to-en" onClick={() => setLocale("en")} />
      <button data-testid="to-tr" onClick={() => setLocale("tr")} />
    </>
  );
}
const switchTo = (locale: Locale) => fireEvent.click(screen.getByTestId(`to-${locale}`));

function mount(locale: Locale = "tr") {
  return render(
    <I18nProvider initialLocale={locale}>
      <LocaleSync />
      <Switcher />
    </I18nProvider>,
  );
}

const signedIn = (stored?: Locale) => {
  fake.setAuth({ isAuthenticated: true });
  fake.query(api.users.me, { _id: "u1", username: "selin", ...(stored ? { locale: stored } : {}) });
};

describe("LocaleSync", () => {
  test("backfills the language once when the account has none stored", () => {
    signedIn();
    mount("en");
    expect(fake.called(api.users.setLocale).map((c) => c.args)).toEqual([{ locale: "en" }]);
  });

  test("says nothing when the stored language already matches", () => {
    signedIn("tr");
    mount("tr");
    expect(fake.called(api.users.setLocale)).toHaveLength(0);
  });

  test("reports a language change, once per change", () => {
    signedIn("tr");
    mount("tr");
    switchTo("en");
    expect(fake.called(api.users.setLocale).map((c) => c.args)).toEqual([{ locale: "en" }]);
    // The server now has it; nothing more to say even as the query updates.
    fake.query(api.users.me, { _id: "u1", username: "selin", locale: "en" });
    expect(fake.called(api.users.setLocale)).toHaveLength(1);
    switchTo("tr");
    expect(fake.called(api.users.setLocale).map((c) => c.args)).toEqual([{ locale: "en" }, { locale: "tr" }]);
  });

  test("does not report on a device whose cookie differs from what is stored until the reader switches", () => {
    signedIn("en");
    mount("tr");
    expect(fake.called(api.users.setLocale)).toHaveLength(0);
  });

  test("signed out: no call at all", () => {
    fake.setAuth({ isAuthenticated: false });
    fake.query(api.users.me, null);
    mount("en");
    switchTo("tr");
    expect(fake.called(api.users.setLocale)).toHaveLength(0);
  });

  test("a failing call is swallowed and not retried in a loop", async () => {
    signedIn();
    fake.handle(api.users.setLocale, () => {
      throw new Error("offline");
    });
    mount("en");
    await act(async () => {});
    expect(fake.called(api.users.setLocale)).toHaveLength(1);
  });
});
