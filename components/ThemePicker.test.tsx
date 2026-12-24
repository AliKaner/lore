import { beforeEach, describe, expect, test } from "vitest";
import { screen, within } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import { ThemeButton, ThemeGrid } from "@/components/ThemePicker";
import { fake } from "@/components/testing/convex";
import { router } from "@/components/testing/router";
import { renderApp } from "@/components/testing/render";

function setup({ plus, signedIn }: { plus: boolean; signedIn: boolean }) {
  fake.query(api.plus.mine, { isPlus: plus });
  fake.setAuth({ isAuthenticated: signedIn });
  fake.handle(api.users.setTheme, () => undefined);
}

beforeEach(() => document.documentElement.removeAttribute("data-theme"));

describe("ThemeGrid", () => {
  test("a premium theme leads a non-member to the membership page and does not apply", async () => {
    setup({ plus: false, signedIn: true });
    const { user } = renderApp(<ThemeGrid />);
    await user.click(screen.getByRole("radio", { name: /Çilek/ }));
    expect(router.push).toHaveBeenCalledWith("/membership?for=theme");
    expect(document.documentElement).not.toHaveAttribute("data-theme", "cilek");
    expect(fake.called(api.users.setTheme)).toEqual([]);
  });

  test("a free theme applies, is remembered on the device, and is saved to the account", async () => {
    setup({ plus: false, signedIn: true });
    const { user } = renderApp(<ThemeGrid />);
    await user.click(screen.getByRole("radio", { name: /Gece yarısı/ }));
    expect(document.documentElement).toHaveAttribute("data-theme", "karanlik");
    expect(window.localStorage.getItem("booktion:tema")).toBe("karanlik");
    expect(screen.getByRole("radio", { name: /Gece yarısı/ })).toBeChecked();
    expect(fake.called(api.users.setTheme).map((c) => c.args)).toEqual([{ theme: "karanlik" }]);
  });

  test("a Plus member can wear a premium theme", async () => {
    setup({ plus: true, signedIn: true });
    const { user } = renderApp(<ThemeGrid />);
    await user.click(screen.getByRole("radio", { name: /Çilek/ }));
    expect(document.documentElement).toHaveAttribute("data-theme", "cilek");
    expect(router.push).not.toHaveBeenCalled();
    expect(fake.called(api.users.setTheme).map((c) => c.args)).toEqual([{ theme: "cilek" }]);
  });

  test("signed out, the choice stays on the device and nothing is sent", async () => {
    setup({ plus: false, signedIn: false });
    const { user } = renderApp(<ThemeGrid />);
    await user.click(screen.getByRole("radio", { name: /Gece yarısı/ }));
    expect(window.localStorage.getItem("booktion:tema")).toBe("karanlik");
    expect(fake.called(api.users.setTheme)).toEqual([]);
  });
});

describe("ThemeButton", () => {
  test("lists every theme as a radio and checks the current one", async () => {
    setup({ plus: false, signedIn: false });
    const { user } = renderApp(<ThemeButton />);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Renk teması" }));
    // Light or dark sits above the themes, in its own group.
    const modes = within(screen.getByRole("group", { name: "Açık ya da koyu" })).getAllByRole("menuitemradio");
    expect(modes.map((item) => item.textContent)).toEqual(["Açık", "Koyu"]);
    const items = screen.getAllByRole("menuitemradio").filter((item) => !modes.includes(item));
    expect(items).toHaveLength(20);
    expect(items.filter((item) => item.getAttribute("aria-checked") === "true")).toHaveLength(1);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
