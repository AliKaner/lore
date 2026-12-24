import { describe, expect, test } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { LanguageSwitch } from "@/lib/i18n";
import { router } from "@/components/testing/router";
import { renderApp } from "@/components/testing/render";

const button = () => screen.getByRole("button", { name: "Language / Dil" });

describe("LanguageSwitch", () => {
  test("shows the current language code and the list only when opened", async () => {
    const { user } = renderApp(<LanguageSwitch />);
    expect(button()).toHaveTextContent("tr");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    await user.click(button());
    expect(screen.getByRole("option", { name: /Türkçe/ })).toHaveAttribute("aria-selected", "true");
  });

  test("every language in the list can be chosen", async () => {
    const { user } = renderApp(<LanguageSwitch />);
    await user.click(button());
    for (const name of ["Türkçe", "English", "Français", "Italiano", "Español", "Русский", "中文"]) {
      expect(screen.getByRole("option", { name: new RegExp(name) })).toBeEnabled();
    }
  });

  test("choosing another language loads it first, then switches", async () => {
    const { user } = renderApp(<LanguageSwitch />);
    await user.click(button());
    await user.click(screen.getByRole("option", { name: /Français/ }));
    await waitFor(() => expect(button()).toHaveTextContent("fr"));
    expect(document.cookie).toContain("booktion-dil=fr");
    expect(document.documentElement.lang).toBe("fr");
  });

  test("choosing English stores the cookie, sets <html lang>, closes the list and refreshes server-rendered parts", async () => {
    const { user } = renderApp(<LanguageSwitch />);
    await user.click(button());
    await user.click(screen.getByRole("option", { name: /English/ }));
    expect(document.cookie).toContain("booktion-dil=en");
    expect(document.documentElement.lang).toBe("en");
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(button()).toHaveTextContent("en");
  });

  test("Escape closes the list", async () => {
    const { user } = renderApp(<LanguageSwitch />);
    await user.click(button());
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  test("a click elsewhere closes the list", async () => {
    const { user } = renderApp(
      <>
        <LanguageSwitch />
        <p>elsewhere</p>
      </>,
    );
    await user.click(button());
    await user.click(screen.getByText("elsewhere"));
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
});
